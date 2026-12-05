"""
Offline scripture pre-translator & static CDN JSON exporter for zero-cost scaling.

Pre-translates uncached chapters gently within free API rate limits (`--rpm`, default 10 RPM),
persists verified outputs in MongoDB `ai_translations_cache`, and exports per-chapter static JSON
bundles (`manifest.json`, `<slug>/meta.json`, `<slug>/ch-<N>.json`, `<slug>/ch-<N>-<lang>.json`)
ready for static CDN hosting (e.g. Cloudflare Pages `frontend/public/corpus/`).

Examples:
    python scripts/pretranslate_and_export.py --slug bhagavad-gita --languages te,hi --dry-run
    python scripts/pretranslate_and_export.py --slug bhagavad-gita --chapters 1,2 --languages te,hi,en --rpm 10
    python scripts/pretranslate_and_export.py --preset core --languages all --max-batches 40
    python scripts/pretranslate_and_export.py --slug bhagavad-gita --languages te,hi --export-only
"""
import argparse
import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

from bson import ObjectId

AI_SERVICE_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
REPO_ROOT = os.path.abspath(os.path.join(AI_SERVICE_ROOT, ".."))
if AI_SERVICE_ROOT not in sys.path:
    sys.path.insert(0, AI_SERVICE_ROOT)

from app.db.mongo import CORE_CORPUS_SLUGS, mongo_repo
from app.services.translator import (
    INDIAN_LANGUAGES,
    TRANSLATION_CACHE_VERSION,
    normalize_indic_script_text,
    normalize_language_code,
    translator,
)

DEFAULT_OUT_DIR = os.path.join(REPO_ROOT, "frontend", "public", "corpus")


def _configure_console_utf8() -> None:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            try:
                stream.reconfigure(encoding="utf-8", errors="replace")
            except Exception:
                pass


def json_safe(value: Any) -> Any:
    """Recursively convert Mongo ObjectIds and datetimes into clean JSON primitives."""
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, list):
        return [json_safe(item) for item in value]
    if isinstance(value, dict):
        out: Dict[str, Any] = {}
        for k, v in value.items():
            if k == "__v":
                continue
            out[k] = json_safe(v)
        return out
    return value


def parse_target_languages(raw: str) -> List[str]:
    clean = (raw or "te").strip().lower()
    if clean == "all":
        return list(INDIAN_LANGUAGES.keys())
    codes: List[str] = []
    seen: Set[str] = set()
    for part in clean.split(","):
        token = part.strip()
        if not token:
            continue
        code = normalize_language_code(token)
        if code not in seen:
            seen.add(code)
            codes.append(code)
    if not codes:
        raise ValueError("At least one valid target language is required.")
    return codes


def parse_chapter_filter(raw: Optional[str]) -> Optional[Set[int]]:
    if not raw or not raw.strip():
        return None
    nums: Set[int] = set()
    for part in raw.split(","):
        token = part.strip()
        if not token:
            continue
        if "-" in token:
            start_s, end_s = token.split("-", 1)
            start_n, end_n = int(start_s.strip()), int(end_s.strip())
            if end_n < start_n:
                raise ValueError(f"Invalid chapter range: '{token}'")
            nums.update(range(start_n, end_n + 1))
        else:
            nums.add(int(token))
    return nums


def resolve_target_scriptures(
    db: Any,
    slugs_raw: Optional[str],
    preset: Optional[str],
    all_scriptures: bool,
) -> List[Dict[str, Any]]:
    query: Dict[str, Any] = {"status": "PUBLISHED"}
    if slugs_raw:
        slug_list = [s.strip().lower() for s in slugs_raw.split(",") if s.strip()]
        query["slug"] = {"$in": slug_list}
    elif preset == "core":
        query["slug"] = {"$in": CORE_CORPUS_SLUGS}
    elif not all_scriptures:
        raise ValueError("Specify --slug <slug[,slug2]>, --preset core, or --all.")

    return list(db.scriptures.find(query).sort([("displayOrder", 1), ("title", 1)]))


def fetch_chapter_passages(db: Any, chapter_id: Any) -> List[Dict[str, Any]]:
    return list(
        db.passages.find({"chapterId": chapter_id, "status": "PUBLISHED"}).sort("passageNumber", 1)
    )


