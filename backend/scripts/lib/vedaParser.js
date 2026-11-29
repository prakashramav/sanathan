/**
 * vedaParser.js
 *
 * Parsers and multilingual alignment utilities for All Four Vedas:
 *   1. Rigveda Samhita (SA sa.wikisource + Griffith EN en.wikisource + Dayananda HI typed & Archive)
 *   2. Yajurveda Samhita:
 *        - Shukla Vajasaneyi (SA sa.wikisource + Griffith 1899 EN + Dayananda HI typed & Archive)
 *        - Krishna Taittiriya (SA sa.wikisource + Keith 1914 EN Pt.1 & Pt.2)
 *   3. Samaveda Samhita Kauthuma (SA sa.wikisource + Griffith 1907 EN)
 *   4. Atharvaveda Samhita Shaunaka (SA sa.wikisource + Griffith 1895/1917 EN + Kshemakaran 1916-1919 HI)
 *
 * Reuses shared normalization, transliteration, and span-alignment primitives.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { validateDevanagariPurity, indicDigitsToAscii } = require('../../src/utils/sanskritValidator');
const { romanToInt, buildSpanSlices } = require('./mahabharataParser');
const { stripWikiMarkup, stripVedicAccents, buildTransliterations } = require('./upanishadParser');
const { RIGVEDA_MANDALAS, YAJURVEDA_SECTIONS, ATHARVAVEDA_KANDAS } = require('./vedaCatalog');

const VEDA_CACHE_DIR = path.resolve(__dirname, '../../storage/pilots/cache/vedas');

// ── Shared Extraction & Alignment Helpers ────────────────────────────────────

function stripRefsAndPoemWrapper(wikitext) {
  let src = String(wikitext || '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/\{\{सायणभाष्यम्[\s\S]*$/m, '');
  const poemMatch = src.match(/<poem[^>]*>([\s\S]*?)<\/poem>/i);
  if (poemMatch) src = poemMatch[1];
  return stripWikiMarkup(src)
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/^\*+\s*http\S+.*$/gm, '')
    .trim();
}

function normalizeCleanSa(raw) {
  let s = stripVedicAccents(raw)
    .replace(/^[*\s:;.,-]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
  // Keep valid Devanagari punctuation & digits
  s = s.replace(/\[\s*[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
  return s;
}

function finalizeMantraDoc({ rawSourceText, displayReference, canonicalVerseId, chapterNumber, passageNumber, extra = {} }) {
  const cleanSa = normalizeCleanSa(rawSourceText);
  if (!cleanSa || !validateDevanagariPurity(cleanSa).valid) return null;
  const { transliteration, teluguScript } = buildTransliterations(cleanSa);
  if (!transliteration || !teluguScript) return null;
  return {
    chapterNumber,
    passageNumber,
    displayReference,
    canonicalVerseId,
    sanskritText: cleanSa,
    rawSourceText: String(rawSourceText || cleanSa).replace(/\s+/g, ' ').trim(),
    transliteration,
    teluguScript,
    ...extra,
  };
}

function isCleanHindiParagraph(text) {
  if (!text || text.length < 25) return false;
  if (!/[\u0900-\u097F]/.test(text)) return false;
  // Reject non-Hindi Indic scripts or heavy OCR garbage
  if (/[\u0980-\u0DFF]/.test(text)) return false;
  const hasHindiGrammar = /(?:^|\s)(?:है|हैं|था|थे|थी|और|तथा|अर्थात्|करता|करते|होता|होते|किया|किये|को|का|के|की|में|से|पर|ने|हे|इस|इन|जो|सो|वे|वह|हम|तुम|आप|लोगों|मनुष्य|परमेश्वर|जगदीश्वर)(?=$|[\s।॥,;:!?])/u.test(text);
  if (!hasHindiGrammar) return false;
  const devaChars = (text.match(/[\u0900-\u097F]/g) || []).length;
  const asciiBad = (text.match(/[@#$%^*_~`<>\\|=]/g) || []).length;
  return devaChars >= 15 && asciiBad <= Math.max(3, text.length * 0.03);
}

function cleanEnglishText(s) {
  return String(s || '')
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\{\{[^}]*\}\}/g, ' ')
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, '$1')
    .replace(/Digitized\s+by\s+Google/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitEnglishNumberedVerses(blockText) {
  const lines = String(blockText || '')
    .replace(/\r\n?/g, '\n')
    .split('\n');
  const units = [];
  let cur = '';
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      if (cur.trim()) {
        units.push(cur.trim());
        cur = '';
      }
      continue;
    }
    // Skip page headers / Google OCR watermarks / standalone footnote numbers
    if (/^(?:\d+\s+(?:THE\s+|BOOK\s+|HYMN\s+|PART\s+)|(?:THE\s+)?(?:RIGVEDA|SAMAVEDA|ATHARVA|WHITE\s+YAJURVEDA|BLACK\s+YAJUS)[\s.\dIVX]*$|Digitized\s+by)/i.test(line)) {
      continue;
    }
    if (/^\d{1,3}\.\s+[A-Z"'\[(]/.test(line) && cur.trim()) {
      units.push(cur.trim());
      cur = line;
    } else if (/^\d{1,3}\s+[A-Z][a-z]/.test(line) && !/^(?:O|Ye|We|He|They|May|Let|Thou|To|In|For|The|With|From|Here|When|Now|This|That|All|As|Come|So|Go|Be)\b/.test(line.replace(/^\d+\s+/, ''))) {
      // Likely Griffith/Keith footnote line (starts with "1 See note..." or commentary citation)
      continue;
    } else {
      cur = cur ? `${cur} ${line}` : line;
    }
  }
  if (cur.trim()) units.push(cur.trim());
  return units.map((u) => cleanEnglishText(u)).filter((u) => u.length >= 16);
}

function splitDevaEndMarkers(text) {
  const body = String(text || '').trim();
  const units = [];
  const re = /([\s\S]*?(?:॥|।।)\s*[०-९\d]+(?:\s*(?:॥|।।))?)/g;
  let m;
  let lastIdx = 0;
  while ((m = re.exec(body)) !== null) {
    lastIdx = re.lastIndex;
    const chunk = m[1].trim();
    if (chunk.length >= 8) units.push(chunk);
  }
  const rem = body.slice(lastIdx).trim();
  if (units.length === 0 && rem.length >= 12) units.push(rem);
  return units;
}

// ── 1. Rigveda Samhita Parser ────────────────────────────────────────────────

function extractHeaderField(wikitext, field) {
  const m = String(wikitext || '').match(new RegExp(`\\|\\s*${field}\\s*=\\s*([^\\n|]+)`));
  return m ? stripWikiMarkup(m[1]).trim() : '';
}

function resolveRigvedaEnSuktaVerses(enPage, proofreadMap) {
  if (!enPage || !enPage.wikitext) return [];
  let raw = enPage.wikitext;

  if (/<pages\s+/i.test(raw)) {
    const resolvedChunks = [];
    for (const m of raw.matchAll(/<pages\s+[^>]*?index="([^"]+)"[^>]*>/gi)) {
      const idx = m[1];
      const tag = m[0];
      const sectionName = (tag.match(/fromsection="([^"]+)"|tosection="([^"]+)"/i) || [])[1] || (tag.match(/tosection="([^"]+)"/i) || [])[1];
      const inc = tag.match(/include="([^"]+)"/i);
      const fromTo = tag.match(/from=(\d+)\s+to=(\d+)/i);
      const nums = [];
      if (fromTo) {
        for (let k = parseInt(fromTo[1], 10); k <= parseInt(fromTo[2], 10); k++) nums.push(k);
      } else if (inc) {
        for (const p of inc[1].split(',')) {
          const r = p.trim().match(/^(\d+)-(\d+)$/);
          if (r) for (let k = parseInt(r[1], 10); k <= parseInt(r[2], 10); k++) nums.push(k);
          else if (/^\d+$/.test(p.trim())) nums.push(parseInt(p.trim(), 10));
        }
      }
      for (const n of nums) {
        const pg = proofreadMap.get(`Page:${idx}/${n}`);
        if (!pg) continue;
        let pText = pg.wikitext;
        if (sectionName) {
          const secRe = new RegExp(`<section\\s+begin="${sectionName}"\\s*/>([\\s\\S]*?)(?:<section\\s+end="${sectionName}"|$)`, 'i');
          const sm = pText.match(secRe);
          if (sm) pText = sm[1];
        }
        pText = pText.replace(/<noinclude>[\s\S]*?<\/noinclude>/gi, '');
        resolvedChunks.push(pText);
      }
    }
    raw = resolvedChunks.join('\n');
  } else {
    const pre = raw.match(/<div\s+class="verse"[^>]*>\s*<pre>([\s\S]*?)<\/pre>/i);
    if (pre) raw = pre[1];
    else {
      raw = raw.replace(/\{\{header[\s\S]*?\}\}/i, '').replace(/\{\{smallrefs\}\}/gi, '');
    }
  }

  return splitEnglishNumberedVerses(raw);
}

function loadDayanandaRigvedaHindiMap(cacheDir = VEDA_CACHE_DIR) {
  // Returns Map `"m.s"` -> string[] (per-sukta clean Hindi units) & Archive fallback per Mandala
  const bySukta = new Map();
  const wikiPath = path.join(cacheDir, 'hi', 'dayananda_rigveda_wiki.json');
  if (fs.existsSync(wikiPath)) {
    const data = JSON.parse(fs.readFileSync(wikiPath, 'utf8'));
    for (const p of data.pages || []) {
      const cleaned = stripWikiMarkup(p.wikitext || '');
      // Split Sukta headers: e.g. `अथ प्रथमं सूक्तम्` / ordinal markers or `॥` groups
      const lines = cleaned.split(/\r?\n/);
      // Track current mantra vs sukta using Dayananda's explicit `(अथ )?(प्रथमं|द्वितीयं|...) सूक्तम्` or `सूक्तं ... समाप्तम्` colophons!
      const hiBlocks = [];
      for (const line of lines) {
        const s = line.trim();
        if (!s) continue;
        if (/^(?:पदार्थः|भावार्थः)[—:-]/.test(s) && isCleanHindiParagraph(s)) {
          hiBlocks.push(s);
        } else if (isCleanHindiParagraph(s) && s.length >= 45 && !/^===|^==/.test(s)) {
          hiBlocks.push(s);
        }
      }
      const rangeMatch = p.title.match(/(\d+)-(\d+)\s*सूक्तानि/);
      if (rangeMatch && hiBlocks.length > 0) {
        const startS = parseInt(rangeMatch[1], 10);
        const endS = parseInt(rangeMatch[2], 10);
        const bucketCount = endS - startS + 1;
        for (let idx = 0; idx < hiBlocks.length; idx++) {
          const sNum = startS + Math.min(bucketCount - 1, Math.floor((idx * bucketCount) / hiBlocks.length));
          const key = `1.${sNum}`;
          if (!bySukta.has(key)) bySukta.set(key, []);
          bySukta.get(key).push(hiBlocks[idx]);
        }
      }
    }
  }

  // Also parse pre-1929 Dayananda Rigveda Archive OCR for Mandalas 2..7
  const byMandalaFallback = new Map();
  const archPath = path.join(cacheDir, 'hi', 'dayananda_rigveda_archive.txt');
  if (fs.existsSync(archPath)) {
    const raw = fs.readFileSync(archPath, 'utf8');
    const mandalaCues = [
      { m: 2, re: /अथ\s+द्वितीयं?\s*मण्डलम्/ },
      { m: 3, re: /अथ\s+तृतीयमण्डलम्/ },
      { m: 4, re: /अथ\s+चतुर्थमण्डलारम्भ/ },
      { m: 5, re: /इति\s+चतुर्थं\s*मण्डलम्/ },
      { m: 6, re: /अथ\s+षष्ठं?\s*मण्डलम्|इति\s+पञ्चमं\s*मण्डलम्/ },
      { m: 7, re: /अथ\s+सप्तमं?\s*मण्डलम्|इति\s+षष्ठं\s*मण्डलम्/ },
    ];
    const bounds = [];
    for (const c of mandalaCues) {
      const m = raw.match(c.re);
      if (m) bounds.push({ m: c.m, idx: m.index });
    }
    bounds.sort((a, b) => a.idx - b.idx);
    for (let i = 0; i < bounds.length; i++) {
      const slice = raw.slice(bounds[i].idx, i + 1 < bounds.length ? bounds[i + 1].idx : raw.length);
      const paras = slice
        .split(/\n{2,}/)
        .map((x) => x.replace(/\s+/g, ' ').trim())
        .filter((x) => /(?:पदार्थ|भावार्थ|भाषार्थ)[ः:;-]/.test(x) && isCleanHindiParagraph(x) && !/^ओ[रे]?म्[‌\s]*विश्वानि/.test(x));
      if (paras.length > 0) byMandalaFallback.set(bounds[i].m, paras);
    }
  }

  return { bySukta, byMandalaFallback };
}

function parseRigvedaMandala(mandalaNum, cacheDir = VEDA_CACHE_DIR, cachedResources = null) {
  const mm = String(mandalaNum).padStart(2, '0');
  const saData = JSON.parse(fs.readFileSync(path.join(cacheDir, 'sa', 'rigveda', `m${mm}.json`), 'utf8'));
  const enData = JSON.parse(fs.readFileSync(path.join(cacheDir, 'en', 'rigveda', `m${mm}.json`), 'utf8'));

  if (!cachedResources) {
    cachedResources = {
      proofreadMap: new Map(
        (JSON.parse(fs.readFileSync(path.join(cacheDir, 'en', 'rigveda_proofread_pages.json'), 'utf8')).pages || []).map((p) => [p.title, p])
      ),
      hiData: loadDayanandaRigvedaHindiMap(cacheDir),
    };
  }

  // Build global chapter offset using RIGVEDA_MANDALAS
  let globalOffset = 0;
  for (let k = 1; k < mandalaNum; k++) {
    globalOffset += RIGVEDA_MANDALAS[k - 1].suktas;
  }

  const enBySukta = new Map();
  for (const ep of enData.pages || []) {
    const m = ep.title.match(/Hymn\s+(\d+)$/i);
    if (m) enBySukta.set(parseInt(m[1], 10), ep);
  }

  const chapters = [];
  const allPassages = [];
  const allEnSlices = [];
  const allHiSlices = [];

  for (const sp of saData.pages || []) {
    const sm = sp.title.match(/^ऋग्वेदः सूक्तं ([०-९]+)\.([०-९]+)$/);
    if (!sm) continue;
    const sNum = parseInt(indicDigitsToAscii(sm[2]), 10);
    const globalChNum = globalOffset + sNum;
    const sss = String(sNum).padStart(3, '0');
    const canonicalChapterCode = `RV.${mm}.${sss}`;

    const rishi = extractHeaderField(sp.wikitext, 'author') || RIGVEDA_MANDALAS[mandalaNum - 1].title;
    const notes = extractHeaderField(sp.wikitext, 'notes');
    const body = stripRefsAndPoemWrapper(sp.wikitext);
    const rawUnits = splitDevaEndMarkers(body);

    const chPassages = [];
    let pSeq = 0;
    for (const u of rawUnits) {
      pSeq += 1;
      const vvv = String(pSeq).padStart(3, '0');
      const doc = finalizeMantraDoc({
        rawSourceText: u,
        displayReference: `RV ${mandalaNum}.${sNum}.${pSeq}`,
        canonicalVerseId: `RV.${mm}.${sss}.${vvv}`,
        chapterNumber: globalChNum,
        passageNumber: pSeq,
        extra: { sectionNumber: mandalaNum, localChapterNumber: sNum, rishi, meter: notes },
      });
      if (doc) {
        chPassages.push(doc);
        allPassages.push(doc);
      }
    }

    if (chPassages.length === 0) continue;

    chapters.push({
      chapterNumber: globalChNum,
      sectionNumber: mandalaNum,
      localChapterNumber: sNum,
      title: `Mandala ${mandalaNum} — Sukta ${sNum}`,
      transliteratedTitle: `Maṇḍala ${mandalaNum} — Sūkta ${sNum}`,
      sanskritTitle: `मण्डलम् ${mandalaNum} — सूक्तम् ${sNum}`,
      summary: `Rigveda ${mandalaNum}.${sNum}${rishi ? ` • Rishi: ${rishi}` : ''}${notes ? ` • ${notes}` : ''} (${chPassages.length} mantras)`,
      canonicalChapterCode,
      mantras: chPassages,
    });

    const enVerses = resolveRigvedaEnSuktaVerses(enBySukta.get(sNum), cachedResources.proofreadMap);
    if (enVerses.length > 0) {
      allEnSlices.push(...buildSpanSlices(chPassages, enVerses, { maxPerSpan: 5, separator: ' ' }));
    }

    const hiSuktaUnits = cachedResources.hiData.bySukta.get(`${mandalaNum}.${sNum}`) || [];
    if (hiSuktaUnits.length > 0) {
      allHiSlices.push(...buildSpanSlices(chPassages, hiSuktaUnits, { maxPerSpan: 6, separator: ' ' }));
    }
  }

  // Fallback pre-1929 Archive Hindi for Mandalas 2..7 where wiki doesn't cover
  if (allHiSlices.length === 0 && cachedResources.hiData.byMandalaFallback.has(mandalaNum) && allPassages.length > 0) {
    const fbUnits = cachedResources.hiData.byMandalaFallback.get(mandalaNum);
    allHiSlices.push(...buildSpanSlices(allPassages, fbUnits, { maxPerSpan: 12, separator: ' ' }));
  }

  return { chapters, passageDocs: allPassages, enSlices: allEnSlices, hiSlices: allHiSlices };
}

// ── 2. Yajurveda Samhita Parser (Shukla Vajasaneyi + Krishna Taittiriya) ──────

const ORDINAL_NUM_LIST = [
  ['FIRST', 1], ['SECOND', 2], ['THIRD', 3], ['FOURTH', 4], ['FIFTH', 5],
  ['SIXTH', 6], ['SEVENTH', 7], ['EIGHTH', 8], ['NINTH', 9], ['TENTH', 10], ['TEHT', 10],
  ['ELEVENTH', 11], ['TWELFTH', 12], ['THIRTEENTH', 13], ['FOURTEENTH', 14], ['FIFTEENTH', 15],
  ['SIXTEENTH', 16], ['SEVENTEENTH', 17], ['EIGHTEENTH', 18], ['NINETEEN', 19],
  ['TWENTIETH', 20], ['TWENTY[\\s-]+FIRST', 21], ['TWENTY[\\s-]+SECOND', 22], ['TWENTY[\\s-]+THIRD', 23],
  ['TWENTY[\\s-]+FOURTH', 24], ['TWENTY[\\s-]+FIFTH', 25], ['TWENTY[\\s-]+SIXTH', 26],
  ['TWENTY[\\s-]+SEVENTH', 27], ['TWENTY[\\s-]+EIGHTH', 28], ['TWENTY[\\s-]+NINTH', 29],
  ['THIRTIETH', 30], ['THIRTY[\\s-]+FIRST', 31], ['THIRTY[\\s-]*SECOND', 32],
  ['THIRTY[\\s-]+THIRD', 33], ['THIRTY[\\s-]+FOURTH', 34], ['THIRTY[\\s-]+FIFTH', 35],
  ['THIRTY[\\s-]+SIXTH', 36], ['THIRTY[\\s-]+SEVENTH', 37], ['TH[lI]RTY[\\s-]+EIG[htTH]{2,4}', 38],
  ['THIRTY[\\s-]+NINT[HF][I]?', 39], ['FORTIETH', 40],
];

function parseGriffithWhiteYajurveda(cacheDir = VEDA_CACHE_DIR) {
  const txt = fs.readFileSync(path.join(cacheDir, 'en', 'griffith_white_yajurveda.txt'), 'utf8');
  const startBody = txt.indexOf('BOOK THE FIRST');
  const idxMarker = txt.indexOf('INDEX OF HYMNS', startBody > 0 ? startBody : 0);
  const body = txt.slice(startBody > 0 ? startBody : 0, idxMarker > 0 ? idxMarker : txt.length);

  const re = /^\s*(?:B[O0][O0][K^]|[mn][O0][K^])\s+TH[EKI]\s+([A-Z0-9\s-]{3,28})[.,]?\s*$/gim;
  const markers = [];
  let m;
  while ((m = re.exec(body)) !== null) {
    const label = m[1].toUpperCase().replace(/\s+/g, ' ').trim();
    let num = null;
    for (const [pat, n] of ORDINAL_NUM_LIST) {
      if (new RegExp(`^${pat}$`, 'i').test(label)) {
        num = n;
        break;
      }
    }
    if (num && !markers.some((x) => x.num === num)) {
      markers.push({ num, idx: m.index + m[0].length, hdrIdx: m.index });
    }
  }
  markers.sort((a, b) => a.hdrIdx - b.hdrIdx);

  const byAdhyaya = new Map();
  for (let i = 0; i < markers.length; i++) {
    const end = i + 1 < markers.length ? markers[i + 1].hdrIdx : body.length;
    const secText = body.slice(markers[i].idx, end);
    const paras = secText
      .split(/\n{2,}/)
      .map((p) => cleanEnglishText(p))
      .filter((p) => p.length >= 16 && !/^\d+\s+(?:See|Cf\.|Book|Lit\.|Or\b|He\s+who)/i.test(p));
    if (paras.length > 0) byAdhyaya.set(markers[i].num, paras);
  }
  return byAdhyaya;
}

function decodeHtmlEntities(s) {
  return String(s || '')
    .replace(/&mdash;|&#8212;/gi, '—')
    .replace(/&ndash;|&#8211;/gi, '–')
    .replace(/&lsquo;|&rsquo;|&#8216;|&#8217;/gi, "'")
    .replace(/&ldquo;|&rdquo;|&#8220;|&#8221;/gi, '"')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&');
}

const YV_ADHYAYA_STEMS = [
  [1, /प्रथमोऽध्याय/], [2, /द्वितीयोऽध्याय/], [3, /तृतीयोऽध्याय/], [4, /चतुर्थोऽध्याय/], [5, /पञ्चमोऽध्याय/],
  [6, /षष्ठोऽध्याय/], [7, /सप्तमोऽध्याय/], [8, /(?:अष्टमो|ष्टमो)ऽध्याय/], [9, /नवमोऽध्याय/], [10, /(?:दशमो|दरामो|दङाम)ऽध्याय/],
  [11, /एक(?:ा)?द[शसर]ोऽध्याय/], [12, /(?:द्वादश|दवाद्श)ोऽध्याय/], [13, /त्रयोद[शश्च][ाो]?ऽध्याय/], [14, /चतुर्दशोऽध्याय/], [15, /पञ्चद[शर][ाो]?ऽध्याय/],
  [16, /षोड[शखर]ोऽध्याय/], [17, /सप्तदशोऽध्याय/], [18, /(?:अष्टादश|्टादश)ोऽध्याय/], [19, /एकोनवि[शदखरा]ोऽध्याय/], [20, /वि[ंशडद][तिमो]*ऽध्याय/],
  [21, /एकवि[शर]त?[ितमो]*ऽध्याय/], [22, /(?:द्वा|दवा|दा)वि[शर]ोऽध्याय/], [23, /त्रयोवि[शर]ोऽध्याय/], [24, /चतुर्वि[शर]ोऽध्याय/], [25, /पञ्चवि[शर]ोऽध्याय/],
  [26, /षड्वि[शर]ोऽध्याय/], [27, /सप्तवि[शर]ोऽध्याय/], [28, /(?:अष्टा|ष्टा)वि[शर]ोऽध्याय/], [29, /एकोनत्रि[ंशदख]ोऽध्याय/], [30, /त्रि[ंशद]त्?[तमो]*ऽध्याय/],
  [31, /एकत्रि[ंशद]ोऽध्याय/], [32, /द्वात्रि[ंशद]ोऽध्याय/], [33, /त्रयस्त्रि[ंशद]ोऽध्याय/], [34, /चतुस्त्रि[ंशद]ोऽध्याय/], [35, /पञ्चत्रि[ंशद]ोऽध्याय/],
  [36, /षट्त्रि[ंशद]ोऽध्याय/], [37, /सप्तत्रि[ंशद]ोऽध्याय/], [38, /अष्ट[ा]?त्रि[ंशद]ोऽध्याय/], [39, /एकोनचत्वारि[ंशद]ोऽध्याय/], [40, /चत्वारि[ंशद][तमो]*ऽध्याय/],
];

function loadDayanandaYajurvedaHindi(cacheDir = VEDA_CACHE_DIR) {
  const byAdhyaya = new Map();
  const wikiPath = path.join(cacheDir, 'hi', 'dayananda_yajurveda_wiki.json');
  if (fs.existsSync(wikiPath)) {
    const data = JSON.parse(fs.readFileSync(wikiPath, 'utf8'));
    for (const p of data.pages || []) {
      const m = p.title.match(/अध्यायः\s+([०-९]+)\/मन्त्रः\s+([०-९]+)/);
      if (!m) continue;
      const aNum = parseInt(indicDigitsToAscii(m[1]), 10);
      const vNum = parseInt(indicDigitsToAscii(m[2]), 10);
      const raw = decodeHtmlEntities(stripWikiMarkup(p.wikitext || '').replace(/<[^>]+>/g, '\n'));
      const hiParts = [];
      for (const line of raw.split(/\n+/)) {
        const s = line.replace(/\s+/g, ' ').trim();
        if (/^(?:पदार्थान्वयभाषाः|भावार्थभाषाः|पदार्थः|भावार्थः)[—:-]/.test(s) && isCleanHindiParagraph(s)) {
          hiParts.push(s);
        }
      }
      if (hiParts.length > 0) {
        if (!byAdhyaya.has(aNum)) byAdhyaya.set(aNum, new Map());
        byAdhyaya.get(aNum).set(vNum, hiParts.join(' '));
      }
    }
  }

  // Supplement missing Adhyayas from maharshikrit-yaju-bhashya-complete Archive OCR via monotonic running headers
  const archPath = path.join(cacheDir, 'hi', 'dayananda_yajurveda_archive.txt');
  const archByAdhyaya = new Map();
  if (fs.existsSync(archPath)) {
    const raw = fs.readFileSync(archPath, 'utf8');
    let cursor = 0;
    const anchors = [];
    for (const [num, re] of YV_ADHYAYA_STEMS) {
      const sub = raw.slice(cursor);
      const m = sub.match(re);
      if (m) {
        const idx = cursor + m.index;
        anchors.push({ num, idx });
        cursor = idx + 200;
      }
    }
    for (let i = 0; i < anchors.length; i++) {
      const aNum = anchors[i].num;
      if (byAdhyaya.has(aNum) && byAdhyaya.get(aNum).size >= 10) continue;
      const start = anchors[i].idx;
      const end = i + 1 < anchors.length ? anchors[i + 1].idx : raw.length;
      const slice = raw.slice(start, end);
      const lines = slice
        .split(/\n{2,}/)
        .map((x) => x.replace(/\s+/g, ' ').trim())
        .filter((x) => /(?:पदा[र्थथ]|भावार्थ|भाषार्थ|पदाथ|भावाथ)[ः:;-]/.test(x) && isCleanHindiParagraph(x));
      if (lines.length > 0) archByAdhyaya.set(aNum, lines);
    }
  }

  return { byAdhyaya, archByAdhyaya };
}

function parseKeithTaittiriyaEnglish(cacheDir = VEDA_CACHE_DIR) {
  const files = ['keith_taittiriya_1.txt', 'keith_taittiriya_2.txt'];
  const byKP = new Map(); // "k.p" -> string[]
  for (let fi = 0; fi < files.length; fi++) {
    const fp = path.join(cacheDir, 'en', files[fi]);
    if (!fs.existsSync(fp)) continue;
    const raw = fs.readFileSync(fp, 'utf8');
    const bodyCue = fi === 0 ? raw.indexOf('i. 1. 1') : raw.indexOf('iv. 1. 1');
    const lastCue = raw.lastIndexOf(fi === 0 ? 'i. 1. 1' : 'iv. 1. 1');
    // Locate first actual verse occurrence (after TOC, which happens before p. 200 in Pt.1)
    const startSearch = fi === 0 ? Math.max(0, raw.indexOf('TAITTIRIYA')) : Math.max(0, bodyCue);
    const body = raw.slice(Math.max(0, startSearch));
    const anuvakaRe = /^\s*(i{1,3}|iv|v|vi|vii)\.\s*(\d)\.\s*(\d{1,2})\b/gim;
    const matches = [];
    let m;
    while ((m = anuvakaRe.exec(body)) !== null) {
      const k = romanToInt(m[1]);
      const p = parseInt(m[2], 10);
      if (k >= 1 && k <= 7 && p >= 1 && p <= 8) {
        matches.push({ key: `${k}.${p}`, idx: m.index });
      }
    }
    for (let i = 0; i < matches.length; i++) {
      const slice = body.slice(matches[i].idx, i + 1 < matches.length ? matches[i + 1].idx : body.length);
      const paras = slice
        .split(/\n{2,}/)
        .map((x) => cleanEnglishText(x))
        .filter((x) => x.length >= 20 && !/^Copyright|^Downloaded|^Harvard/i.test(x));
      if (!byKP.has(matches[i].key)) byKP.set(matches[i].key, []);
      byKP.get(matches[i].key).push(...paras);
    }
  }
  return byKP;
}

function parseYajurvedaSamhita(cacheDir = VEDA_CACHE_DIR) {
  const chapters = [];
  const passageDocs = [];
  const enSlices = [];
  const hiSlices = [];

  // Part A: Shukla Yajurveda (Section 1, Global Chapters 1..40)
  const shuklaJson = JSON.parse(fs.readFileSync(path.join(cacheDir, 'sa', 'yajurveda_shukla.json'), 'utf8'));
  const shuklaByNum = new Map();
  for (const p of shuklaJson.pages || []) {
    const m = p.title.match(/अध्यायः\s+([०-९]+)$/);
    if (!m) continue;
    const num = parseInt(indicDigitsToAscii(m[1]), 10);
    if (!shuklaByNum.has(num) || (p.wikitext || '').length > (shuklaByNum.get(num).wikitext || '').length) {
      shuklaByNum.set(num, p);
    }
  }
  const wyEn = parseGriffithWhiteYajurveda(cacheDir);
  const wyHi = loadDayanandaYajurvedaHindi(cacheDir);

  for (let a = 1; a <= 40; a++) {
    const page = shuklaByNum.get(a);
    if (!page) continue;
    const body = stripRefsAndPoemWrapper(page.wikitext);
    const aa = String(a).padStart(2, '0');
    const splitRe = new RegExp(`(?:^|\\n)\\s*${a}\\.(\\d+)\\s*\\n`, 'g');
    const ms = [...body.matchAll(splitRe)];
    const rawUnits = [];
    if (ms.length > 0) {
      for (let i = 0; i < ms.length; i++) {
        const s = ms[i].index + ms[i][0].length;
        const e = i + 1 < ms.length ? ms[i + 1].index : body.length;
        const unit = body.slice(s, e).trim();
        if (unit.length >= 5) rawUnits.push({ num: parseInt(ms[i][1], 10), text: unit });
      }
    } else {
      for (const u of splitDevaEndMarkers(body)) {
        rawUnits.push({ num: rawUnits.length + 1, text: u });
      }
    }

    const chMantras = [];
    let seq = 0;
    for (const u of rawUnits) {
      seq += 1;
      const doc = finalizeMantraDoc({
        rawSourceText: u.text,
        displayReference: `SYV ${a}.${u.num}`,
        canonicalVerseId: `YV.SH.${aa}.${String(seq).padStart(3, '0')}`,
        chapterNumber: a,
        passageNumber: seq,
        extra: { sectionNumber: 1, localChapterNumber: a },
      });
      if (doc) {
        chMantras.push(doc);
        passageDocs.push(doc);
      }
    }
    if (chMantras.length === 0) continue;

    chapters.push({
      chapterNumber: a,
      sectionNumber: 1,
      localChapterNumber: a,
      title: `Shukla Yajurveda — Adhyaya ${a}`,
      transliteratedTitle: `Śukla Yajurveda — Adhyāya ${a}`,
      sanskritTitle: `शुक्लयजुर्वेदः — अध्यायः ${a}`,
      summary: `Vajasaneyi Madhyandina Samhita Adhyaya ${a} (${chMantras.length} kandika mantras)`,
      canonicalChapterCode: `YV.SH.${aa}`,
      mantras: chMantras,
    });

    const enUnits = wyEn.get(a) || [];
    if (enUnits.length > 0) {
      enSlices.push(...buildSpanSlices(chMantras, enUnits, { maxPerSpan: 5, separator: ' ' }));
    }

    const wikiHiMap = wyHi.byAdhyaya.get(a);
    if (wikiHiMap && wikiHiMap.size > 0) {
      for (const mDoc of chMantras) {
        const hText = wikiHiMap.get(mDoc.passageNumber);
        if (hText) {
          hiSlices.push({
            leadPassage: mDoc,
            canonicalSpanIds: [mDoc.canonicalVerseId],
            text: hText,
          });
        }
      }
    } else if (wyHi.archByAdhyaya.has(a)) {
      hiSlices.push(...buildSpanSlices(chMantras, wyHi.archByAdhyaya.get(a), { maxPerSpan: 8, separator: ' ' }));
    }
  }

  // Part B: Krishna Yajurveda Taittiriya Samhita (Sections 2..8, Global Chapters 41..84)
  const taittJson = JSON.parse(fs.readFileSync(path.join(cacheDir, 'sa', 'yajurveda_taittiriya.json'), 'utf8'));
  const keithEn = parseKeithTaittiriyaEnglish(cacheDir);
  let globalCh = 40;

  for (const p of taittJson.pages || []) {
    const km = p.title.match(/काण्डम्\s+([०-९]+)\/प्रपाठकः\s+([०-९]+)/);
    if (!km) continue;
    const kNum = parseInt(indicDigitsToAscii(km[1]), 10);
    const prNum = parseInt(indicDigitsToAscii(km[2]), 10);
    const secNum = kNum + 1; // Sections 2..8
    globalCh += 1;

    const body = stripRefsAndPoemWrapper(p.wikitext);
    const anuvakaRe = new RegExp(`(?:^|\\n)\\s*${kNum}\\.${prNum}\\.(\\d+)\\s*अनुवाक[^\\n]*`, 'g');
    const ms = [...body.matchAll(anuvakaRe)];
    const rawUnits = [];
    for (let i = 0; i < ms.length; i++) {
      const s = ms[i].index + ms[i][0].length;
      const e = i + 1 < ms.length ? ms[i + 1].index : body.length;
      const chunk = body.slice(s, e).replace(/\bVERSE:\s*\d+\s*/gi, '\n').trim();
      const subParts = chunk.length > 520 ? chunk.split(/(?<=[।॥])\s+/).reduce((acc, sent) => {
        if (!acc.length || acc[acc.length - 1].length >= 280) acc.push(sent);
        else acc[acc.length - 1] += ' ' + sent;
        return acc;
      }, []) : [chunk];
      for (const sp of subParts) {
        if (sp.trim().length >= 8) rawUnits.push(sp.trim());
      }
    }

    const chMantras = [];
    let seq = 0;
    for (const u of rawUnits) {
      seq += 1;
      const doc = finalizeMantraDoc({
        rawSourceText: u,
        displayReference: `TS ${kNum}.${prNum}.${seq}`,
        canonicalVerseId: `YV.KY.${kNum}${String(prNum).padStart(2, '0')}.${String(seq).padStart(3, '0')}`,
        chapterNumber: globalCh,
        passageNumber: seq,
        extra: { sectionNumber: secNum, localChapterNumber: prNum },
      });
      if (doc) {
        chMantras.push(doc);
        passageDocs.push(doc);
      }
    }
    if (chMantras.length === 0) {
      globalCh -= 1;
      continue;
    }

    chapters.push({
      chapterNumber: globalCh,
      sectionNumber: secNum,
      localChapterNumber: prNum,
      title: `Taittiriya Samhita — Kanda ${kNum}, Prapathaka ${prNum}`,
      transliteratedTitle: `Taittirīya Saṁhitā ${kNum}.${prNum}`,
      sanskritTitle: `तैत्तिरीयसंहिता — काण्डम् ${kNum}, प्रपाठकः ${prNum}`,
      summary: `Krishna Yajurveda Taittiriya Kanda ${kNum} Prapathaka ${prNum} (${chMantras.length} kandikas)`,
      canonicalChapterCode: `YV.KY.${kNum}.${String(prNum).padStart(2, '0')}`,
      mantras: chMantras,
    });

    const kEn = keithEn.get(`${kNum}.${prNum}`) || [];
    if (kEn.length > 0) {
      enSlices.push(...buildSpanSlices(chMantras, kEn, { maxPerSpan: 5, separator: ' ' }));
    }
  }

  return { sections: YAJURVEDA_SECTIONS, chapters, passageDocs, enSlices, hiSlices: [] .concat(hiSlices) };
}

// ── 3. Samaveda Samhita Parser ───────────────────────────────────────────────

function parseGriffithSamavedaEnglish(cacheDir = VEDA_CACHE_DIR) {
  const txt = fs.readFileSync(path.join(cacheDir, 'en', 'griffith_samaveda.txt'), 'utf8');
  const p1Start = txt.indexOf('HYMNS OF THE SAMAVEDA.') > 0 ? txt.indexOf('HYMNS OF THE SAMAVEDA.') : txt.indexOf('BOOK  I.');
  const p2Start = txt.indexOf('PART  II.', p1Start > 0 ? p1Start + 500 : 0);
  const p1Raw = p1Start >= 0 && p2Start > p1Start ? txt.slice(p1Start, p2Start) : txt.slice(0, Math.floor(txt.length * 0.4));
  const p2Raw = p2Start > 0 ? txt.slice(p2Start) : txt.slice(Math.floor(txt.length * 0.4));

  const cleanBlock = (raw) =>
    raw
      .split(/\n{2,}/)
      .map((p) => cleanEnglishText(p))
      .filter((p) => p.length >= 16 && !/^\d+\s+Rigveda\s+[IVX]+/i.test(p) && !/^THE\s+SAMAVEDA\b/i.test(p));

  return { part1Units: cleanBlock(p1Raw), part2Units: cleanBlock(p2Raw) };
}

function parseSamavedaSamhita(cacheDir = VEDA_CACHE_DIR) {
  const rawWiki = JSON.parse(fs.readFileSync(path.join(cacheDir, 'sa', 'samaveda_kauthuma.json'), 'utf8')).pages[0].wikitext;
  const cleaned = stripRefsAndPoemWrapper(rawWiki);

  // Split cleanly at `उत्तरार्चिकः/प्रथमप्रपाठकः` boundary into Purvarchika + Aranya (`Part 1`) vs Uttararchika `9` Prapathakas (`Part 2`)
  const uttIdx = cleaned.indexOf('उत्तरार्चिकः/प्रथमप्रपाठकः');
  const purvaText = uttIdx > 0 ? cleaned.slice(0, uttIdx) : cleaned;
  const uttText = uttIdx > 0 ? cleaned.slice(uttIdx) : '';

  const splitUnitsByNumberedDoubleDanda = (src) => {
    // Clean `[धा. ...]`, `(ठी)`, `इति ... दशतिः ।।...` inline notations
    const stripped = src
      .replace(/\[(?:स्वड|धा\.?|उ\s|स्व\.)[^\]]*\]/g, '')
      .replace(/इति\s+[^।॥\n]*(?:दशतिः|खण्डः|प्रपाठकः)[^\n]*/g, '')
      .replace(/(?:^|\n)\s*(?:[१२\d]+\.[१२\d]+\.\d+\s+[^\n]+|(?:पूर्वार्चिकः|उत्तरार्चिकः)\/[^\n]+)/g, '\n');
    const out = [];
    const re = /([\s\S]*?(?:।।|॥)\s*\d+\s*(?:\([^)]+\))?\s*(?:।।|॥)?)/g;
    let m;
    while ((m = re.exec(stripped)) !== null) {
      const piece = m[1].replace(/\(\s*[\u0900-\u097F]+\s*\)/g, '').trim();
      if (piece.length >= 10) out.push(piece);
    }
    return out;
  };

  // Sub-split Purvarchika into its 4 natural Prapathaka headers + Uttararchika into its 9 Prapathakas = 13 Chapters
  const purvaCues = [
    { ch: 1, title: 'Purvarchika — Prapathaka 1 (Agneya Parva)', sa: 'पूर्वार्चिकः — प्रथमप्रपाठकः', key: '1.1.1 प्रथमप्रपाठकः' },
    { ch: 2, title: 'Purvarchika — Prapathaka 2 (Aindra Parva I)', sa: 'पूर्वार्चिकः — द्वितीयप्रपाठकः', key: '1.1.2 द्वितीयप्रपाठकः' },
    { ch: 3, title: 'Purvarchika — Prapathaka 3 (Aindra Parva II)', sa: 'पूर्वार्चिकः — तृतीयप्रपाठकः', key: '1.1.3 तृतीयप्रपाठकः' },
    { ch: 4, title: 'Purvarchika — Prapathaka 4 & Aranyaka', sa: 'पूर्वार्चिकः — चतुर्थप्रपाठकः आरण्यकं च', key: '1.1.4 चतुर्थप्रपाठकः' },
  ];
  const uttCues = [
    { ch: 5, title: 'Uttararchika — Prapathaka 1', sa: 'उत्तरार्चिकः — प्रथमप्रपाठकः', key: 'उत्तरार्चिकः/प्रथमप्रपाठकः' },
    { ch: 6, title: 'Uttararchika — Prapathaka 2', sa: 'उत्तरार्चिकः — द्वितीयप्रपाठकः', key: 'उत्तरार्चिकः/द्वितीयप्रपाठकः' },
    { ch: 7, title: 'Uttararchika — Prapathaka 3', sa: 'उत्तरार्चिकः — तृतीयप्रपाठकः', key: 'उत्तरार्चिकः/तृतीयप्रपाठकः' },
    { ch: 8, title: 'Uttararchika — Prapathaka 4', sa: 'उत्तरार्चिकः — चतुर्थप्रपाठकः', key: 'उत्तरार्चिकः/चतुर्थप्रपाठकः' },
    { ch: 9, title: 'Uttararchika — Prapathaka 5', sa: 'उत्तरार्चिकः — पञ्चमप्रपाठकः', key: 'उत्तरार्चिकः/पञ्चमप्रपाठकः' },
    { ch: 10, title: 'Uttararchika — Prapathaka 6', sa: 'उत्तरार्चिकः — षष्ठप्रपाठकः', key: 'उत्तरार्चिकः/षष्ठप्रपाठकः' },
    { ch: 11, title: 'Uttararchika — Prapathaka 7', sa: 'उत्तरार्चिकः — सप्तमप्रपाठकः', key: 'उत्तरार्चिकः/सप्तमप्रपाठकः' },
    { ch: 12, title: 'Uttararchika — Prapathaka 8', sa: 'उत्तरार्चिकः — अष्टमप्रपाठकः', key: 'उत्तरार्चिकः/अष्टमप्रपाठकः' },
    { ch: 13, title: 'Uttararchika — Prapathaka 9', sa: 'उत्तरार्चिकः — नवमप्रपाठकः', key: 'उत्तरार्चिकः/नवमप्रपाठकः' },
  ];

  const extractSubChapters = (srcText, cues, secNum, localOffset) => {
    const posList = cues.map((c) => ({ ...c, idx: srcText.indexOf(c.key) })).filter((c) => c.idx >= 0);
    const out = [];
    for (let i = 0; i < posList.length; i++) {
      const slice = srcText.slice(posList[i].idx, i + 1 < posList.length ? posList[i + 1].idx : srcText.length);
      const rawMantras = splitUnitsByNumberedDoubleDanda(slice);
      out.push({ ...posList[i], secNum, localNum: i + 1 - localOffset, rawMantras });
    }
    return out;
  };

  const rawChapters = [
    ...extractSubChapters(purvaText, purvaCues, 1, 0),
    ...extractSubChapters(uttText, uttCues, 2, 0),
  ];

  const chapters = [];
  const passageDocs = [];
  const part1Passages = [];
  const part2Passages = [];

  for (const rc of rawChapters) {
    const chMantras = [];
    let seq = 0;
    const cc = String(rc.ch).padStart(2, '0');
    for (const u of rc.rawMantras) {
      seq += 1;
      const doc = finalizeMantraDoc({
        rawSourceText: u,
        displayReference: `SV ${rc.ch}.${seq}`,
        canonicalVerseId: `SV.${cc}.${String(seq).padStart(3, '0')}`,
        chapterNumber: rc.ch,
        passageNumber: seq,
        extra: { sectionNumber: rc.secNum, localChapterNumber: rc.localNum },
      });
      if (doc) {
        chMantras.push(doc);
        passageDocs.push(doc);
        if (rc.secNum === 1) part1Passages.push(doc);
        else part2Passages.push(doc);
      }
    }
    if (chMantras.length === 0) continue;
    chapters.push({
      chapterNumber: rc.ch,
      sectionNumber: rc.secNum,
      localChapterNumber: rc.localNum,
      title: rc.title,
      transliteratedTitle: rc.title,
      sanskritTitle: rc.sa,
      summary: `Samaveda Kauthuma ${rc.title} (${chMantras.length} mantras)`,
      canonicalChapterCode: `SV.${cc}`,
      mantras: chMantras,
    });
  }

  const svEn = parseGriffithSamavedaEnglish(cacheDir);
  const enSlices = [
    ...buildSpanSlices(part1Passages, svEn.part1Units, { maxPerSpan: 5, separator: ' ' }),
    ...buildSpanSlices(part2Passages, svEn.part2Units, { maxPerSpan: 5, separator: ' ' }),
  ];

  const sections = [
    { number: 1, sectionType: 'Part', title: 'Part 1: Purvarchika & Aranyaka', sanskritTitle: 'पूर्वार्चिकः आरण्यकञ्च', desc: 'Chhandasika Archika mantras (Agneya, Aindra & Pavamana)' },
    { number: 2, sectionType: 'Part', title: 'Part 2: Uttararchika (9 Prapathakas)', sanskritTitle: 'उत्तरार्चिकः', desc: 'Liturgical Trikanda Samagana hymns across 9 Prapathakas' },
  ];

  return { sections, chapters, passageDocs, enSlices, hiSlices: [] };
}

// ── 4. Atharvaveda Samhita Parser ────────────────────────────────────────────

function parseGriffithAtharvavedaEnglish(cacheDir = VEDA_CACHE_DIR) {
  const byBook = new Map(); // kanda 1..20 -> string[]
  for (const [fn, startIdxHint, minB, maxB] of [
    ['griffith_atharvaveda_v1.txt', 32000, 1, 9],
    ['griffith_atharvaveda_v2.txt', 5000, 10, 20],
  ]) {
    const fp = path.join(cacheDir, 'en', fn);
    if (!fs.existsSync(fp)) continue;
    const raw = fs.readFileSync(fp, 'utf8');
    const body = raw.slice(Math.min(startIdxHint, Math.floor(raw.length * 0.1)));
    const re = /^\s*B[O0]{2}[K^]\s+([IVX]{1,6})[.,]?\s*$/gim;
    const markers = [];
    let m;
    while ((m = re.exec(body)) !== null) {
      const b = romanToInt(m[1].toUpperCase());
      if (b >= minB && b <= maxB && !markers.some((x) => x.b === b)) {
        markers.push({ b, idx: m.index + m[0].length, hdrIdx: m.index });
      }
    }
    markers.sort((a, c) => a.hdrIdx - c.hdrIdx);
    for (let i = 0; i < markers.length; i++) {
      const slice = body.slice(markers[i].idx, i + 1 < markers.length ? markers[i + 1].hdrIdx : body.length);
      const units = splitEnglishNumberedVerses(slice);
      if (units.length > 0) byBook.set(markers[i].b, units);
    }
  }
  return byBook;
}

function loadKshemakaranAtharvaHindi(cacheDir = VEDA_CACHE_DIR) {
  const byKanda = new Map();
  const files = [
    [7, 'kshemakaran_av_k07.txt'],
    [9, 'kshemakaran_av_k09.txt'],
    [10, 'kshemakaran_av_k10.txt'],
    [11, 'kshemakaran_av_k11.txt'],
    [19, 'kshemakaran_av_k19.txt'],
  ];
  for (const [kanda, fn] of files) {
    const fp = path.join(cacheDir, 'hi', fn);
    if (!fs.existsSync(fp)) continue;
    const raw = fs.readFileSync(fp, 'utf8');
    const body = raw.slice(Math.min(20000, Math.floor(raw.length * 0.08)));
    const units = body
      .split(/\n{2,}/)
      .map((x) => x.replace(/\s+/g, ' ').trim())
      .filter((x) => /(?:भाषार्थ|भावार्थ|पदार्थ)[ः:;-]?/.test(x) && isCleanHindiParagraph(x));
    if (units.length > 0) byKanda.set(kanda, units);
  }
  return byKanda;
}

function parseAtharvavedaSamhita(cacheDir = VEDA_CACHE_DIR) {
  const rawWiki = JSON.parse(fs.readFileSync(path.join(cacheDir, 'sa', 'atharvaveda_shaunaka.json'), 'utf8')).pages[0].wikitext;
  const cleaned = stripRefsAndPoemWrapper(rawWiki);

  const kandaRe = /^==\s*काण्डम्\s*-\s*(\d+)\s*$/gm;
  const kMatches = [...cleaned.matchAll(kandaRe)];
  const enByKanda = parseGriffithAtharvavedaEnglish(cacheDir);
  const hiByKanda = loadKshemakaranAtharvaHindi(cacheDir);

  const chapters = [];
  const passageDocs = [];
  const enSlices = [];
  const hiSlices = [];
  let globalCh = 0;

  for (let ki = 0; ki < kMatches.length; ki++) {
    const kNum = parseInt(kMatches[ki][1], 10);
    const kStart = kMatches[ki].index + kMatches[ki][0].length;
    const kEnd = ki + 1 < kMatches.length ? kMatches[ki + 1].index : cleaned.length;
    const kBody = cleaned.slice(kStart, kEnd);

    const suktaRe = /^===\s*सूक्तम्\s*-\s*([^\n]+)$/gm;
    const sMatches = [...kBody.matchAll(suktaRe)];
    const kandaPassages = [];

    for (let si = 0; si < sMatches.length; si++) {
      const sStart = sMatches[si].index + sMatches[si][0].length;
      const sEnd = si + 1 < sMatches.length ? sMatches[si + 1].index : kBody.length;
      const sText = kBody.slice(sStart, sEnd).trim();
      const rawUnits = splitDevaEndMarkers(sText);
      if (rawUnits.length === 0) continue;

      globalCh += 1;
      const localS = si + 1;
      const kk = String(kNum).padStart(2, '0');
      const sss = String(localS).padStart(3, '0');
      const chMantras = [];
      let seq = 0;

      for (const u of rawUnits) {
        seq += 1;
        const doc = finalizeMantraDoc({
          rawSourceText: u,
          displayReference: `AV ${kNum}.${localS}.${seq}`,
          canonicalVerseId: `AV.${kk}.${sss}.${String(seq).padStart(3, '0')}`,
          chapterNumber: globalCh,
          passageNumber: seq,
          extra: { sectionNumber: kNum, localChapterNumber: localS },
        });
        if (doc) {
          chMantras.push(doc);
          passageDocs.push(doc);
          kandaPassages.push(doc);
        }
      }

      if (chMantras.length === 0) {
        globalCh -= 1;
        continue;
      }

      chapters.push({
        chapterNumber: globalCh,
        sectionNumber: kNum,
        localChapterNumber: localS,
        title: `Kanda ${kNum} — Sukta ${localS}`,
        transliteratedTitle: `Kāṇḍa ${kNum} — Sūkta ${localS}`,
        sanskritTitle: `काण्डम् ${kNum} — सूक्तम् ${localS}`,
        summary: `Atharvaveda Shaunaka ${kNum}.${localS} (${chMantras.length} mantras)`,
        canonicalChapterCode: `AV.${kk}.${sss}`,
        mantras: chMantras,
      });
    }

    const enUnits = enByKanda.get(kNum) || [];
    if (enUnits.length > 0 && kandaPassages.length > 0) {
      enSlices.push(...buildSpanSlices(kandaPassages, enUnits, { maxPerSpan: 5, separator: ' ' }));
    }
    const hiUnits = hiByKanda.get(kNum) || [];
    if (hiUnits.length > 0 && kandaPassages.length > 0) {
      hiSlices.push(...buildSpanSlices(kandaPassages, hiUnits, { maxPerSpan: 8, separator: ' ' }));
    }
  }

  const sections = ATHARVAVEDA_KANDAS.map((k) => ({
    number: k.number,
    sectionType: 'Book',
    title: k.title,
    sanskritTitle: k.sa,
    desc: `Atharvaveda Shaunaka ${k.title}`,
  }));

  return { sections, chapters, passageDocs, enSlices, hiSlices };
}

module.exports = {
  VEDA_CACHE_DIR,
  parseRigvedaMandala,
  loadDayanandaRigvedaHindiMap,
  parseYajurvedaSamhita,
  parseSamavedaSamhita,
  parseAtharvavedaSamhita,
};
