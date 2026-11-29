/**
 * cacheVyasaMahabharataSources.js
 *
 * Resumable Step-4 cacher for Vyasa Mahabharata (All 18 Parvas):
 *   1. Sanskrit base text + Nilakantha Tippana from sa.wikisource.org (CC-BY-SA-4.0)
 *      via batched 25-title MediaWiki API queries with polite backoff ->
 *      storage/pilots/cache/mb_sa_parva_<1..18>.json
 *   2. English prose translation (Kisari Mohan Ganguli, 1883-1896, CC-PD-Mark)
 *      via Archive.org mahatxt_202008/mahatxt.zip (maha01.txt .. maha18.txt) ->
 *      storage/pilots/cache/mahatxt/maha01.txt .. maha18.txt
 *   3. Hindi pre-1929 / CC0-1.0 Public Domain OCR volumes from Archive.org ->
 *      storage/pilots/cache/mb_hi/*.txt
 *
 * Usage:
 *   node scripts/cacheVyasaMahabharataSources.js
 *   node scripts/cacheVyasaMahabharataSources.js --skip-hi   # Only sa + en
 */
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const CACHE_DIR = path.join(__dirname, '..', 'storage', 'pilots', 'cache');
const KMG_DIR = path.join(CACHE_DIR, 'mahatxt');
const HI_DIR = path.join(CACHE_DIR, 'mb_hi');
const UA = 'SanatanaDharmaLibrary/1.0 (preservation@localhost)';

fs.mkdirSync(CACHE_DIR, { recursive: true });
fs.mkdirSync(KMG_DIR, { recursive: true });
fs.mkdirSync(HI_DIR, { recursive: true });

