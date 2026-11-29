/**
 * cacheUpanishadSources.js
 *
 * Caches verified Public Domain / CC-BY-SA-4.0 sources for the 12 additional
 * Principal Upanishads (Kena through Maitrayani; Isha is already live) into:
 *   backend/storage/pilots/cache/upanishads/
 *
 * Sources:
 *  - Sanskrit (sa): sa.wikisource.org (CC-BY-SA-4.0) with subpage recursion
 *  - English (en): R. E. Hume 1921 "The Thirteen Principal Upanishads" (CC-PD-Mark)
 *  - Hindi (hi): Pre-1929 DLI volumes (Pt. Rajaram 1913-1924, Bhimsen Sharma 1920,
 *                Pt. Aryamuni 1922, Babu Zalim Singh 1923)
 */
'use strict';

const fs = require('fs');
const path = require('path');

const OUT_DIR = path.join(__dirname, '..', 'storage', 'pilots', 'cache', 'upanishads');
const SA_DIR = path.join(OUT_DIR, 'sa');
const HI_DIR = path.join(OUT_DIR, 'hi');
const UA = 'SanatanaDharmaLibrary/1.0 (upanishads-cache@localhost)';

fs.mkdirSync(SA_DIR, { recursive: true });
fs.mkdirSync(HI_DIR, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SA_UPANISHAD_PAGES = [
  {
    slug: 'kena-upanishad',
    titles: ['केनोपनिषत्'],
  },
  {
    slug: 'katha-upanishad',
    titles: [
      'कठोपनिषत्/प्रथमोध्यायः/प्रथमवल्ली',
      'कठोपनिषत्/प्रथमोध्यायः/द्वितीयवल्ली',
      'कठोपनिषत्/प्रथमोध्यायः/तृतीयवल्ली',
      'कठोपनिषत्/द्वितीयोध्यायः/प्रथमवल्ली',
      'कठोपनिषत्/द्वितीयोध्यायः/द्वितीयवल्ली',
      'कठोपनिषत्/द्वितीयोध्यायः/तृतीयवल्ली',
      'कठोपनिषदत्/प्रथमोध्यायः',
      'कठोपनिषदत्/द्वितीयोध्यायः',
      'कठोपनिषत्',
    ],
  },
  {
    slug: 'prashna-upanishad',
    titles: [
      'प्रश्नोपनिषत्/प्रथमः प्रश्नः',
      'प्रश्नोपनिषत्/द्वितीयः प्रश्नः',
      'प्रश्नोपनिषत्/तृतीयः प्रश्नः',
      'प्रश्नोपनिषत्/चतुर्थः प्रश्नः',
      'प्रश्नोपनिषत्/पञ्चमः प्रश्नः',
      'प्रश्नोपनिषत्/षष्ठः प्रश्नः',
      'प्रश्\u200Dनोपनिषत्',
    ],
  },
  {
    slug: 'mundaka-upanishad',
    titles: ['मुण्डकोपनिषत्'],
  },
  {
    slug: 'mandukya-upanishad',
    titles: ['माण्डुक्योपनिषत्'],
  },
  {
    slug: 'taittiriya-upanishad',
    titles: [
      'तैत्तिरीयोपनिषदत्/शिक्षावल्ली',
      'तैत्तिरीयोपनिषदत्/ब्रह्मानन्दवल्ली',
      'तैत्तिरीयोपनिषदत्/भृगुवल्ली',
      'तैत्तिरीयोपनिषत्',
    ],
  },
  {
    slug: 'aitareya-upanishad',
    titles: ['ऐतरेयोपनिषद्'],
  },
  {
    slug: 'chandogya-upanishad',
    titles: [
      'छान्दोग्योपनिषद्/अध्यायः १',
      'छान्दोग्योपनिषद्/अध्यायः २',
      'छान्दोग्योपनिषद्/अध्यायः ३',
      'छान्दोग्योपनिषद्/अध्यायः ४',
      'छान्दोग्योपनिषद्/अध्यायः ५',
      'छान्दोग्योपनिषद्/अध्यायः ६',
      'छान्दोग्योपनिषद्/अध्यायः ७',
      'छान्दोग्योपनिषद्/अध्यायः ८',
      'छान्दोग्योपनिषत्',
    ],
  },
  {
    slug: 'brihadaranyaka-upanishad',
    titles: [
      'बृहदारण्यक उपनिषद् 1',
      'बृहदारण्यक उपनिषद् 2',
      'बृहदारण्यक उपनिषद् 3',
      'बृहदारण्यक उपनिषद् 4',
      'बृहदारण्यक उपनिषद् 5',
      'बृहदारण्यक उपनिषद् 6',
      'बृहदारण्यक उपनिषद् 6p',
    ],
  },
  {
    slug: 'shvetashvatara-upanishad',
    titles: [
      'श्वेताश्वतरोपनिषत्/प्रथमः अध्यायः',
      'श्वेताश्वतरोपनिषत्/द्वितीयः अध्यायः',
      'श्वेताश्वतरोपनिषत्/तृतीयः अध्यायः',
      'श्वेताश्वतरोपनिषत्/चतुर्थः अध्यायः',
      'श्वेताश्वतरोपनिषत्/पञ्चमः अध्यायः',
      'श्वेताश्वतरोपनिषत्/षष्ठः अध्यायः',
      'श्वेताश्वतरोपनिषत्',
    ],
  },
  {
    slug: 'kaushitaki-upanishad',
    titles: ['कौषीतकिब्राह्मणोपनिषत्'],
  },
  {
    slug: 'maitrayani-upanishad',
    titles: ['मैत्रायण्युपनिषत्'],
  },
];

const ARCHIVE_FILES = [
  { out: path.join(OUT_DIR, 'en_hume_1921.txt'), id: 'TheThirteenPrincipalUpanishads_201903' },
  { out: path.join(OUT_DIR, 'en_muller_sbe01.txt'), id: '1922707.0007.001.umich.edu' },
  { out: path.join(OUT_DIR, 'en_muller_sbe15.txt'), id: 'mlbd.upanishadssacred0000vol-15.unse_x5j4' },
  { out: path.join(HI_DIR, 'hi_bhimsen_kena_1920.txt'), id: 'in.ernet.dli.2015.343172' },
  { out: path.join(HI_DIR, 'hi_aryamuni_1922.txt'), id: 'in.ernet.dli.2015.343161' },
  { out: path.join(HI_DIR, 'hi_zalim_prashna_1923.txt'), id: 'in.ernet.dli.2015.343304' },
  { out: path.join(HI_DIR, 'hi_rajaram_mundaka_mandukya_1921.txt'), id: 'in.ernet.dli.2015.343174' },
  { out: path.join(HI_DIR, 'hi_rajaram_taittiriya_1923.txt'), id: 'in.ernet.dli.2015.343171' },
  { out: path.join(HI_DIR, 'hi_rajaram_aitareya_1924.txt'), id: 'in.ernet.dli.2015.343173' },
  { out: path.join(HI_DIR, 'hi_rajaram_chandogya_1915.txt'), id: 'in.ernet.dli.2015.343214' },
  { out: path.join(HI_DIR, 'hi_rajaram_brihadaranyaka_1913.txt'), id: 'in.ernet.dli.2015.343210' },
  { out: path.join(HI_DIR, 'hi_rajaram_shvetashvatara_1924.txt'), id: 'in.ernet.dli.2015.343167' },
];

async function fetchWithRetry(url, postParams = null, retries = 5) {
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const opts = postParams
        ? {
            method: 'POST',
            headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams(postParams).toString(),
            signal: AbortSignal.timeout(45000),
          }
        : { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(45000) };
      const res = await fetch(url, opts);
      if (res.status === 429 || res.status === 503 || res.status === 502) {
        const retryAfter = parseInt(res.headers.get('retry-after') || '0', 10);
        const waitMs = Math.max(retryAfter ? retryAfter * 1000 : 0, 4000 * Math.pow(2, attempt));
        console.warn(`  [Retry ${attempt + 1}] HTTP ${res.status} waiting ${waitMs}ms...`);
        await sleep(waitMs);
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
      return await res.text();
    } catch (err) {
      if (err?.cause?.code === 'ENOTFOUND' || attempt === retries - 1) throw err;
      await sleep(2000 * (attempt + 1));
    }
  }
  throw new Error(`Failed after ${retries} attempts: ${url}`);
}

