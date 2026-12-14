"""Batch pre-generator for Vāgdhenu meter-aware Sanskrit chants.

Supports two synthesis backends:
1. --mode remote : calls a running Vāgdhenu Gradio/HTTP endpoint (--vagdhenu-url)
2. --mode local  : imports IISc Vāgdhenu render_core.Renderer directly on a GPU host (--vagdhenu-repo)

For each passage, writes:
- frontend/public/audio/chants/<bookSlug>/<chapterNum>/<passageId>.<ext>
- ai-service/static_chant_cache/<canonical_key>.<ext> (direct /ai/tts hit)
And upserts AudioRecording records in MongoDB so VerseCard Segment 1 serves static chants cleanly.
"""

import argparse
import asyncio
import io
import os
import sys
import tempfile
import wave
from pathlib import Path
from typing import Optional

from pymongo import MongoClient

_AI_SERVICE_ROOT = Path(__file__).resolve().parents[1]
_REPO_ROOT = _AI_SERVICE_ROOT.parent
if str(_AI_SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(_AI_SERVICE_ROOT))

from app.config import settings
from app.services.vagdhenu_client import (
    VagdhenuClient,
    prepare_vagdhenu_input,
    sniff_audio_media_type,
)

DEFAULT_PUBLIC_CHANTS_DIR = _REPO_ROOT / "frontend" / "public" / "audio" / "chants"


def estimate_wav_duration_seconds(data: bytes) -> Optional[int]:
    try:
        with wave.open(io.BytesIO(data), "rb") as wf:
            frames = wf.getnframes()
            rate = wf.getframerate()
            if rate > 0:
                return max(1, round(frames / float(rate)))
    except Exception:
        return None
    return None


def synthesize_with_local_vagdhenu(renderer, text: str, seed: int) -> bytes:
    """Invoke IISc Vāgdhenu render_core.Renderer in-process inside a GPU Python environment."""
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
        tmp_path = Path(tmp.name)
    try:
        result = renderer.render_one(text=text, out_wav=str(tmp_path), seed=seed)
        out_path = Path(result[0] if isinstance(result, tuple) else result)
        return out_path.read_bytes()
    finally:
        tmp_path.unlink(missing_ok=True)


