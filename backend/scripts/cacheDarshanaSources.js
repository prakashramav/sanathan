/**
 * cacheDarshanaSources.js
 *
 * Polite cache downloader for the Sad-Darsana Classical Corpus (11 Treatises) into:
 *   backend/storage/pilots/cache/darshanas/
 *     - sa_<key>.json                    (All 11 Sanskrit texts from sa.wikisource.org)
 *     - en_wikisource_<key>.json         (Proofread EN Wikisource pages, e.g., Johnston Yoga Sutras)
 *     - en_<archiveId>.txt               (Verified pre-1929 Archive.org EN _djvu.txt volumes)
 *
 * Usage:
 *   node scripts/cacheDarshanaSources.js [--refresh] [--only=nyaya_sutras,...]
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { DARSHANAS_CATALOG } = require('./lib/darshanaCatalog');
const {
  getAllPagesByPrefix,
  fetchWikiPagesBatched,
  downloadArchiveDjvuText,
} = require('./lib/mediaWikiArchiveHelper');

const CACHE_DIR = path.resolve(__dirname, '../storage/pilots/cache/darshanas');

async function main() {
  const refresh = process.argv.includes('--refresh');
  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const filter = onlyArg
    ? new Set(onlyArg.split('=')[1].split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))
    : null;

  fs.mkdirSync(CACHE_DIR, { recursive: true });

  const selected = DARSHANAS_CATALOG.filter((d) => !filter || filter.has(d.key) || filter.has(d.slug));

  // 1. Cache Sanskrit sources (sa.wikisource.org)
  for (const d of selected) {
    const outSa = path.join(CACHE_DIR, `sa_${d.key}.json`);
    if (!refresh && fs.existsSync(outSa) && fs.statSync(outSa).size > 300) {
      const cached = JSON.parse(fs.readFileSync(outSa, 'utf8'));
      console.log(`[SA Cache Hit] ${d.key}: ${cached.pages?.length || 0} pages`);
      continue;
    }

    let titles = [];
    if (d.fetchMode === 'exact') {
      titles = [d.saPrefix];
    } else if (d.fetchMode === 'prefix') {
      titles = await getAllPagesByPrefix('sa.wikisource.org', d.saPrefix);
    }

    const pages = await fetchWikiPagesBatched('sa.wikisource.org', titles, 20);
    if (pages.length === 0) {
      throw new Error(`Zero Sanskrit pages fetched for ${d.key} (${d.saPrefix})`);
    }
    fs.writeFileSync(
      outSa,
      JSON.stringify({ key: d.key, slug: d.slug, fetchedAt: new Date().toISOString(), pages }, null, 2),
      'utf8'
    );
    console.log(`[SA Cached] ${d.key}: ${pages.length} pages`);
  }

  // 2. Cache EN Wikisource pages (if any, e.g., Charles Johnston 1912 Yoga Sutras)
  for (const d of selected) {
    if (!d.enWikiTitles || d.enWikiTitles.length === 0) continue;
    const outEnWiki = path.join(CACHE_DIR, `en_wikisource_${d.key}.json`);
    if (!refresh && fs.existsSync(outEnWiki) && fs.statSync(outEnWiki).size > 500) {
      console.log(`[EN Wikisource Cache Hit] ${d.key}`);
      continue;
    }
    const pages = await fetchWikiPagesBatched('en.wikisource.org', d.enWikiTitles, 20);
    if (pages.length === 0) {
      throw new Error(`Zero EN Wikisource pages fetched for ${d.key}`);
    }
    fs.writeFileSync(
      outEnWiki,
      JSON.stringify({ key: d.key, slug: d.slug, fetchedAt: new Date().toISOString(), pages }, null, 2),
      'utf8'
    );
    console.log(`[EN Wikisource Cached] ${d.key}: ${pages.length} pages`);
  }

  // 3. Cache deduplicated pre-1929 Archive.org English volumes
  const uniqueArchiveIds = [];
  const seenArchive = new Set();
  for (const d of selected) {
    for (const id of d.enArchiveIds || []) {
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

  console.log('[Cache Darshanas Complete] Ready in', CACHE_DIR);
}

main().catch((err) => {
  console.error('[cacheDarshanaSources] Fatal error:', err);
  process.exit(1);
});