async function fetchSaPages(titles) {
  const txt = await fetchWithRetry('https://sa.wikisource.org/w/api.php', {
    action: 'query',
    redirects: '1',
    prop: 'revisions',
    rvprop: 'ids|content',
    rvslots: 'main',
    format: 'json',
    titles: titles.join('|'),
  });
  return JSON.parse(txt);
}

async function cacheSanskritUpanishads(force = false) {
  const allTitles = [...new Set(SA_UPANISHAD_PAGES.flatMap((u) => u.titles))];
  const rawPagesByTitle = new Map();

  for (let i = 0; i < allTitles.length; i += 25) {
    const chunk = allTitles.slice(i, i + 25);
    const data = await fetchSaPages(chunk);
    const redirMap = new Map((data.query?.redirects || []).map((r) => [r.from, r.to]));
    const byTitle = new Map(Object.values(data.query?.pages || {}).map((p) => [p.title, p]));
    for (const orig of chunk) {
      const target = redirMap.get(orig) || orig;
      const p = byTitle.get(target) || byTitle.get(orig);
      if (p) {
        rawPagesByTitle.set(orig, {
          requestedTitle: orig,
          resolvedTitle: p.title,
          missing: Boolean(p.missing),
          pageid: p.pageid || null,
          revid: p.revisions?.[0]?.revid || null,
          wikitext: p.revisions?.[0]?.slots?.main?.['*'] || '',
        });
      }
    }
    await sleep(1400);
  }

  for (const u of SA_UPANISHAD_PAGES) {
    const outPath = path.join(SA_DIR, `${u.slug}.json`);
    if (!force && fs.existsSync(outPath) && fs.statSync(outPath).size > 200) {
      console.log(`  [SA ${u.slug}] Cached`);
      continue;
    }
    const pages = u.titles
      .map((t) => rawPagesByTitle.get(t))
      .filter((p) => p && !p.missing && p.wikitext.trim().length > 0);
    fs.writeFileSync(outPath, JSON.stringify({ slug: u.slug, source: 'sa.wikisource.org', pages }, null, 2));
    console.log(`  [SA ${u.slug}] Saved ${pages.length} subpages (${pages.reduce((a, b) => a + b.wikitext.length, 0)} chars)`);
  }
}

