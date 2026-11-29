/**
 * cacheVedaSources.js
 *
 * Politely downloads and caches verified Sanskrit (sa.wikisource.org),
 * Public Domain English (en.wikisource.org & archive.org), and verified Pre-1929
 * Public Domain Hindi (sa.wikisource.org Dayananda + Archive.org Dayananda & Kshemakaran)
 * sources for all Four Vedas (Rigveda, Yajurveda [Shukla + Krishna], Samaveda, Atharvaveda).
 *
 * Usage:
 *   node scripts/cacheVedaSources.js
 *   node scripts/cacheVedaSources.js --refresh
 */
'use strict';

const fs = require('fs');
const path = require('path');

const CACHE_DIR = path.resolve(__dirname, '../storage/pilots/cache/vedas');
const SA_DIR = path.join(CACHE_DIR, 'sa');
const EN_DIR = path.join(CACHE_DIR, 'en');
const HI_DIR = path.join(CACHE_DIR, 'hi');
const REFRESH = process.argv.includes('--refresh');

const HEADERS = {
  'User-Agent': 'SanatanaDharmaLibraryBot/1.0 (https://github.com/prakashramav/sanathan)',
  'Api-User-Agent': 'SanatanaDharmaLibraryBot/1.0 (https://github.com/prakashramav/sanathan)',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function ensureDirs() {
  for (const d of [CACHE_DIR, SA_DIR, path.join(SA_DIR, 'rigveda'), EN_DIR, path.join(EN_DIR, 'rigveda'), path.join(EN_DIR, 'atharvaveda_whitney'), HI_DIR]) {
    fs.mkdirSync(d, { recursive: true });
  }
}

function isNetworkUnavailable(err) {
  return ['ENOTFOUND', 'ECONNREFUSED', 'EAI_AGAIN'].includes(err?.cause?.code || err?.code);
}

async function fetchJson(url, timeoutMs = 20000, postParams = null) {
  for (let i = 0; i < 5; i++) {
    await sleep(280);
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

async function fetchText(url, timeoutMs = 90000) {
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

async function listAllPrefix(host, prefix) {
  const titles = [];
  let apc = '';
  for (;;) {
    const url = `https://${host}/w/api.php?action=query&list=allpages&apprefix=${encodeURIComponent(prefix)}&aplimit=500&format=json${apc ? `&apcontinue=${encodeURIComponent(apc)}` : ''}`;
    const data = await fetchJson(url);
    for (const p of data.query?.allpages || []) titles.push(p.title);
    if (!data.continue?.apcontinue) break;
    apc = data.continue.apcontinue;
  }
  return titles;
}

async function fetchWikiPagesBatched(host, titles, batchSize = 30) {
  const pages = [];
  for (let i = 0; i < titles.length; i += batchSize) {
    const chunk = titles.slice(i, i + batchSize);
    const data = await fetchJson(`https://${host}/w/api.php`, 30000, {
      action: 'query',
      prop: 'revisions',
      rvprop: 'content|ids',
      titles: chunk.join('|'),
      format: 'json',
    });
    const byTitle = new Map();
    for (const p of Object.values(data.query?.pages || {})) {
      if (p.missing || !p.revisions?.[0]) continue;
      byTitle.set(p.title, {
        title: p.title,
        pageid: p.pageid,
        revid: p.revisions[0].revid,
        wikitext: p.revisions[0]['*'] || '',
      });
    }
    for (const t of chunk) {
      if (byTitle.has(t)) pages.push(byTitle.get(t));
    }
  }
  return pages;
}

async function cacheWikiJson(outFile, label, fn) {
  if (!REFRESH && fs.existsSync(outFile)) {
    const d = JSON.parse(fs.readFileSync(outFile, 'utf8'));
    console.log(`  [Skip Cached] ${label} (${d.pages?.length ?? '?'} pages)`);
    return d;
  }
  const data = await fn();
  fs.writeFileSync(outFile, JSON.stringify(data, null, 2), 'utf8');
  console.log(`  [Saved] ${label} -> ${data.pages?.length ?? 0} pages`);
  return data;
}

async function downloadArchiveDjvuTxt(identifier, outFile, label) {
  if (!REFRESH && fs.existsSync(outFile) && fs.statSync(outFile).size > 1000) {
    console.log(`  [Skip Cached Archive] ${label} (${(fs.statSync(outFile).size / 1024).toFixed(0)} KB)`);
    return outFile;
  }
  const meta = await fetchJson(`https://archive.org/metadata/${identifier}`, 20000);
  const txtCandidates = (meta.files || [])
    .filter((f) => /_djvu\.txt$|\.txt$/i.test(f.name) && !/_meta\.txt$/i.test(f.name))
    .sort((a, b) => Number(b.size || 0) - Number(a.size || 0));
  if (txtCandidates.length === 0) {
    console.log(`  [Warn Archive] No txt file found for ${identifier}`);
    return null;
  }
  const best = txtCandidates[0];
  const dlUrl = `https://archive.org/download/${identifier}/${encodeURIComponent(best.name)}`;
  const txt = await fetchText(dlUrl, 90000);
  fs.writeFileSync(outFile, txt, 'utf8');
  console.log(`  [Saved Archive] ${label} (${best.name}, ${(Buffer.byteLength(txt) / 1024).toFixed(0)} KB)`);
  return outFile;
}

const DEVA_DIGITS = { '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9' };
function devaToInt(s) {
  return parseInt(String(s).replace(/[०-९]/g, (c) => DEVA_DIGITS[c]), 10);
}

async function main() {
  ensureDirs();
  console.log('=== Caching Sanskrit Wikisource Texts ===');

  // 1. Rigveda SA (10 Mandalas, 1,028 Suktas)
  const allRvTitles = await listAllPrefix('sa.wikisource.org', 'ऋग्वेदः सूक्तं');
  const rvByMandala = new Map();
  for (const t of allRvTitles) {
    const m = t.match(/^ऋग्वेदः सूक्तं ([०-९]+)\.([०-९]+)$/);
    if (!m) continue;
    const mandala = devaToInt(m[1]);
    const sukta = devaToInt(m[2]);
    if (!rvByMandala.has(mandala)) rvByMandala.set(mandala, []);
    rvByMandala.get(mandala).push({ mandala, sukta, title: t });
  }
  for (let m = 1; m <= 10; m++) {
    const items = (rvByMandala.get(m) || []).sort((a, b) => a.sukta - b.sukta);
    const outFile = path.join(SA_DIR, 'rigveda', `m${String(m).padStart(2, '0')}.json`);
    await cacheWikiJson(outFile, `Rigveda SA Mandala ${m}`, async () => {
      const pages = await fetchWikiPagesBatched('sa.wikisource.org', items.map((x) => x.title), 25);
      return { mandala: m, count: pages.length, pages };
    });
  }

  // 2. Shukla Yajurveda SA (Adhyayas 01..40)
  const shuklaTitles = (await listAllPrefix('sa.wikisource.org', 'शुक्लयजुर्वेदः/अध्यायः '))
    .filter((t) => /^शुक्लयजुर्वेदः\/अध्यायः [०-९]+$/.test(t))
    .sort((a, b) => devaToInt(a.split(' ').pop()) - devaToInt(b.split(' ').pop()));
  await cacheWikiJson(path.join(SA_DIR, 'yajurveda_shukla.json'), 'Shukla Yajurveda SA', async () => ({
    pages: await fetchWikiPagesBatched('sa.wikisource.org', shuklaTitles, 15),
  }));

  // 3. Krishna Yajurveda Taittiriya SA (7 Kandas, 44 Prapathakas)
  const taittTitles = (await listAllPrefix('sa.wikisource.org', 'तैत्तिरीयसंहिता(विस्वरः)/काण्डम् '))
    .filter((t) => /^तैत्तिरीयसंहिता\(विस्वरः\)\/काण्डम् [०-९]+\/प्रपाठकः [०-९]+$/.test(t))
    .sort((a, b) => {
      const ma = a.match(/काण्डम् ([०-९]+)\/प्रपाठकः ([०-९]+)/);
      const mb = b.match(/काण्डम् ([०-९]+)\/प्रपाठकः ([०-९]+)/);
      return (devaToInt(ma[1]) * 100 + devaToInt(ma[2])) - (devaToInt(mb[1]) * 100 + devaToInt(mb[2]));
    });
  await cacheWikiJson(path.join(SA_DIR, 'yajurveda_taittiriya.json'), 'Krishna Yajurveda Taittiriya SA', async () => ({
    pages: await fetchWikiPagesBatched('sa.wikisource.org', taittTitles, 10),
  }));

  // 4. Samaveda Kauthuma SA (single full accented text)
  await cacheWikiJson(path.join(SA_DIR, 'samaveda_kauthuma.json'), 'Samaveda Kauthuma SA', async () => ({
    pages: await fetchWikiPagesBatched('sa.wikisource.org', ['सामवेदः/कौथुमीया/संहिता/सस्वरा पूर्णा'], 1),
  }));

  // 5. Atharvaveda Shaunaka SA (single full accented text)
  await cacheWikiJson(path.join(SA_DIR, 'atharvaveda_shaunaka.json'), 'Atharvaveda Shaunaka SA', async () => ({
    pages: await fetchWikiPagesBatched('sa.wikisource.org', ['शौनकसंहिता (सस्वरा)'], 1),
  }));

  console.log('\n=== Caching English Public Domain Texts ===');
  // 6. Rigveda EN (Griffith via en.wikisource)
  const allEnRvTitles = await listAllPrefix('en.wikisource.org', 'The Hymns of the Rigveda/Book ');
  const enRvByBook = new Map();
  for (const t of allEnRvTitles) {
    const m = t.match(/^The Hymns of the Rigveda\/Book (\d+)\/Hymn (\d+)$/);
    if (!m) continue;
    const book = parseInt(m[1], 10);
    const hymn = parseInt(m[2], 10);
    if (!enRvByBook.has(book)) enRvByBook.set(book, []);
    enRvByBook.get(book).push({ book, hymn, title: t });
  }
  for (let b = 1; b <= 10; b++) {
    const items = (enRvByBook.get(b) || []).sort((a, c) => a.hymn - c.hymn);
    const outFile = path.join(EN_DIR, 'rigveda', `m${String(b).padStart(2, '0')}.json`);
    await cacheWikiJson(outFile, `Rigveda EN Book ${b}`, async () => ({
      mandala: b,
      pages: await fetchWikiPagesBatched('en.wikisource.org', items.map((x) => x.title), 30),
    }));
  }

  // Expand <pages index="...djvu" .../> into proofread Page: namespace pages for Rigveda EN
  await cacheWikiJson(path.join(EN_DIR, 'rigveda_proofread_pages.json'), 'Rigveda EN Proofread Page: Namespace', async () => {
    const pageTitleSet = new Set();
    for (let b = 1; b <= 10; b++) {
      const f = JSON.parse(fs.readFileSync(path.join(EN_DIR, 'rigveda', `m${String(b).padStart(2, '0')}.json`), 'utf8'));
      for (const p of f.pages || []) {
        for (const m of p.wikitext.matchAll(/<pages\s+[^>]*?index="([^"]+)"[^>]*>/gi)) {
          const idx = m[1];
          const tag = m[0];
          const fromTo = tag.match(/from=(\d+)\s+to=(\d+)/i);
          const inc = tag.match(/include="([^"]+)"/i);
          if (fromTo) {
            for (let k = parseInt(fromTo[1], 10); k <= parseInt(fromTo[2], 10); k++) pageTitleSet.add(`Page:${idx}/${k}`);
          } else if (inc) {
            for (const part of inc[1].split(',')) {
              const rng = part.trim().match(/^(\d+)-(\d+)$/);
              if (rng) {
                for (let k = parseInt(rng[1], 10); k <= parseInt(rng[2], 10); k++) pageTitleSet.add(`Page:${idx}/${k}`);
              } else if (/^\d+$/.test(part.trim())) {
                pageTitleSet.add(`Page:${idx}/${part.trim()}`);
              }
            }
          }
        }
      }
    }
    const allTitles = [...pageTitleSet].sort();
    return { pages: await fetchWikiPagesBatched('en.wikisource.org', allTitles, 40) };
  });

  // Fallback complete Griffith Rigveda Archive OCR (Vol 1 & Vol 2)
  await downloadArchiveDjvuTxt('in.gov.ignca.16311', path.join(EN_DIR, 'griffith_rigveda_v1.txt'), 'Rigveda EN Vol 1 Backup (Griffith 1896)');
  await downloadArchiveDjvuTxt('in.gov.ignca.16312', path.join(EN_DIR, 'griffith_rigveda_v2.txt'), 'Rigveda EN Vol 2 Backup (Griffith 1897)');

  // 7. Shukla Yajurveda EN (Griffith 1899), Krishna Yajurveda EN (Keith 1914 Pt 1 & Pt 2), Samaveda EN (Griffith 1907), Atharvaveda EN (Griffith 1895)
  await downloadArchiveDjvuTxt('textswhiteyajur01grifgoog', path.join(EN_DIR, 'griffith_white_yajurveda.txt'), 'Shukla Yajurveda EN (Griffith 1899)');
  await downloadArchiveDjvuTxt('in.ernet.dli.2015.121099', path.join(EN_DIR, 'keith_taittiriya_1.txt'), 'Taittiriya Samhita Part 1 EN (Keith 1914)');
  await downloadArchiveDjvuTxt('in.ernet.dli.2015.121100', path.join(EN_DIR, 'keith_taittiriya_2.txt'), 'Taittiriya Samhita Part 2 EN (Keith 1914)');
  await downloadArchiveDjvuTxt('hymnsofsmaveda00grifiala', path.join(EN_DIR, 'griffith_samaveda.txt'), 'Samaveda EN (Griffith 1907)');
  await downloadArchiveDjvuTxt('hymnsatharvaved00unkngoog', path.join(EN_DIR, 'griffith_atharvaveda_v1.txt'), 'Atharvaveda EN Vol 1 (Griffith 1895)');
  await downloadArchiveDjvuTxt('in.ernet.dli.2015.214601', path.join(EN_DIR, 'griffith_atharvaveda_v2.txt'), 'Atharvaveda EN Vol 2 (Griffith 1917)');

  // 8. Atharvaveda EN (Whitney 1905 via en.wikisource Books I..XIX)
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX'];
  const allEnAvTitles = await listAllPrefix('en.wikisource.org', 'Atharva-Veda Samhita/Book ');
  const romanMap = new Map(ROMAN.map((r, idx) => [r, idx + 1]));
  const avByBook = new Map();
  for (const t of allEnAvTitles) {
    const m = t.match(/^Atharva-Veda Samhita\/Book ([IVX]+)\/Hymn (\d+)$/);
    if (!m || !romanMap.has(m[1])) continue;
    const b = romanMap.get(m[1]);
    const h = parseInt(m[2], 10);
    if (!avByBook.has(b)) avByBook.set(b, []);
    avByBook.get(b).push({ book: b, hymn: h, title: t });
  }
  for (let b = 1; b <= 20; b++) {
    const items = (avByBook.get(b) || []).sort((a, c) => a.hymn - c.hymn);
    if (items.length === 0) continue;
    const outFile = path.join(EN_DIR, 'atharvaveda_whitney', `b${String(b).padStart(2, '0')}.json`);
    await cacheWikiJson(outFile, `Atharvaveda EN Whitney Book ${b}`, async () => ({
      book: b,
      pages: await fetchWikiPagesBatched('en.wikisource.org', items.map((x) => x.title), 25),
    }));
  }

  console.log('\n=== Caching Verified Pre-1929 Hindi Bhashyas ===');
  // 9. Dayananda Typed Unicode Wikisource (Rigveda M1 + Yajurveda)
  const dayRigTitles = (await listAllPrefix('sa.wikisource.org', 'ऋग्वेदभाष्यम् '))
    .filter((t) => /सूक्तानि$/.test(t));
  await cacheWikiJson(path.join(HI_DIR, 'dayananda_rigveda_wiki.json'), 'Rigveda Dayananda Hindi SA-Wiki', async () => ({
    pages: await fetchWikiPagesBatched('sa.wikisource.org', dayRigTitles, 10),
  }));

  const dayYajuTitles = (await listAllPrefix('sa.wikisource.org', 'यजुर्वेदभाष्यम् (दयानन्दसरस्वतीविरचितम्)/'))
    .filter((t) => /\/मन्त्रः [०-९]+$/.test(t));
  await cacheWikiJson(path.join(HI_DIR, 'dayananda_yajurveda_wiki.json'), 'Yajurveda Dayananda Hindi SA-Wiki', async () => ({
    pages: await fetchWikiPagesBatched('sa.wikisource.org', dayYajuTitles, 20),
  }));

  // 10. Pre-1929 Archive Hindi (Dayananda Rigveda M1-7 + Yajurveda all 40 + Kshemakaran Atharvaveda)
  await downloadArchiveDjvuTxt('maharshikrit-yaju-bhashya-complete', path.join(HI_DIR, 'dayananda_yajurveda_archive.txt'), 'Yajurveda Dayananda Hindi Archive');
  await downloadArchiveDjvuTxt('rishikrit-rigved-bhashya-comp', path.join(HI_DIR, 'dayananda_rigveda_archive.txt'), 'Rigveda Dayananda Hindi Archive');
  await downloadArchiveDjvuTxt('in.ernet.dli.2015.345693', path.join(HI_DIR, 'kshemakaran_av_k07.txt'), 'Atharvaveda Kshemakaran Vol 7 HI (1916)');
  await downloadArchiveDjvuTxt('in.ernet.dli.2015.344203', path.join(HI_DIR, 'kshemakaran_av_k09.txt'), 'Atharvaveda Kshemakaran Kanda 9 HI (1917)');
  await downloadArchiveDjvuTxt('in.ernet.dli.2015.344201', path.join(HI_DIR, 'kshemakaran_av_k10.txt'), 'Atharvaveda Kshemakaran Kanda 10 HI (1917)');
  await downloadArchiveDjvuTxt('in.ernet.dli.2015.344199', path.join(HI_DIR, 'kshemakaran_av_k11.txt'), 'Atharvaveda Kshemakaran Kanda 11 HI (1917)');
  await downloadArchiveDjvuTxt('in.ernet.dli.2015.344200', path.join(HI_DIR, 'kshemakaran_av_k19.txt'), 'Atharvaveda Kshemakaran Kanda 19 HI (1919)');

  console.log('\n[Cache Vedas Complete]');
}

main().catch((err) => {
  console.error('[Cache Vedas ERROR]', err);
  process.exit(1);
});