const HINDI_ARCHIVE_SOURCES = [
  { key: 'p01_adi_ramditta_1912', id: 'in.ernet.dli.2015.343753', parvas: [1], sourceKey: 'naval-kishore-1926-mahabharata-hi' },
  { key: 'p01_adi_kesari_1922', id: 'in.ernet.dli.2015.483388', parvas: [1], sourceKey: 'naval-kishore-1926-mahabharata-hi' },
  { key: 'p02_sabha_kunjbihari_1922', id: 'in.ernet.dli.2015.483387', parvas: [2], sourceKey: 'naval-kishore-1926-mahabharata-hi' },
  {
    key: 'p03_vana_kunjbihari_1927',
    id: 'gScH_mahabharat-bhasha-van-parva-by-kunjavihari-lalji-1927-missing-pages-naval-kishore-press',
    parvas: [3],
    sourceKey: 'naval-kishore-1926-mahabharata-hi',
  },
  { key: 'p04_virata_ramswarup_1913', id: 'in.ernet.dli.2015.400095', parvas: [4], sourceKey: 'sharma-1913-mahabharata-hi' },
  { key: 'p05_udyoga_ramswarup_1928', id: 'in.ernet.dli.2015.540928', parvas: [5], sourceKey: 'sharma-1913-mahabharata-hi' },
  {
    key: 'p06_bhishma_kalicharan_1926',
    id: 'ytuG_mahabharat-bhasha-bhishma-parva-trans.-by-kalicharan-chaurasiya-gaud-1926-naval-kishore-press',
    parvas: [6],
    sourceKey: 'naval-kishore-1926-mahabharata-hi',
  },
  { key: 'p06_bhishma_nk_1926', id: 'MahabharatHindiBhishmaParva1926NavalKishorePress', parvas: [6], sourceKey: 'naval-kishore-1926-mahabharata-hi' },
  { key: 'p07_drona_gangaprasad_1910', id: 'in.ernet.dli.2015.345466', parvas: [7], sourceKey: 'gangaprasad-1909-mahabharata-hi' },
  { key: 'p07_drona_vedvyash_1923', id: 'in.ernet.dli.2015.342284', parvas: [7], sourceKey: 'naval-kishore-1926-mahabharata-hi' },
  { key: 'p08_karna_nk_1913', id: 'in.ernet.dli.2015.483389', parvas: [8], sourceKey: 'naval-kishore-1926-mahabharata-hi' },
  { key: 'p08_karna_nk_cc0', id: 'MahabharatKarnaParvaNavalKishorePress', parvas: [8], sourceKey: 'naval-kishore-1926-mahabharata-hi' },
  { key: 'p09_shalya_kalicharan_1889', id: 'in.ernet.dli.2015.343769', parvas: [9, 10, 11], sourceKey: 'naval-kishore-1926-mahabharata-hi' },
  { key: 'p09_shalya_kalicharan_1915', id: 'cfJB_mahabharat-bhasha-translation-by-kalicharan-gowda-1915-munshi-naval-kishore-lacknow', parvas: [9], sourceKey: 'naval-kishore-1926-mahabharata-hi' },
  { key: 'p12_shanti_kalicharan_1912', id: 'in.ernet.dli.2015.321960', parvas: [12], sourceKey: 'naval-kishore-1926-mahabharata-hi' },
  { key: 'p12_shanti_545957', id: 'in.ernet.dli.2015.545957', parvas: [12], sourceKey: 'naval-kishore-1926-mahabharata-hi' },
  { key: 'p14_ashvamedha_1852', id: 'in.ernet.dli.2015.540886', parvas: [14], sourceKey: 'naval-kishore-1926-mahabharata-hi' },
  { key: 'p15_18_kalicharan_1889', id: 'in.ernet.dli.2015.483386', parvas: [15, 16, 17, 18], sourceKey: 'naval-kishore-1926-mahabharata-hi' },
  // Multi-parva pre-1929 volumes to inspect for Parva 10, 11, 13 (Sauptika, Stri, Anushasana)
  { key: 'multi_gokulchandra_1895', id: 'in.ernet.dli.2015.343770', parvas: [10, 11, 13], sourceKey: 'naval-kishore-1926-mahabharata-hi' },
  { key: 'multi_navalkishore_1898', id: 'in.ernet.dli.2015.321958', parvas: [10, 11, 13], sourceKey: 'naval-kishore-1926-mahabharata-hi' },
  { key: 'multi_malviya_1924', id: 'in.ernet.dli.2015.483052', parvas: [10, 11, 13], sourceKey: 'naval-kishore-1926-mahabharata-hi' },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchWithRetry(url, asBuffer = false, retries = 5, fetchOpts = {}) {
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const res = await fetch(url, {
        ...fetchOpts,
        headers: { 'User-Agent': UA, ...(fetchOpts.headers || {}) },
        signal: AbortSignal.timeout(45000),
      });
      if (res.status === 429 || res.status === 503 || res.status === 502) {
        const retryAfter = parseInt(res.headers.get('retry-after') || '0', 10);
        const waitMs = Math.max(retryAfter ? retryAfter * 1000 : 0, 5000 * Math.pow(2, attempt));
        console.warn(`  [Retry ${attempt + 1}] HTTP ${res.status} waiting ${waitMs}ms...`);
        await sleep(waitMs);
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      const buf = Buffer.from(await res.arrayBuffer());
      return asBuffer ? buf : buf.toString('utf8');
    } catch (err) {
      if (err?.cause?.code === 'ENOTFOUND' || /HTTP 414/i.test(err.message)) {
        throw err;
      }
      if (attempt === retries - 1) throw err;
      const waitMs = 2000 * (attempt + 1);
      console.warn(`  [Err Retry ${attempt + 1}] ${err.message} waiting ${waitMs}ms...`);
      await sleep(waitMs);
    }
  }
  throw new Error(`Failed after ${retries} attempts: ${url}`);
}

async function fetchJson(url, postParams = null) {
  const fetchOpts = postParams
    ? {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(postParams).toString(),
      }
    : {};
  const txt = await fetchWithRetry(url, false, 5, fetchOpts);
  const parsed = JSON.parse(txt);
  if (parsed.error && /ratelimited|maxlag/i.test(String(parsed.error.code || parsed.error.info))) {
    throw new Error(`API_RATE_LIMIT: ${parsed.error.info}`);
  }
  return parsed;
}