async def generate_chants(args: argparse.Namespace) -> None:
    mongo = MongoClient(settings.mongodb_uri)
    db = mongo.get_default_database()

    book = db.scriptures.find_one({"slug": args.book}) or db.books.find_one({"slug": args.book})
    if not book:
        raise SystemExit(f"Scripture with slug '{args.book}' not found in MongoDB.")

    chapter_filter = {"$or": [{"scriptureId": book["_id"]}, {"bookId": book["_id"]}]}
    if args.chapter is not None:
        chapter_filter["chapterNumber"] = args.chapter

    chapters = list(db.chapters.find(chapter_filter).sort("chapterNumber", 1))
    if not chapters:
        raise SystemExit(f"No matching chapters found for '{args.book}'.")

    chapter_map = {ch["_id"]: ch for ch in chapters}
    passage_cursor = (
        db.passages.find({"chapterId": {"$in": list(chapter_map.keys())}})
        .sort([("chapterId", 1), ("passageNumber", 1), ("orderIndex", 1)])
        .limit(args.limit)
    )
    passages = list(passage_cursor)

    local_renderer = None
    remote_client: Optional[VagdhenuClient] = None

    if args.mode == "local":
        if args.vagdhenu_repo:
            sys.path.insert(0, str(Path(args.vagdhenu_repo).resolve()))
        from render_core import Renderer  # type: ignore

        local_renderer = Renderer()
    else:
        url = args.vagdhenu_url or settings.vagdhenu_url
        if not url:
            raise SystemExit("Pass --vagdhenu-url or set VAGDHENU_URL when using --mode remote.")
        remote_client = VagdhenuClient(
            base_url=url,
            hf_token=args.hf_token or settings.vagdhenu_hf_token,
            timeout_seconds=args.timeout,
        )

    public_root = Path(args.public_dir).resolve()
    processed = 0
    skipped = 0

    for passage in passages:
        sanskrit = (passage.get("sanskritText") or passage.get("sanskritDevanagari") or "").strip()
        if not sanskrit:
            skipped += 1
            continue

        prepared = prepare_vagdhenu_input(sanskrit)
        chapter = chapter_map.get(passage["chapterId"], {})
        ch_num = chapter.get("chapterNumber", 1)
        pid_str = str(passage["_id"])
        existing_file = None
        for ext in (".wav", ".mp3"):
            candidate = public_root / args.book / str(ch_num) / f"{pid_str}{ext}"
            if candidate.is_file() and candidate.stat().st_size > 64:
                existing_file = candidate
                break

        if existing_file and not args.overwrite:
            data = existing_file.read_bytes()
            _, ext = sniff_audio_media_type(data, existing_file.name)
            skipped += 1
        else:
            if local_renderer is not None:
                data = synthesize_with_local_vagdhenu(local_renderer, prepared, args.seed)
            else:
                assert remote_client is not None
                res = await remote_client.synthesize_sanskrit(prepared, seed=args.seed)
                if res is None:
                    raise RuntimeError(f"Failed generating Vāgdhenu chant for {passage.get('displayReference', pid_str)}")
                data, _, _ = res
            _, ext = sniff_audio_media_type(data)

            out_path = public_root / args.book / str(ch_num) / f"{pid_str}{ext}"
            out_path.parent.mkdir(parents=True, exist_ok=True)
            out_path.write_bytes(data)

            VagdhenuClient().save_cached_audio(sanskrit, data, filename_hint=f"{pid_str}{ext}")
            processed += 1

        if not args.no_db:
            audio_url = f"/audio/chants/{args.book}/{ch_num}/{pid_str}{ext}"
            duration_sec = estimate_wav_duration_seconds(data)
            ref = passage.get("displayReference") or pid_str
            db.audiorecordings.update_one(
                {"passageId": passage["_id"]},
                {
                    "$set": {
                        "passageId": passage["_id"],
                        "chapterId": passage["chapterId"],
                        "title": f"{ref} — Sanskrit Metrical Chant",
                        "audioUrl": audio_url,
                        "durationSeconds": duration_sec,
                        "reciter": "Vāgdhenu (IISc Meter-Aware Chant)",
                        "tradition": "Vedic & Classical Chandas",
                        "attribution": "Synthesized via IISc SPIRE Lab Vāgdhenu",
                        "license": "Apache-2.0 (Vāgdhenu)",
                        "isPremiumOnly": False,
                    }
                },
                upsert=True,
            )

    print(f"Vāgdhenu batch complete: generated={processed}, skipped_or_cached={skipped}, total={len(passages)}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Pre-generate Vāgdhenu Sanskrit chants for Sanatana Dharma passages.")
    parser.add_argument("--book", required=True, help="Book slug (e.g. bhagavad-gita)")
    parser.add_argument("--chapter", type=int, default=None, help="Optional single chapter number")
    parser.add_argument("--limit", type=int, default=50, help="Maximum verses per run")
    parser.add_argument("--mode", choices=("remote", "local"), default="remote")
    parser.add_argument("--vagdhenu-url", default=os.environ.get("VAGDHENU_URL", ""))
    parser.add_argument("--hf-token", default=os.environ.get("VAGDHENU_HF_TOKEN", ""))
    parser.add_argument("--vagdhenu-repo", default="", help="Path to cloned IISc Vāgdhenu repo for --mode local")
    parser.add_argument("--public-dir", default=str(DEFAULT_PUBLIC_CHANTS_DIR))
    parser.add_argument("--seed", type=int, default=60)
    parser.add_argument("--timeout", type=float, default=60.0)
    parser.add_argument("--overwrite", action="store_true")
    parser.add_argument("--no-db", action="store_true")
    args = parser.parse_args()
    asyncio.run(generate_chants(args))


if __name__ == "__main__":
    main()