async function cacheArchiveTexts(force = false) {
  for (const item of ARCHIVE_FILES) {
    if (!force && fs.existsSync(item.out) && fs.statSync(item.out).size > 10000) {
      console.log(`  [Archive ${path.basename(item.out)}] Cached (${fs.statSync(item.out).size} bytes)`);
      continue;
    }
    const metaRaw = await fetchWithRetry(`https://archive.org/metadata/${encodeURIComponent(item.id)}`);
    const meta = JSON.parse(metaRaw);
    const tf =
      (meta.files || []).find((f) => f.name.endsWith('_djvu.txt')) ||
      (meta.files || []).find((f) => f.name.endsWith('.txt'));
    if (!tf || Number(tf.size || 0) === 0) {
      console.warn(`  [Archive ${item.id}] No _djvu.txt found!`);
      continue;
    }
    const url = `https://archive.org/download/${encodeURIComponent(item.id)}/${encodeURIComponent(tf.name)}`;
    const txt = await fetchWithRetry(url);
    fs.writeFileSync(item.out, txt, 'utf8');
    console.log(`  [Archive ${path.basename(item.out)}] Saved ${txt.length} chars from ${item.id}`);
    await sleep(300);
  }
}

async function main() {
  const force = process.argv.includes('--force');
  console.log('=== Caching 12 Principal Upanishads Sources ===');
  await cacheSanskritUpanishads(force);
  await cacheArchiveTexts(force);
  console.log('=== Upanishad caching finished ===');
}

main().catch((err) => {
  console.error('[Upanishad Cacher FATAL]', err);
  process.exit(1);
});
