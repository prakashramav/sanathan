'use strict';

/**
 * cacheUpavedaSources.js
 *
 * Politely downloads and caches:
 *  1) All 11 Sanskrit Upaveda treatises from sa.wikisource.org (CC BY-SA 4.0)
 *  2) Clean Pre-1929 Public Domain English translations:
 *     - Kautilya Arthashastra (R. Shamasastry 1915, en.wikisource.org)
 *     - Sushruta Samhita Vols. 1–3 (Kunjalal Bhishagratna 1907–1916, archive.org)
 *     - Abhinaya Darpana / The Mirror of Gesture (Coomaraswamy & Duggirala 1917, archive.org)
 *
 * Usage:
 *   node scripts/cacheUpavedaSources.js
 *   node scripts/cacheUpavedaSources.js --only=sushruta,kautilya_arthashastra
 *   node scripts/cacheUpavedaSources.js --refresh
 */
const fs = require('fs');
const path = require('path');
const { UPAVEDAS_CATALOG } = require('./lib/upavedaCatalog');
const {
  getAllPagesByPrefix,
  fetchWikiPagesBatched,
  downloadArchiveDjvuText,
} = require('./lib/mediaWikiArchiveHelper');

const CACHE_DIR = path.join(__dirname, '..', 'storage', 'pilots', 'cache', 'upavedas');

async function cacheSanskritUpavedas(onlySet, refresh) {
  console.log('\n=== 1. Caching All 11 Sanskrit Upaveda Treatises (sa.wikisource.org) ===');
  for (const u of UPAVEDAS_CATALOG) {
    if (onlySet && !onlySet.has(u.key) && !onlySet.has(u.slug)) continue;
    const outFile = path.join(CACHE_DIR, `sa_${u.key}.json`);
    if (!refresh && fs.existsSync(outFile)) {
      const existing = JSON.parse(fs.readFileSync(outFile, 'utf8'));
      console.log(`  [Skip Cached SA] #${u.num} ${u.key}: ${existing.pages?.length ?? 0} pages`);
      continue;
    }

    console.log(`  [Fetching SA] #${u.num} ${u.title} (${u.saPrefix}, mode=${u.fetchMode})...`);
    const titles = u.fetchMode === 'exact'
      ? [u.saPrefix]
      : await getAllPagesByPrefix('sa.wikisource.org', u.saPrefix);
    console.log(`    Discovered ${titles.length} page(s)`);
    const pages = await fetchWikiPagesBatched('sa.wikisource.org', titles, 20);
    fs.writeFileSync(
      outFile,
      JSON.stringify({ key: u.key, slug: u.slug, saPrefix: u.saPrefix, totalTitles: titles.length, pages }),
      'utf8'
    );
    console.log(`  [Saved SA] sa_${u.key}.json (${pages.length} pages)`);
  }
}

async function cacheEnglishUpavedas(onlySet, refresh) {
  console.log('\n=== 2. Caching Pre-1929 Public Domain English Upaveda Sources ===');
  for (const u of UPAVEDAS_CATALOG) {
    if (onlySet && !onlySet.has(u.key) && !onlySet.has(u.slug)) continue;

    // 2a. English Wikisource structured text (Kautilya Arthashastra - Shamasastry 1915)
    if (u.enWikisourcePrefix) {
      const outFile = path.join(CACHE_DIR, `en_${u.key}.json`);
      if (!refresh && fs.existsSync(outFile)) {
        const existing = JSON.parse(fs.readFileSync(outFile, 'utf8'));
        console.log(`  [Skip Cached EN Wiki] ${u.key}: ${existing.pages?.length ?? 0} pages`);
      } else {
        console.log(`  [Fetching EN Wiki] ${u.title} (${u.enWikisourcePrefix})...`);
        const romanBooks = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV'];
        const titles = ['Arthashastra', ...romanBooks.map((r) => `${u.enWikisourcePrefix}${r}`)];
        const pages = await fetchWikiPagesBatched('en.wikisource.org', titles, 16);
        fs.writeFileSync(outFile, JSON.stringify({ key: u.key, pages }), 'utf8');
        console.log(`  [Saved EN Wiki] en_${u.key}.json (${pages.length} pages)`);
      }
    }

    // 2b. Archive.org Pre-1929 DjVu text scans (Sushruta 3 Vols, Abhinaya Darpana 1917)
    if (u.enArchiveVols && u.enArchiveVols.length > 0) {
      for (let vi = 0; vi < u.enArchiveVols.length; vi++) {
        const vol = u.enArchiveVols[vi];
        const outFile = path.join(CACHE_DIR, `en_${u.key}_${vi + 1}.txt`);
        const res = await downloadArchiveDjvuText(vol.id, outFile, refresh);
        const kb = (res.bytes / 1024).toFixed(0);
        if (res.skipped) {
          console.log(`  [Skip Cached EN Archive] ${u.key} Vol ${vi + 1} (${vol.id}, ${kb} KB)`);
        } else {
          console.log(`  [Saved EN Archive] en_${u.key}_${vi + 1}.txt (${kb} KB)`);
        }
      }
    }
  }
}

async function main() {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const args = process.argv.slice(2);
  const refresh = args.includes('--refresh');
  const onlyArg = args.find((a) => a.startsWith('--only='));
  const onlySet = onlyArg
    ? new Set(onlyArg.slice(7).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))
    : null;

  await cacheSanskritUpavedas(onlySet, refresh);
  await cacheEnglishUpavedas(onlySet, refresh);
  console.log('\n[Cache All 11 Upavedas Complete]');
}

main().catch((err) => {
  console.error('[Cache Upavedas Fatal]', err);
  process.exit(1);
});
