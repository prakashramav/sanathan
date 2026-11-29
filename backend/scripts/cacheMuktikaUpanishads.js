/**
 * cacheMuktikaUpanishads.js
 *
 * Caches all 95 remaining Muktika Upanishads from Sanskrit Wikisource (CC-BY-SA-4.0)
 * into backend/storage/pilots/cache/upanishads/muktika/sa/<slug>.json,
 * automatically resolving redirects & subpage TOC links where present.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');
const { MUKTIKA_95_CONFIGS } = require('./lib/muktikaCatalog');

const OUT_DIR = path.join(__dirname, '..', 'storage', 'pilots', 'cache', 'upanishads', 'muktika', 'sa');
fs.mkdirSync(OUT_DIR, { recursive: true });

const UA = 'SanatanaDharmaLibrary/1.0 (muktika-cache@localhost)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': UA } }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        if (res.statusCode !== 200 || !data.trim().startsWith('{')) {
          return reject(new Error(`HTTP ${res.statusCode}: ${data.slice(0, 120)}`));
        }
        try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

async function batchFetchTitles(titles) {
  const results = new Map();
  const unique = [...new Set(titles.filter(Boolean))];
  for (let i = 0; i < unique.length; i += 8) {
    const batch = unique.slice(i, i + 8);
    const url =
      'https://sa.wikisource.org/w/api.php?action=query&prop=revisions&rvprop=content|ids&rvslots=main&redirects=1&format=json&titles=' +
      encodeURIComponent(batch.join('|'));
    const json = await fetchJson(url);

    const normalizeMap = new Map();
    for (const n of json.query?.normalized || []) normalizeMap.set(n.from, n.to);
    const redirectMap = new Map();
    for (const r of json.query?.redirects || []) redirectMap.set(r.from, r.to);

    const byTitle = new Map();
    for (const p of Object.values(json.query?.pages || {})) {
      if (!p || p.missing !== undefined) continue;
      const rev = p.revisions?.[0];
      const wt = rev?.slots?.main?.['*'] || rev?.['*'] || '';
      byTitle.set(p.title, {
        title: p.title,
        pageid: p.pageid,
        revid: rev?.revid || null,
        wikitext: wt,
      });
    }

    for (const reqTitle of batch) {
      let cur = normalizeMap.get(reqTitle) || reqTitle;
      for (let hop = 0; hop < 4 && redirectMap.has(cur); hop++) cur = redirectMap.get(cur);
      const hit = byTitle.get(cur);
      if (hit) results.set(reqTitle, hit);
    }

    await sleep(300);
  }
  return results;
}

function extractSubpageCandidates(cfg, pageObj) {
  const wt = pageObj?.wikitext || '';
  const extra = [];
  // Detect explicit subpage links like [[महोपनिषत्/१]] or [[नृसिंहतापनी उपनिषद्-2]]
  const re = /\[\[([^|\]]+)(?:\|[^\]]*)?\]\]/g;
  let m;
  while ((m = re.exec(wt)) !== null) {
    const target = m[1].trim();
    if (
      target.startsWith(`${pageObj.title}/`) ||
      target.startsWith(`${cfg.sa}/`) ||
      /^नृसिंह(?:तापनी|पूर्व|उत्तर)/.test(target)
    ) {
      if (!extra.includes(target) && target !== pageObj.title) extra.push(target);
    }
  }
  return extra;
}

async function main() {
  const skipCached = !process.argv.includes('--refresh');
  const pending = [];
  const allTitlesToFetch = [];

  for (const cfg of MUKTIKA_95_CONFIGS) {
    const outFile = path.join(OUT_DIR, `${cfg.slug}.json`);
    if (skipCached && fs.existsSync(outFile) && fs.statSync(outFile).size > 200) continue;
    pending.push(cfg);
    allTitlesToFetch.push(...cfg.saPages);
  }

  console.log(`[Muktika Cache] Pending Upanishads: ${pending.length} / ${MUKTIKA_95_CONFIGS.length}`);
  if (pending.length === 0) return;

  const pageMap = await batchFetchTitles(allTitlesToFetch);

  // Check if any fetched root pages link to subpages
  const extraSubTitles = [];
  const extrasBySlug = new Map();
  for (const cfg of pending) {
    const extras = [];
    for (const t of cfg.saPages) {
      const p = pageMap.get(t);
      if (!p) continue;
      for (const s of extractSubpageCandidates(cfg, p)) {
        if (!cfg.saPages.includes(s) && !extras.includes(s)) {
          extras.push(s);
          extraSubTitles.push(s);
        }
      }
    }
    if (extras.length > 0) extrasBySlug.set(cfg.slug, extras);
  }

  if (extraSubTitles.length > 0) {
    console.log(`[Muktika Cache] Fetching ${extraSubTitles.length} discovered subpage(s)...`);
    const subMap = await batchFetchTitles(extraSubTitles);
    for (const [k, v] of subMap.entries()) pageMap.set(k, v);
  }

  let saved = 0;
  const missing = [];
  for (const cfg of pending) {
    const seenIds = new Set();
    const titles = [...cfg.saPages, ...(extrasBySlug.get(cfg.slug) || [])];
    const pages = [];
    for (const t of titles) {
      const p = pageMap.get(t);
      if (!p || !p.wikitext || p.wikitext.trim().length < 180) continue;
      if (p.pageid && seenIds.has(p.pageid)) continue;
      if (p.pageid) seenIds.add(p.pageid);
      pages.push(p);
    }

    if (pages.length === 0) {
      missing.push(cfg.slug);
      continue;
    }

    const payload = {
      slug: cfg.slug,
      num: cfg.num,
      title: cfg.title,
      source: 'sa.wikisource.org (CC-BY-SA-4.0)',
      cachedAt: new Date().toISOString(),
      pages,
    };
    fs.writeFileSync(path.join(OUT_DIR, `${cfg.slug}.json`), JSON.stringify(payload, null, 2));
    saved += 1;
  }

  console.log(`[Muktika Cache] Saved: ${saved} | Missing: ${missing.length}`, missing);
}

main().catch((err) => {
  console.error('[Muktika Cache ERROR]', err);
  process.exit(1);
});
