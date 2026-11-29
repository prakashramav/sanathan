'use strict';

/**
 * cachePuranaSources.js
 *
 * Politely downloads and locally caches:
 *  1) All 19 Sanskrit Mahapuranas (18 Ashtadasha + Vayu Purana) from sa.wikisource.org (CC BY-SA 4.0)
 *  2) All 7 verified Pre-1929 Public Domain English Archive scans
 *  3) Bammera Potana's 15th-c. Andhra Maha Bhagavatam from te.wikisource.org (Unicode Telugu)
 *
 * Usage:
 *   node scripts/cachePuranaSources.js
 *   node scripts/cachePuranaSources.js --only=vishnu,bhagavata
 *   node scripts/cachePuranaSources.js --refresh
 */
const fs = require('fs');
const path = require('path');
const { PURANAS_CATALOG } = require('./lib/puranaCatalog');

const CACHE_DIR = path.join(__dirname, '..', 'storage', 'pilots', 'cache', 'puranas');
const HEADERS = {
  'User-Agent': 'SanatanaDharmaLibraryBot/1.0 (https://github.com/prakashramav/sanathan)',
  'Api-User-Agent': 'SanatanaDharmaLibraryBot/1.0 (https://github.com/prakashramav/sanathan)',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function isNetworkUnavailable(err) {
  return ['ENOTFOUND', 'ECONNREFUSED', 'EAI_AGAIN'].includes(err?.cause?.code || err?.code);
}

async function fetchJson(url, timeoutMs = 30000, postParams = null) {
  for (let i = 0; i < 5; i++) {
    await sleep(220);
    try {
      const opts = { signal: AbortSignal.timeout(timeoutMs), headers: HEADERS };
      if (postParams) {
        opts.method = 'POST';
        opts.body = new URLSearchParams(postParams);
      }
      const res = await fetch(url, opts);
      if (res.status === 429 || res.status >= 500) {
        await sleep(2500 * (i + 1));
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.json();
    } catch (err) {
      if (isNetworkUnavailable(err) || i === 4) throw err;
      await sleep(2000 * (i + 1));
    }
  }
}

async function fetchText(url, timeoutMs = 120000) {
  for (let i = 0; i < 4; i++) {
    await sleep(300);
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: HEADERS });
      if (res.status === 429 || res.status >= 500) {
        await sleep(3000 * (i + 1));
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.text();
    } catch (err) {
      if (isNetworkUnavailable(err) || i === 3) throw err;
      await sleep(2500 * (i + 1));
    }
  }
}

async function getAllPagesByPrefix(host, prefix) {
  const titles = [];
  let apcontinue = '';
  do {
    const url =
      `https://${host}/w/api.php?action=query&list=allpages&apprefix=${encodeURIComponent(prefix)}&aplimit=500&format=json` +
      (apcontinue ? `&apcontinue=${encodeURIComponent(apcontinue)}` : '');
    const data = await fetchJson(url, 30000);
    for (const p of data.query?.allpages || []) titles.push(p.title);
    apcontinue = data.continue?.apcontinue || '';
  } while (apcontinue);
  return titles;
}

async function fetchWikiPagesBatched(host, titles, batchSize = 20) {
  const byRequestedTitle = new Map();
  const singleFallback = [];

  for (let i = 0; i < titles.length; i += batchSize) {
    const chunk = titles.slice(i, i + batchSize);
    const data = await fetchJson(`https://${host}/w/api.php`, 45000, {
      action: 'query',
      prop: 'revisions',
      rvprop: 'content|ids',
      rvslots: 'main',
      redirects: '1',
      titles: chunk.join('|'),
      format: 'json',
    });

    const normalizedMap = new Map((data.query?.normalized || []).map((n) => [n.to, n.from]));
    const redirectMap = new Map((data.query?.redirects || []).map((r) => [r.to, r.from]));

    for (const p of Object.values(data.query?.pages || {})) {
      if (p.missing || !p.revisions?.[0]) continue;
      const rev = p.revisions[0];
      const wikitext = rev.slots?.main?.['*'] ?? rev['*'] ?? '';
      const entry = { title: p.title, pageid: p.pageid, revid: rev.revid, wikitext };
      byRequestedTitle.set(p.title, entry);
      const fromRedir = redirectMap.get(p.title);
      if (fromRedir) byRequestedTitle.set(fromRedir, { ...entry, title: fromRedir, resolvedTitle: p.title });
      const fromNorm = normalizedMap.get(p.title);
      if (fromNorm) byRequestedTitle.set(fromNorm, { ...entry, title: fromNorm, resolvedTitle: p.title });
    }

    for (const t of chunk) {
      if (!byRequestedTitle.has(t)) singleFallback.push(t);
    }

    if ((i + batchSize) % 200 === 0 || i + batchSize >= titles.length) {
      console.log(`    [${host}] fetched ${Math.min(i + batchSize, titles.length)}/${titles.length} (${byRequestedTitle.size} resolved)...`);
    }
  }

  for (const t of singleFallback) {
    const data = await fetchJson(`https://${host}/w/api.php`, 30000, {
      action: 'query',
      prop: 'revisions',
      rvprop: 'content|ids',
      rvslots: 'main',
      redirects: '1',
      titles: t,
      format: 'json',
    });
    for (const p of Object.values(data.query?.pages || {})) {
      if (p.missing || !p.revisions?.[0]) continue;
      const rev = p.revisions[0];
      const wikitext = rev.slots?.main?.['*'] ?? rev['*'] ?? '';
      byRequestedTitle.set(t, { title: t, resolvedTitle: p.title, pageid: p.pageid, revid: rev.revid, wikitext });
    }
  }

  return titles.map((t) => byRequestedTitle.get(t)).filter(Boolean);
}

