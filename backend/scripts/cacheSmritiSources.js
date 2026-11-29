/**
 * cacheSmritiSources.js
 *
 * Polite cache downloader for the Classical Smritis Corpus (21 Non-Overlapping Treatises) into:
 *   backend/storage/pilots/cache/smritis/
 *     - sa_<key>.json            (All 21 Sanskrit texts from sa.wikisource.org)
 *     - en_<archiveId>.txt       (Verified pre-1929 Archive.org EN _djvu.txt volumes)
 *
 * Usage:
 *   node scripts/cacheSmritiSources.js [--refresh] [--only=manu_smriti,...]
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { SMRITIS_CATALOG } = require('./lib/smritiCatalog');
const {
  getAllPagesByPrefix,
  fetchWikiPagesBatched,
  downloadArchiveDjvuText,
} = require('./lib/mediaWikiArchiveHelper');

const CACHE_DIR = path.resolve(__dirname, '../storage/pilots/cache/smritis');

async function main() {
  const refresh = process.argv.includes('--refresh');
  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const filter = onlyArg
    ? new Set(onlyArg.split('=')[1].split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))
    : null;

  fs.mkdirSync(CACHE_DIR, { recursive: true });

  const selected = SMRITIS_CATALOG.filter((s) => !filter || filter.has(s.key) || filter.has(s.slug));

  // 1. Cache Sanskrit sources (sa.wikisource.org)
  for (const s of selected) {
    const outSa = path.join(CACHE_DIR, `sa_${s.key}.json`);
    if (!refresh && fs.existsSync(outSa) && fs.statSync(outSa).size > 300) {
      const cached = JSON.parse(fs.readFileSync(outSa, 'utf8'));
      console.log(`[SA Cache Hit] ${s.key}: ${cached.pages?.length || 0} pages`);
      continue;
    }

    let titles = [];
    if (s.fetchMode === 'exact') {
      titles = [s.saPrefix];
    } else if (s.fetchMode === 'prefix') {
      const raw = await getAllPagesByPrefix('sa.wikisource.org', s.saPrefix);
      titles = raw.filter((t) => {
        if (t.includes('(')) return false; // Exclude separate PDF/commentary sub-editions
        if (s.saPrefix.endsWith('/')) return t.startsWith(s.saPrefix);
        return t === s.saPrefix || t.startsWith(`${s.saPrefix}/`);
      });
    }

    const pages = await fetchWikiPagesBatched('sa.wikisource.org', titles, 20);
    if (pages.length === 0) {
      throw new Error(`Zero Sanskrit pages fetched for ${s.key} (${s.saPrefix})`);
    }
    fs.writeFileSync(
      outSa,
      JSON.stringify({ key: s.key, slug: s.slug, fetchedAt: new Date().toISOString(), pages }, null, 2),
      'utf8'
    );
    console.log(`[SA Cached] ${s.key}: ${pages.length} pages`);
  }

  // 2. Cache deduplicated pre-1929 Archive.org English volumes
  const uniqueArchiveIds = [];
  const seenArchive = new Set();
  for (const s of selected) {
    for (const id of s.enArchiveIds || []) {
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
    console.log(`[EN ${info.skipped ? 'Cache Hit' : 'Cached'}] ${id} -> ${Math.round(info.bytes / 1024)} KB`);
  }

  console.log('[Cache Smritis Complete] Ready in', CACHE_DIR);
}

main().catch((err) => {
  console.error('[cacheSmritiSources] Fatal error:', err);
  process.exit(1);
});