def resolve_active_published_chapters(
    db: Any,
    scripture_id: Any,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], List[Dict[str, Any]]]:
    """Mirror backend resolveActivePublishedChapters so static exports match the reader API."""
    published_editions = list(
        db.editions.find({"scriptureId": scripture_id, "status": "PUBLISHED"}).sort(
            [("isDefault", -1), ("createdAt", 1)]
        )
    )
    unpublished_edition_ids = [
        ed["_id"]
        for ed in db.editions.find({"scriptureId": scripture_id, "status": {"$ne": "PUBLISHED"}})
        if "_id" in ed
    ]

    chosen_edition: Optional[Dict[str, Any]] = None
    chapters: List[Dict[str, Any]] = []
    if published_editions:
        chosen_edition = next(
            (ed for ed in published_editions if ed.get("isDefault")),
            published_editions[0],
        )
        chapters = list(
            db.chapters.find({"scriptureId": scripture_id, "editionId": chosen_edition["_id"]}).sort(
                [("order", 1), ("chapterNumber", 1)]
            )
        )

    # Fallback when fixtures or legacy scriptures omit editionId on chapter documents
    if not chapters:
        fallback_query: Dict[str, Any] = {"scriptureId": scripture_id}
        if unpublished_edition_ids:
            fallback_query["editionId"] = {"$nin": unpublished_edition_ids}
        chapters = list(
            db.chapters.find(fallback_query).sort([("order", 1), ("chapterNumber", 1)])
        )

    sections = (
        list(
            db.sections.find({"editionId": chosen_edition["_id"]}).sort(
                [("order", 1), ("sectionNumber", 1)]
            )
        )
        if chosen_edition
        else []
    )
    return published_editions, sections, chapters


def deduplicate_chapters_by_number(
    chapters: List[Dict[str, Any]],
    passages_by_chid: Dict[str, List[Dict[str, Any]]],
) -> List[Dict[str, Any]]:
    """Keep one canonical chapter document per chapterNumber (preferring most published passages)."""
    chosen_by_num: Dict[int, Tuple[int, int, Dict[str, Any]]] = {}
    for idx, ch in enumerate(chapters):
        ch_num = int(ch["chapterNumber"])
        chid = str(ch["_id"])
        p_count = len(passages_by_chid.get(chid, []))
        existing = chosen_by_num.get(ch_num)
        if existing is None or p_count > existing[0]:
            chosen_by_num[ch_num] = (p_count, idx, ch)

    return [entry[2] for _, entry in sorted(chosen_by_num.items(), key=lambda kv: kv[0])]


def get_uncached_passages(
    raw_passages: List[Dict[str, Any]],
    lang_code: str,
) -> Tuple[List[Dict[str, Any]], Dict[str, Dict[str, Any]]]:
    passage_ids = [str(p["_id"]) for p in raw_passages if "_id" in p]
    cached_map = mongo_repo.get_cached_ai_translations_bulk(
        passage_ids, lang_code, TRANSLATION_CACHE_VERSION
    )
    uncached = []
    for p in raw_passages:
        pid = str(p["_id"])
        doc = cached_map.get(pid)
        if doc and doc.get("translatedText") and doc.get("explanation"):
            continue
        uncached.append(p)
    return uncached, cached_map


def pretranslate_chapter_language(
    raw_passages: List[Dict[str, Any]],
    lang_code: str,
    batch_size: int,
    rpm: float,
    max_batches: Optional[int],
    batches_done_so_far: int,
    allow_fallback: bool,
    last_call_ts: List[float],
) -> Dict[str, int]:
    uncached, _ = get_uncached_passages(raw_passages, lang_code)
    stats = {
        "alreadyCached": len(raw_passages) - len(uncached),
        "translatedNow": 0,
        "skippedOrCooldown": 0,
        "batchesUsed": 0,
    }
    if not uncached:
        return stats

    min_interval = (60.0 / rpm) if rpm > 0 else 0.0
    strict_llm = bool(translator.has_api_key() and not allow_fallback)

    for start in range(0, len(uncached), batch_size):
        if max_batches is not None and (batches_done_so_far + stats["batchesUsed"]) >= max_batches:
            stats["skippedOrCooldown"] += len(uncached) - start
            break

        # Respect active Gemini cooldown window cleanly without burning 429 retries
        cooldown_left = getattr(translator, "_gemini_cooldown_until", 0.0) - time.monotonic()
        if cooldown_left > 0:
            wait_secs = min(cooldown_left + 1.0, 62.0)
            print(f"    [cooldown] Waiting {wait_secs:.1f}s for API quota window...")
            time.sleep(wait_secs)

        if min_interval > 0 and last_call_ts[0] > 0:
            elapsed = time.monotonic() - last_call_ts[0]
            if elapsed < min_interval:
                time.sleep(min_interval - elapsed)

        chunk = uncached[start : start + batch_size]
        payload_items = [
            {
                "passageId": str(p["_id"]),
                "reference": p.get("displayReference"),
                "displayReference": p.get("displayReference"),
                "sanskritText": p.get("sanskritText", ""),
            }
            for p in chunk
        ]

        last_call_ts[0] = time.monotonic()
        translated = translator.translate_batch(
            items=payload_items,
            target_language=lang_code,
            force_ai=True,
            strict_llm=strict_llm,
        )
        stats["batchesUsed"] += 1
        stats["translatedNow"] += len(translated)
        if len(translated) < len(chunk):
            stats["skippedOrCooldown"] += len(chunk) - len(translated)

    return stats