async function cacheSanskritPuranas(onlySet, refresh) {
  console.log('\n=== 1. Caching All 19 Sanskrit Mahapuranas (sa.wikisource.org) ===');
  for (const p of PURANAS_CATALOG) {
    if (onlySet && !onlySet.has(p.key)) continue;
    const outFile = path.join(CACHE_DIR, `sa_${p.key}.json`);
    if (!refresh && fs.existsSync(outFile)) {
      const existing = JSON.parse(fs.readFileSync(outFile, 'utf8'));
      console.log(`  [Skip Cached] #${p.num} ${p.key}: ${existing.pages?.length ?? 0} pages`);
      continue;
    }

    console.log(`  [Fetching SA] #${p.num} ${p.title} (${p.saPrefix})...`);
    const titles = await getAllPagesByPrefix('sa.wikisource.org', p.saPrefix);
    console.log(`    Discovered ${titles.length} subpages for ${p.saPrefix}`);
    const pages = await fetchWikiPagesBatched('sa.wikisource.org', titles, 20);
    fs.writeFileSync(
      outFile,
      JSON.stringify({ key: p.key, slug: p.slug, saPrefix: p.saPrefix, totalTitles: titles.length, pages }),
      'utf8'
    );
    console.log(`  [Saved] sa_${p.key}.json (${pages.length} pages)`);
  }
}

async function cacheEnglishArchiveVolumes(onlySet, refresh) {
  console.log('\n=== 2. Caching 7 Pre-1929 Public Domain English Puranas (archive.org) ===');
  for (const p of PURANAS_CATALOG) {
    if (onlySet && !onlySet.has(p.key)) continue;
    if (!p.enArchiveVols || p.enArchiveVols.length === 0) continue;

    for (let vi = 0; vi < p.enArchiveVols.length; vi++) {
      const vol = p.enArchiveVols[vi];
      const outFile = path.join(CACHE_DIR, `en_${p.key}_${vi + 1}.txt`);
      if (!refresh && fs.existsSync(outFile) && fs.statSync(outFile).size > 5000) {
        console.log(`  [Skip Cached EN] ${p.key} Vol ${vi + 1} (${vol.id}, ${(fs.statSync(outFile).size / 1024).toFixed(0)} KB)`);
        continue;
      }

      console.log(`  [Fetching EN] ${p.key} Vol ${vi + 1}: ${vol.id} (${vol.label})...`);
      const meta = await fetchJson(`https://archive.org/metadata/${vol.id}`, 25000);
      const txtCandidates = (meta.files || [])
        .filter((f) => /_djvu\.txt$|\.txt$/i.test(f.name) && !/_meta\.txt$/i.test(f.name))
        .sort((a, b) => Number(b.size || 0) - Number(a.size || 0));
      if (!txtCandidates[0]) {
        console.warn(`  [Warn] No _djvu.txt found for ${vol.id}`);
        continue;
      }
      const txt = await fetchText(`https://archive.org/download/${vol.id}/${encodeURIComponent(txtCandidates[0].name)}`, 120000);
      fs.writeFileSync(outFile, txt, 'utf8');
      console.log(`  [Saved EN] en_${p.key}_${vi + 1}.txt (${(Buffer.byteLength(txt) / 1024).toFixed(0)} KB)`);
    }
  }
}

async function cachePotanaTeluguBhagavatam(onlySet, refresh) {
  if (onlySet && !onlySet.has('bhagavata')) return;
  console.log('\n=== 3. Caching Potana Andhra Maha Bhagavatam (te.wikisource.org) ===');
  const outFile = path.join(CACHE_DIR, 'te_potana_bhagavatam.json');
  if (!refresh && fs.existsSync(outFile)) {
    const existing = JSON.parse(fs.readFileSync(outFile, 'utf8'));
    console.log(`  [Skip Cached TE] Potana Bhagavatam: ${existing.pages?.length ?? 0} pages`);
    return;
  }

  const titles = await getAllPagesByPrefix('te.wikisource.org', 'పోతన తెలుగు భాగవతము');
  console.log(`  Discovered ${titles.length} Potana Telugu Bhagavatam pages`);
  const pages = await fetchWikiPagesBatched('te.wikisource.org', titles, 25);
  fs.writeFileSync(outFile, JSON.stringify({ titlesCount: titles.length, pages }), 'utf8');
  console.log(`  [Saved TE] te_potana_bhagavatam.json (${pages.length} pages)`);
}

async function main() {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const args = process.argv.slice(2);
  const refresh = args.includes('--refresh');
  const onlyArg = args.find((a) => a.startsWith('--only='));
  const onlySet = onlyArg
    ? new Set(onlyArg.slice(7).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean))
    : null;

  await cacheSanskritPuranas(onlySet, refresh);
  await cacheEnglishArchiveVolumes(onlySet, refresh);
  await cachePotanaTeluguBhagavatam(onlySet, refresh);
  console.log('\n[Cache All 19 Puranas Complete]');
}

main().catch((err) => {
  console.error('[Cache Puranas Fatal]', err);
  process.exit(1);
});
