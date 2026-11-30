/**
 * cacheAgamaSources.js
 *
 * Polite cache downloader for all 47 Verified Canonical Agamas & Tantras into:
 *   backend/storage/pilots/cache/agamas/
 *     - sa_<key>.json           (Clean CC-BY-SA-4.0 Sanskrit from sa.wikisource.org)
 *     - en_<archiveId>.txt      (Verified pre-1929 Archive.org English _djvu.txt volumes)
 *
 * Strictly enforces license guardrails: throws if any cached page contains
 * Muktabodha CC BY-NC 4.0, GRETIL, or non-commercial restrictions.
 *
 * Usage:
 *   node scripts/cacheAgamaSources.js [--refresh] [--only=shiva_sutras,...]
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { AGAMAS_CATALOG } = require('./lib/agamasCatalog');
const {
  getAllPagesByPrefix,
  fetchWikiPagesBatched,
  downloadArchiveDjvuText,
} = require('./lib/mediaWikiArchiveHelper');

const CACHE_DIR = path.resolve(__dirname, '../storage/pilots/cache/agamas');

const FORBIDDEN_LICENSE_RE =
  /MUKTABODHA|muktalib|BY-NC\s*4\.0|by-nc|gretil\.sub\.uni-goettingen|non-commercial|noncommercial/i;

function resolveWikiLinks(rootTitle, wikitext) {
  const seen = new Set();
  const resolved = [];
  // Strip category / interwiki tail where possible, then capture [[target|label]]
  const body = String(wikitext || '').replace(/\[\[(?:वर्गः|Category):[^\]]+\]\]/gi, '');
  const re = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g;
  let m;
  while ((m = re.exec(body)) !== null) {
    let target = m[1].trim().replace(/_/g, ' ');
    if (!target) continue;
    if (/^(?:चित्रम्|वर्गः|File|Image|Category|Special|Wikisource|Wikipedia|w|sa|en|hi|te):/i.test(target)) {
      continue;
    }
    if (target.startsWith('/')) {
      target = `${rootTitle}${target}`;
    } else if (target.startsWith('../')) {
      const base = rootTitle.includes('/') ? rootTitle.slice(0, rootTitle.lastIndexOf('/')) : rootTitle;
      target = `${base}/${target.replace(/^(\.\.\/)+/, '')}`;
    }
    if (target === rootTitle) continue;
    if (!seen.has(target)) {
      seen.add(target);
      resolved.push(target);
    }
  }
  return resolved;
}

function assertCleanLicense(key, pages) {
  for (const p of pages) {
    const wt = p.wikitext || '';
    const match = wt.match(FORBIDDEN_LICENSE_RE);
    if (match) {
      throw new Error(
        `LICENSE GUARDRAIL VIOLATION in ${key} page "${p.title}": matched "${match[0]}"`
      );
    }
  }
}

async function fetchSanskritEntry(entry) {
  let titles = [];
  let sectionPageGroups = null;

  if (entry.fetchMode === 'exact') {
    titles = [entry.saPrefix];
  } else if (entry.fetchMode === 'multiExact') {
    titles = [...entry.saTitles];
  } else if (entry.fetchMode === 'prefix') {
    titles = await getAllPagesByPrefix('sa.wikisource.org', entry.saPrefix);
    // Drop completely redundant root stub if subpages also returned and prefix ends without /
    if (!entry.saPrefix.endsWith('/') && titles.length > 1) {
      // Keep root only if it has actual verse/prose lines rather than just subpage index links;
      // filtering is handled transparently in agamaParser.js while preserving root if non-stub.
    }
  } else if (entry.fetchMode === 'multiPrefix') {
    sectionPageGroups = [];
    for (let i = 0; i < entry.saPrefixes.length; i += 1) {
      const prefix = entry.saPrefixes[i];
      const subTitles = await getAllPagesByPrefix('sa.wikisource.org', prefix);
      sectionPageGroups.push({ sectionNumber: i + 1, prefix, titles: subTitles });
      titles.push(...subTitles);
    }
  } else if (entry.fetchMode === 'links') {
    const rootPages = await fetchWikiPagesBatched('sa.wikisource.org', [entry.saPrefix], 5);
    if (rootPages.length === 0) {
      throw new Error(`Root page missing for links mode: ${entry.saPrefix}`);
    }
    assertCleanLicense(entry.key, rootPages);
    const linked = resolveWikiLinks(entry.saPrefix, rootPages[0].wikitext);
    // Keep only Tantraloka / Ahnika pages to avoid stray sidebar/author links
    const filtered = linked.filter((t) => /तन्त्रालोक|आह्निक/i.test(t));
    titles = filtered.length >= 30 ? filtered : linked;
    console.log(`  [Links Resolved] ${entry.key}: ${titles.length} targets from "${entry.saPrefix}"`);
  } else {
    throw new Error(`Unknown fetchMode "${entry.fetchMode}" on ${entry.key}`);
  }

  const pages = await fetchWikiPagesBatched('sa.wikisource.org', titles, 20);
  if (pages.length === 0) {
    throw new Error(`Zero Sanskrit pages fetched for ${entry.key}`);
  }
  assertCleanLicense(entry.key, pages);

  const totalChars = pages.reduce((acc, p) => acc + (p.wikitext || '').length, 0);
  return { pages, sectionPageGroups, totalChars };
}

async function main() {
  const refresh = process.argv.includes('--refresh');
  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const filter = onlyArg
    ? new Set(onlyArg.split('=')[1].split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))
    : null;

  fs.mkdirSync(CACHE_DIR, { recursive: true });

  const selected = AGAMAS_CATALOG.filter(
    (item) => !filter || filter.has(item.key) || filter.has(item.slug)
  );

  // 1. Cache Sanskrit sources (sa.wikisource.org)
  let totalSaPages = 0;
  for (const entry of selected) {
    const outSa = path.join(CACHE_DIR, `sa_${entry.key}.json`);
    if (!refresh && fs.existsSync(outSa) && fs.statSync(outSa).size > 200) {
      const cached = JSON.parse(fs.readFileSync(outSa, 'utf8'));
      assertCleanLicense(entry.key, cached.pages || []);
      totalSaPages += cached.pages?.length || 0;
      console.log(
        `[SA Cache Hit] ${entry.num}. ${entry.key}: ${cached.pages?.length || 0} pages (${cached.totalChars || '?'} chars)`
      );
      continue;
    }

    const { pages, sectionPageGroups, totalChars } = await fetchSanskritEntry(entry);
    totalSaPages += pages.length;

    fs.writeFileSync(
      outSa,
      JSON.stringify(
        {
          key: entry.key,
          slug: entry.slug,
          fetchedAt: new Date().toISOString(),
          totalChars,
          sectionPageGroups,
          pages,
        },
        null,
        2
      ),
      'utf8'
    );
    console.log(
      `[SA Cached] ${entry.num}. ${entry.key}: ${pages.length} pages (${totalChars} chars)`
    );
  }

  // 2. Cache deduplicated pre-1929 Archive.org English volumes
  const seenArchive = new Set();
  const uniqueArchiveIds = [];
  for (const entry of selected) {
    for (const id of entry.enArchiveIds || []) {
      if (!seenArchive.has(id)) {
        seenArchive.add(id);
        uniqueArchiveIds.push(id);
      }
    }
  }

  for (const id of uniqueArchiveIds) {
    const safeName = id.replace(/[^a-zA-Z0-9._-]/g, '_');
    const outFile = path.join(CACHE_DIR, `en_${safeName}.txt`);
    const info = await downloadArchiveDjvuText(id, outFile, refresh);
    console.log(
      `[Archive EN Cached] ${id} (${info.fileName || 'cached'}) -> ${(info.chars / 1024).toFixed(1)} KB`
    );
  }

  console.log(
    `[Done] Cached ${selected.length} Sanskrit Agamas (${totalSaPages} pages) + ${uniqueArchiveIds.length} EN Archive volumes.`
  );
}

main().catch((err) => {
  console.error('[cacheAgamaSources] Fatal:', err);
  process.exit(1);
});