def _write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = path.with_suffix(path.suffix + ".tmp")
    tmp_path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    tmp_path.replace(path)


def export_scripture_static_bundles(
    db: Any,
    scripture: Dict[str, Any],
    chapters: List[Dict[str, Any]],
    chapter_passages_map: Dict[Any, List[Dict[str, Any]]],
    target_languages: List[str],
    out_dir: Path,
    meta_editions: Optional[List[Dict[str, Any]]] = None,
    meta_sections: Optional[List[Dict[str, Any]]] = None,
    meta_chapters: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    slug = str(scripture["slug"])
    s_dir = out_dir / slug

    if meta_editions is None or meta_sections is None or meta_chapters is None:
        resolved_editions, resolved_sections, resolved_chapters = resolve_active_published_chapters(
            db, scripture["_id"]
        )
        editions = resolved_editions if meta_editions is None else meta_editions
        sections = resolved_sections if meta_sections is None else meta_sections
        all_chapters = resolved_chapters if meta_chapters is None else meta_chapters
    else:
        editions = meta_editions
        sections = meta_sections
        all_chapters = meta_chapters

    _write_json(
        s_dir / "meta.json",
        {
            "scripture": json_safe(scripture),
            "sections": json_safe(sections),
            "editions": json_safe(editions),
            "chapters": json_safe(all_chapters),
        },
    )

    exported_chapters: Dict[str, List[str]] = {}
    files_written = 1

    for ch in chapters:
        ch_num = int(ch["chapterNumber"])
        ch_id_str = str(ch["_id"])
        raw_passages = chapter_passages_map.get(ch_id_str)
        if raw_passages is None:
            raw_passages = chapter_passages_map.get(ch_num, [])
        if not raw_passages:
            continue

        # Enrich with curated translations, padavibhaga, commentaries matching API schema
        passage_oids = [p["_id"] for p in raw_passages]
        curated_trans = list(
            db.translations.find({"passageId": {"$in": passage_oids}, "status": "PUBLISHED"})
        )
        commentaries = list(
            db.commentaries.find({"passageId": {"$in": passage_oids}, "status": "PUBLISHED"})
        )
        trans_by_pid: Dict[str, List[Dict[str, Any]]] = {}
        for t in curated_trans:
            trans_by_pid.setdefault(str(t["passageId"]), []).append(json_safe(t))
        comm_by_pid: Dict[str, List[Dict[str, Any]]] = {}
        for c in commentaries:
            comm_by_pid.setdefault(str(c["passageId"]), []).append(json_safe(c))

        passages_out = []
        passage_ids: List[str] = []
        for p in raw_passages:
            pid = str(p["_id"])
            passage_ids.append(pid)
            p_doc = json_safe(p)
            p_doc["translations"] = trans_by_pid.get(pid, [])
            p_doc["commentaries"] = comm_by_pid.get(pid, [])
            passages_out.append(p_doc)

        _write_json(
            s_dir / f"ch-{ch_num}.json",
            {
                "scripture": {
                    "_id": str(scripture["_id"]),
                    "slug": slug,
                    "title": scripture.get("title"),
                    "traditionalAuthor": scripture.get("traditionalAuthor"),
                },
                "chapter": json_safe(ch),
                "passages": passages_out,
            },
        )
        files_written += 1

        available_langs: List[str] = []
        for lang_code in target_languages:
            cached_map = mongo_repo.get_cached_ai_translations_bulk(
                passage_ids, lang_code, TRANSLATION_CACHE_VERSION
            )
            ordered_translations: List[Dict[str, Any]] = []
            for pid in passage_ids:
                entry = cached_map.get(pid)
                if entry and entry.get("translatedText"):
                    clean_entry = json_safe(entry)
                    clean_entry["translatedText"] = normalize_indic_script_text(
                        str(clean_entry.get("translatedText") or ""), lang_code
                    )
                    clean_entry["explanation"] = normalize_indic_script_text(
                        str(clean_entry.get("explanation") or ""), lang_code
                    )
                    ordered_translations.append(clean_entry)
            if not ordered_translations:
                continue

            _write_json(
                s_dir / f"ch-{ch_num}-{lang_code}.json",
                {
                    "scriptureSlug": slug,
                    "chapterNumber": ch_num,
                    "language": lang_code,
                    "cacheVersion": TRANSLATION_CACHE_VERSION,
                    "count": len(ordered_translations),
                    "translations": ordered_translations,
                },
            )
            available_langs.append(lang_code)
            files_written += 1

        exported_chapters[str(ch_num)] = available_langs

    return {
        "slug": slug,
        "title": scripture.get("title"),
        "chapters": exported_chapters,
        "filesWritten": files_written,
    }


def update_manifest(out_dir: Path, scripture_entries: List[Dict[str, Any]]) -> None:
    manifest_path = out_dir / "manifest.json"
    existing_map: Dict[str, Dict[str, Any]] = {}
    if manifest_path.exists():
        try:
            old = json.loads(manifest_path.read_text(encoding="utf-8"))
            for item in old.get("scriptures", []):
                if item.get("slug"):
                    existing_map[item["slug"]] = item
        except Exception:
            pass

    for entry in scripture_entries:
        slug = entry["slug"]
        prev = existing_map.get(slug, {"slug": slug, "title": entry.get("title"), "chapters": {}})
        merged_ch = dict(prev.get("chapters", {}))
        for ch_k, langs in entry.get("chapters", {}).items():
            merged_langs = sorted(set(merged_ch.get(ch_k, [])) | set(langs))
            merged_ch[ch_k] = merged_langs
        existing_map[slug] = {
            "slug": slug,
            "title": entry.get("title") or prev.get("title"),
            "chapters": merged_ch,
        }

    manifest = {
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "cacheVersion": TRANSLATION_CACHE_VERSION,
        "scriptures": sorted(existing_map.values(), key=lambda x: x["slug"]),
    }
    _write_json(manifest_path, manifest)


def run_pipeline(args: argparse.Namespace) -> Dict[str, Any]:
    db = mongo_repo.db
    langs = parse_target_languages(args.languages)
    chapter_filter = parse_chapter_filter(args.chapters)
    scriptures = resolve_target_scriptures(db, args.slug, args.preset, args.all)
    out_dir = Path(args.out_dir).resolve()

    if not scriptures:
        print("[Notice] No matching published scriptures found.")
        return {"scriptures": 0, "translatedNow": 0, "filesWritten": 0}

    summary = {
        "scriptures": len(scriptures),
        "languages": langs,
        "alreadyCached": 0,
        "uncachedBefore": 0,
        "translatedNow": 0,
        "batchesUsed": 0,
        "filesWritten": 0,
    }

    last_call_ts = [0.0]
    manifest_entries: List[Dict[str, Any]] = []

    for sc in scriptures:
        editions, sections, active_chapters = resolve_active_published_chapters(db, sc["_id"])
        filtered_candidates = (
            [c for c in active_chapters if int(c["chapterNumber"]) in chapter_filter]
            if chapter_filter is not None
            else list(active_chapters)
        )
        raw_passages_by_id: Dict[str, List[Dict[str, Any]]] = {}
        for ch in filtered_candidates:
            raw_passages_by_id[str(ch["_id"])] = fetch_chapter_passages(db, ch["_id"])

        chapters = deduplicate_chapters_by_number(filtered_candidates, raw_passages_by_id)
        if args.limit_chapters is not None:
            chapters = chapters[: args.limit_chapters]
        if not chapters:
            continue

        print(f"\n=== {sc.get('title')} ({sc.get('slug')}) — {len(chapters)} chapter(s) ===")

        for ch in chapters:
            ch_num = int(ch["chapterNumber"])
            raw_passages = raw_passages_by_id.get(str(ch["_id"]), [])
            if not raw_passages:
                continue

            for lang_code in langs:
                uncached, _ = get_uncached_passages(raw_passages, lang_code)
                cached_cnt = len(raw_passages) - len(uncached)
                summary["alreadyCached"] += cached_cnt
                summary["uncachedBefore"] += len(uncached)

                if args.dry_run or args.export_only:
                    est_calls = (len(uncached) + args.batch_size - 1) // args.batch_size
                    print(
                        f"  Ch {ch_num:>3} [{lang_code}]: total={len(raw_passages)}, "
                        f"cached={cached_cnt}, uncached={len(uncached)}, est_batches={est_calls}"
                    )
                    continue

                if not uncached:
                    continue

                if args.max_batches is not None and summary["batchesUsed"] >= args.max_batches:
                    print(f"  [limit] Reached --max-batches={args.max_batches}. Stopping translation loop.")
                    break

                res = pretranslate_chapter_language(
                    raw_passages=raw_passages,
                    lang_code=lang_code,
                    batch_size=args.batch_size,
                    rpm=args.rpm,
                    max_batches=args.max_batches,
                    batches_done_so_far=summary["batchesUsed"],
                    allow_fallback=args.allow_fallback,
                    last_call_ts=last_call_ts,
                )
                summary["translatedNow"] += res["translatedNow"]
                summary["batchesUsed"] += res["batchesUsed"]
                print(
                    f"  Ch {ch_num:>3} [{lang_code}]: +{res['translatedNow']} translated "
                    f"({res['batchesUsed']} batch calls, alreadyCached={res['alreadyCached']}, "
                    f"skipped={res['skippedOrCooldown']})"
                )

            if not args.dry_run and not args.export_only and args.max_batches is not None and summary["batchesUsed"] >= args.max_batches:
                break

        if not args.dry_run and not args.skip_export:
            exported = export_scripture_static_bundles(
                db=db,
                scripture=sc,
                chapters=chapters,
                chapter_passages_map=raw_passages_by_id,
                target_languages=langs,
                out_dir=out_dir,
                meta_editions=editions,
                meta_sections=sections,
                meta_chapters=chapters if (chapter_filter is None and args.limit_chapters is None) else active_chapters,
            )
            manifest_entries.append(exported)
            summary["filesWritten"] += exported["filesWritten"]

    if manifest_entries and not args.dry_run and not args.skip_export:
        update_manifest(out_dir, manifest_entries)
        summary["filesWritten"] += 1

    if args.dry_run:
        est_total_batches = (summary["uncachedBefore"] + args.batch_size - 1) // args.batch_size
        est_minutes = (est_total_batches / args.rpm) if args.rpm > 0 else 0.0
        print(
            f"\n[Dry Run] cached={summary['alreadyCached']}, uncached={summary['uncachedBefore']}, "
            f"est_batches={est_total_batches} (~{est_minutes:.1f} min at {args.rpm:g} RPM)"
        )
    else:
        print(
            f"\n[Complete] translated_now={summary['translatedNow']}, batches={summary['batchesUsed']}, "
            f"exported_files={summary['filesWritten']}, out_dir={out_dir}"
        )
    return summary


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Offline paced pre-translator and static CDN JSON exporter for Sanatana Dharma."
    )
    target = parser.add_mutually_exclusive_group()
    target.add_argument("--slug", help="Comma-separated scripture slug(s), e.g. bhagavad-gita,isha-upanishad")
    target.add_argument("--preset", choices=["core"], help="Pre-select core flagship scriptures")
    target.add_argument("--all", action="store_true", help="Process all published scriptures in MongoDB")

    parser.add_argument("--chapters", help="Comma-separated chapter numbers or ranges, e.g. 1,2,3-5")
    parser.add_argument("--limit-chapters", type=int, default=None, help="Max chapters per scripture")
    parser.add_argument("--languages", default="te,hi,en", help="Comma-separated language codes or 'all' (21 languages)")
    parser.add_argument("--batch-size", type=int, default=12, help="Verses per batch API call (default: 12)")
    parser.add_argument("--rpm", type=float, default=10.0, help="Max API requests/minute pacing (default: 10.0)")
    parser.add_argument("--max-batches", type=int, default=None, help="Optional max API batches to send this run")
    parser.add_argument("--allow-fallback", action="store_true", help="Allow Ollama/free translator fallback when LLM quota pauses")
    parser.add_argument("--dry-run", action="store_true", help="Inspect uncached counts & time estimate without API calls or writes")
    parser.add_argument("--export-only", action="store_true", help="Skip translation API calls and export already-cached MongoDB bundles")
    parser.add_argument("--skip-export", action="store_true", help="Pre-translate into MongoDB only without writing static JSON files")
    parser.add_argument("--out-dir", default=DEFAULT_OUT_DIR, help=f"Static JSON export directory (default: {DEFAULT_OUT_DIR})")
    return parser


if __name__ == "__main__":
    _configure_console_utf8()
    cli_args = build_parser().parse_args()
    run_pipeline(cli_args)
