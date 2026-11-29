/**
 * cacheVedangaSources.js
 *
 * Polite cache downloader for All 6 Vedangas (21 Treatises) into:
 *   backend/storage/pilots/cache/vedangas/
 *     - sa_<key>.json            (All 21 Sanskrit texts from sa.wikisource.org)
 *     - en_<archiveId>.txt       (Shared unique Archive.org pre-1929 EN _djvu.txt files)
 *
 * Usage:
 *   node scripts/cacheVedangaSources.js [--refresh] [--only=panini_ashtadhyayi,...]
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { VEDANGAS_CATALOG } = require('./lib/vedangaCatalog');
const {
  getAllPagesByPrefix,
  fetchWikiPagesBatched,
  downloadArchiveDjvuText,
} = require('./lib/mediaWikiArchiveHelper');

const CACHE_DIR = path.resolve(__dirname, '../storage/pilots/cache/vedangas');

async function main() {
  const refresh = process.argv.includes('--refresh');
  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const filter = onlyArg
    ? new Set(onlyArg.split('=')[1].split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))
    : null;

  fs.mkdirSync(CACHE_DIR, { recursive: true });

  const selected = VEDANGAS_CATALOG.filter((v) => !filter || filter.has(v.key) || filter.has(v.slug));

  // 1. Cache Sanskrit sources (sa.wikisource.org)
  for (const v of selected) {
    const outSa = path.join(CACHE_DIR, `sa_${v.key}.json`);
    if (!refresh && fs.existsSync(outSa) && fs.statSync(outSa).size > 300) {
      const cached = JSON.parse(fs.readFileSync(outSa, 'utf8'));
      console.log(`[SA Cache Hit] ${v.key}: ${cached.pages?.length || 0} pages`);
      continue;
    }

    let titles = [];
    if (v.fetchMode === 'exact') {
      titles = [v.saPrefix];
    } else if (v.fetchMode === 'explicit') {
      titles = [...v.saTitles];
    } else if (v.fetchMode === 'prefix') {
      titles = await getAllPagesByPrefix('sa.wikisource.org', v.saPrefix);
    } else if (v.fetchMode === 'multi-prefix') {
      const seen = new Set();
      for (const pref of v.saPrefixes) {
        for (const t of await getAllPagesByPrefix('sa.wikisource.org', pref)) {
          if (!seen.has(t)) {
            seen.add(t);
            titles.push(t);
          }
        }
      }
    }

    const pages = await fetchWikiPagesBatched('sa.wikisource.org', titles, 20);
    if (pages.length === 0) {
      throw new Error(`Zero Sanskrit pages fetched for ${v.key} (${v.saPrefix})`);
    }
    fs.writeFileSync(
      outSa,
      JSON.stringify({ key: v.key, slug: v.slug, fetchedAt: new Date().toISOString(), pages }, null, 2),
      'utf8'
    );
    console.log(`[SA Cached] ${v.key}: ${pages.length} pages`);
  }

  // 2. Cache unique pre-1929 Archive.org English volumes (deduplicated across SBE shared volumes)
  const uniqueArchiveIds = [];
  const seenArchive = new Set();
  for (const v of selected) {
    for (const id of v.enArchiveIds || []) {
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

  console.log('[Cache Vedangas Complete] Ready in', CACHE_DIR);
}

main().catch((err) => {
  console.error('[cacheVedangaSources] Fatal error:', err);
  process.exit(1);
});