async function listParvaTitles(parvaNum) {
  const prefix = `महाभारतम्-${String(parvaNum).padStart(2, '0')}-`;
  let apcontinue = '';
  const all = [];
  do {
    const qs =
      `action=query&list=allpages&apprefix=${encodeURIComponent(prefix)}&aplimit=500&format=json` +
      (apcontinue ? `&apcontinue=${encodeURIComponent(apcontinue)}` : '');
    const data = await fetchJson(`https://sa.wikisource.org/w/api.php?${qs}`);
    const batch = data.query?.allpages || [];
    for (const p of batch) all.push(p.title);
    apcontinue = data.continue?.apcontinue || '';
    if (apcontinue) await sleep(500);
  } while (apcontinue);

  // Filter strictly numbered Adhyaya pages and sort by trailing numeric index
  const re = new RegExp(`^महाभारतम्-${String(parvaNum).padStart(2, '0')}-[^-]+-(\\d+)$`);
  return all
    .map((title) => {
      const m = title.match(re);
      return m ? { title, adhyayaNum: parseInt(m[1], 10) } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.adhyayaNum - b.adhyayaNum);
}

async function cacheSanskritParva(parvaNum, force = false) {
  const outPath = path.join(CACHE_DIR, `mb_sa_parva_${parvaNum}.json`);
  if (!force && fs.existsSync(outPath)) {
    try {
      const existing = JSON.parse(fs.readFileSync(outPath, 'utf8'));
      const hasRedirectStub = (existing.pages || []).some((p) => /^#(REDIRECT|पुनर्निदेशन)/i.test((p.wikitext || '').trim()));
      if (Array.isArray(existing.pages) && existing.pages.length > 0 && existing.complete && !hasRedirectStub) {
        console.log(`  [SA P${String(parvaNum).padStart(2, '0')}] Cached (${existing.pages.length} Adhyayas)`);
        return existing;
      }
    } catch {
      // Re-fetch corrupt partial file
    }
  }

  const indexEntries = await listParvaTitles(parvaNum);
  const pages = [];
  for (let i = 0; i < indexEntries.length; i += 50) {
    const chunk = indexEntries.slice(i, i + 50);
    const titlesParam = chunk.map((c) => c.title).join('|');
    let data = null;
    for (let retry = 0; retry < 6; retry++) {
      try {
        data = await fetchJson('https://sa.wikisource.org/w/api.php', {
          action: 'query',
          redirects: '1',
          prop: 'revisions',
          rvprop: 'ids|content',
          rvslots: 'main',
          format: 'json',
          titles: titlesParam,
        });
        break;
      } catch (err) {
        const waitMs = 5000 * (retry + 1);
        console.warn(`  [SA P${parvaNum} batch ${i}] ${err.message}, sleeping ${waitMs}ms`);
        await sleep(waitMs);
      }
    }
    if (!data) throw new Error(`Failed batch for Parva ${parvaNum} at index ${i}`);

    const redirectMap = new Map(
      (data.query?.redirects || []).map((r) => [r.from, r.to])
    );
    const byTitle = new Map(Object.values(data.query?.pages || {}).map((p) => [p.title, p]));
    for (const item of chunk) {
      const targetTitle = redirectMap.get(item.title) || item.title;
      const page = byTitle.get(targetTitle) || byTitle.get(item.title);
      const rev = page?.revisions?.[0];
      const wikitext = rev?.slots?.main?.['*'] || '';
      pages.push({
        parvaNum,
        adhyayaNum: item.adhyayaNum,
        title: item.title,
        resolvedTitle: page?.title || item.title,
        pageid: page?.pageid || null,
        revid: rev?.revid || null,
        hasTable: /<table/i.test(wikitext),
        hasPoem: /<poem/i.test(wikitext),
        wikitext,
      });
    }
    await sleep(1800);
  }

  const payload = {
    parvaNum,
    source: 'https://sa.wikisource.org',
    license: 'CC-BY-SA-4.0',
    fetchedAt: new Date().toISOString(),
    complete: pages.length === indexEntries.length && pages.length > 0,
    pages,
  };
  fs.writeFileSync(outPath, JSON.stringify(payload));
  const tblCount = pages.filter((p) => p.hasTable).length;
  const poemCount = pages.filter((p) => p.hasPoem).length;
  const emptyCount = pages.filter((p) => !p.wikitext.trim()).length;
  console.log(
    `  [SA P${String(parvaNum).padStart(2, '0')}] Saved ${pages.length} Adhyayas (table=${tblCount}, poem=${poemCount}, empty=${emptyCount})`
  );
  return payload;
}

function extractZipToDir(zipBuf, destDir) {
  let eocdOffset = -1;
  for (let i = zipBuf.length - 22; i >= Math.max(0, zipBuf.length - 65558); i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) throw new Error('ZIP End of Central Directory not found');

  const cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);
  const totalEntries = zipBuf.readUInt16LE(eocdOffset + 10);
  let pos = cdOffset;
  const extracted = [];

  for (let idx = 0; idx < totalEntries; idx++) {
    if (zipBuf.readUInt32LE(pos) !== 0x02014b50) break;
    const method = zipBuf.readUInt16LE(pos + 10);
    const compSize = zipBuf.readUInt32LE(pos + 20);
    const uncompSize = zipBuf.readUInt32LE(pos + 24);
    const nameLen = zipBuf.readUInt16LE(pos + 28);
    const extraLen = zipBuf.readUInt16LE(pos + 30);
    const commentLen = zipBuf.readUInt16LE(pos + 32);
    const localHeaderOffset = zipBuf.readUInt32LE(pos + 42);
    const entryName = path.basename(zipBuf.toString('utf8', pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;

    const lhNameLen = zipBuf.readUInt16LE(localHeaderOffset + 26);
    const lhExtraLen = zipBuf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
    const compData = zipBuf.subarray(dataStart, dataStart + compSize);

    let outBuf;
    if (method === 0) outBuf = compData;
    else if (method === 8) outBuf = zlib.inflateRawSync(compData);
    else throw new Error(`Unsupported ZIP compression method ${method} for ${entryName}`);

    if (outBuf.length !== uncompSize) {
      console.warn(`  [ZIP] Size mismatch for ${entryName}: got ${outBuf.length} vs ${uncompSize}`);
    }
    const targetPath = path.join(destDir, entryName);
    fs.writeFileSync(targetPath, outBuf);
    extracted.push({ file: entryName, size: outBuf.length });
  }
  return extracted;
}

async function cacheKmgEnglish(force = false) {
  const existingFiles = fs.readdirSync(KMG_DIR).filter((f) => /^maha\d{2}\.txt$/i.test(f));
  if (!force && existingFiles.length === 18) {
    console.log(`  [EN KMG] All 18 files cached in ${KMG_DIR}`);
    return existingFiles.sort();
  }
  console.log('  [EN KMG] Downloading mahatxt_202008/mahatxt.zip (~5.2 MB)...');
  const zipPath = path.join(CACHE_DIR, 'mb_kmg_mahatxt.zip');
  let zipBuf;
  if (!force && fs.existsSync(zipPath) && fs.statSync(zipPath).size > 5000000) {
    zipBuf = fs.readFileSync(zipPath);
  } else {
    zipBuf = await fetchWithRetry('https://archive.org/download/mahatxt_202008/mahatxt.zip', true);
    fs.writeFileSync(zipPath, zipBuf);
  }
  const extracted = extractZipToDir(zipBuf, KMG_DIR);
  console.log(`  [EN KMG] Extracted ${extracted.length} files.`);
  return extracted.map((e) => e.file).sort();
}

async function cacheHindiVolumes(force = false) {
  const manifest = [];
  for (const src of HINDI_ARCHIVE_SOURCES) {
    const outPath = path.join(HI_DIR, `${src.key}.txt`);
    if (!force && fs.existsSync(outPath) && fs.statSync(outPath).size > 50000) {
      console.log(`  [HI ${src.key}] Cached (${fs.statSync(outPath).size} bytes)`);
      manifest.push({ ...src, file: outPath, size: fs.statSync(outPath).size });
      continue;
    }
    try {
      const meta = await fetchJson(`https://archive.org/metadata/${encodeURIComponent(src.id)}`);
      const djvuFile =
        (meta.files || []).find((f) => f.name.endsWith('_djvu.txt')) ||
        (meta.files || []).find((f) => f.name.endsWith('.txt'));
      if (!djvuFile || Number(djvuFile.size || 0) === 0) {
        console.warn(`  [HI ${src.key}] No text file on ${src.id}`);
        continue;
      }
      const url = `https://archive.org/download/${encodeURIComponent(src.id)}/${encodeURIComponent(djvuFile.name)}`;
      const text = await fetchWithRetry(url, false);
      fs.writeFileSync(outPath, text, 'utf8');
      console.log(`  [HI ${src.key}] Saved ${text.length} chars (${djvuFile.name})`);
      manifest.push({ ...src, file: outPath, size: Buffer.byteLength(text, 'utf8'), djvuName: djvuFile.name });
      await sleep(300);
    } catch (err) {
      console.warn(`  [HI ${src.key}] Failed (${src.id}): ${err.message}`);
    }
  }
  fs.writeFileSync(path.join(HI_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return manifest;
}

async function main() {
  const force = process.argv.includes('--force');
  const skipHi = process.argv.includes('--skip-hi');

  console.log('=== Vyasa Mahabharata 18-Parva Cacher ===');
  const saSummary = [];
  for (let p = 1; p <= 18; p++) {
    const payload = await cacheSanskritParva(p, force);
    saSummary.push({ parva: p, adhyayas: payload.pages.length });
  }

  await cacheKmgEnglish(force);

  if (!skipHi) {
    console.log('\n=== Caching Pre-1929 / CC0 Hindi Mahabharata OCR Volumes ===');
    await cacheHindiVolumes(force);
  }

  console.log('\n=== SA Parva Totals ===');
  console.log(saSummary.map((s) => `P${String(s.parva).padStart(2, '0')}:${s.adhyayas}`).join(' | '));
  console.log('Total Adhyaya pages:', saSummary.reduce((acc, s) => acc + s.adhyayas, 0));
}

main().catch((err) => {
  console.error('FATAL:', err);
  process.exit(1);
});
