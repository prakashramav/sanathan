/**
 * darshanaTranslationsParser.js
 *
 * Pre-1929 Public Domain English translation extractors & chapter aligners for:
 *   1. Nyaya Sutras — Satis Chandra Vidyabhusana (1913, SBH Vol. VIII, TheNyayaSutrasOfGotama)
 *   2. Vaisheshika Sutras — Nandalal Sinha (1923, SBH Vol. VI, thevaiasesikasut00kanauoft)
 *   3. Sankhya Sutras — James R. Ballantyne (1885, sankhyaaphorisms032069mbp)
 *   4. Sankhya Karika — Nandalal Sinha (1915, SBH Vol. XI, thesamkhyaphilos00sinhuoft)
 *   5. Yoga Sutras of Patanjali — Charles Johnston (1912, en.wikisource.org)
 *   6. Purva Mimamsa Sutras — Mohan Lal Sandal (1923–1925, SBH Vol. XXVII, mimamsasutra00jaimuoft)
 *   7. Brahma Sutras — George Thibaut (1890–1896, SBE Vols. 34 & 38)
 *   8. Tarkasangraha — James R. Ballantyne (1876, tarkasangrahaofa00annaiala)
 *  10. Vedantasara — Major G. A. Jacob (1888, amanualofhindu00jacouoft)
 *  11. Sarvadarshanasamgraha — E. B. Cowell & A. E. Gough (1882, Ch. 1–15, thesarvadarsanas00madhuoft)
 *
 * (Arthasangraha EN, Hindi prose, and Telugu prose remain strictly empty under clean PD policy.)
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { alignPuranaChapterText } = require('./puranaTranslationsParser');
const { DARSHANA_CACHE_DIR } = require('./darshanaParser');

function readEn(id) {
  const f = path.join(DARSHANA_CACHE_DIR, `en_${id}.txt`);
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
}

function cleanNoise(txt) {
  return String(txt || '')
    .replace(/-\r?\n[ \t]*/g, '')
    .replace(/\[?[0-9]+\s*S\.?B\.?E\.?[^\n]*\]?/gi, '')
    .replace(/Digitized by\s*Google[^\n]*/gi, '')
    .replace(/UNIVERSITY OF TORONTO LIBRARY[\s\S]*$/i, '')
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim())
    .filter((line) => {
      if (!line) return true;
      // Drop pure Devanagari-OCR noise fragments lacking real English words
      const engWords = (line.match(/\b[A-Za-z]{3,}\b/g) || []).length;
      if (engWords === 0 && line.length < 40 && !/^(?:BOOK|CHAPTER|SECTION|PADA|AHNIKA|\d+\.?)/i.test(line)) {
        return false;
      }
      return true;
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function distributeIntoSecChapters(chapters, secNum, fullText) {
  const out = new Map();
  const secChs = chapters.filter((c) => c.sectionNumber === secNum);
  if (!fullText || secChs.length === 0) return out;
  const totalP = secChs.reduce((acc, c) => acc + c.passages.length, 0) || 1;
  const paras = fullText.split(/\n{2,}/).filter((p) => p.trim().length > 20);
  if (paras.length === 0) return out;

  let cursor = 0;
  for (let i = 0; i < secChs.length; i++) {
    const share = i === secChs.length - 1
      ? Math.max(0, paras.length - cursor)
      : Math.max(1, Math.round((secChs[i].passages.length / totalP) * paras.length));
    const slice = paras.slice(cursor, cursor + share).join('\n\n').trim();
    cursor += share;
    if (slice.length >= 30) {
      out.set(`${secNum}:${secChs[i].localChapterNumber}`, slice);
    }
  }
  return out;
}

// 1. NYAYA SUTRAS (Vidyabhusana 1913) -> Map<"sec:ah", string>
function parseNyayaEn() {
  const txt = readEn('TheNyayaSutrasOfGotama');
  if (!txt) return new Map();
  const endPos = txt.indexOf('APPENDIX', 440000) > 0 ? txt.indexOf('APPENDIX', 440000) : txt.length;
  const body = txt.slice(0, endPos);

  const markers = [
    ['1:1', body.indexOf('Book  I. — Chapter  1', 55000)],
    ['1:2', body.indexOf('Book  I. — Chapter  II', 80000)],
    ['2:1', body.indexOf('Book  II. — Chapter', 96000)],
    ['2:2', body.search(/Book\s+ii[^\n]*Chapter\s+ii/i)],
    ['3:1', body.search(/Book\s+III[^\n]*Chap/i)],
    ['3:2', body.indexOf('Book  III,  Chapter  II', 228000)],
    ['4:1', body.search(/Book\s+IV\.?[^\n]*Chapter\s+I\b/i)],
    ['4:2', body.search(/Book\s+IV\.?[^\n]*Chapt[ef]r\s+II\b/i)],
    ['5:1', body.search(/Book\s+V,?\s+Chapter\s+I\b/i)],
    ['5:2', body.search(/Book\s+V\.?[^\n]*Chapter\s+II\b/i)],
  ];

  // Fallback-resolve any case variant carefully using monotonic cursor
  const resolved = [];
  let prev = 55000;
  const fallbackPats = [
    /Book\s+I[.,\s—–-]+Chapter\s+[1I]\b/i,
    /Book\s+I[.,\s—–-]+Chapter\s+II\b/i,
    /Book\s+II[.,\s—–-]+Chapter\s+[I1L]\b/i,
    /Book\s+II[.,\s—–-]+Chapter\s+II\b/i,
    /Book\s+III[.,\s—–-]+Chap/i,
    /Book\s+III[.,\s—–-]+Chapter\s+II\b/i,
    /Book\s+IV[.,\s—–-]+Chapter\s+I\b/i,
    /Book\s+IV[.,\s—–-]+Chapt[^\n]*II\b/i,
    /Book\s+V[.,\s—–-]+Chapter\s+I\b/i,
    /Book\s+V[.,\s—–-]+Chapter\s+II\b/i,
  ];
  const keys = ['1:1', '1:2', '2:1', '2:2', '3:1', '3:2', '4:1', '4:2', '5:1', '5:2'];
  for (let i = 0; i < keys.length; i++) {
    let pos = markers[i][1];
    if (pos < prev) {
      const m = body.slice(prev).match(fallbackPats[i]);
      pos = m ? prev + m.index : -1;
    }
    if (pos >= prev) {
      resolved.push({ key: keys[i], pos });
      prev = pos + 20;
    }
  }

  const out = new Map();
  for (let i = 0; i < resolved.length; i++) {
    const end = i + 1 < resolved.length ? resolved[i + 1].pos : body.length;
    out.set(resolved[i].key, cleanNoise(body.slice(resolved[i].pos, end)));
  }
  return out;
}

// 2. VAISHESHIKA SUTRAS (Sinha 1923) -> 20 chapters Map<"ad:ah", string>
function parseVaisheshikaEn(chapters) {
  const txt = readEn('thevaiasesikasut00kanauoft');
  if (!txt) return new Map();
  const ends = [...txt.slice(120000).matchAll(/Here\s+ends?\s+the\s+[^\n]{0,70}/gi)]
    .map((m) => ({ pos: 120000 + m.index, text: m[0].toLowerCase().replace(/\s+/g, ' ') }));

  const bookPats = [
    /\bfirst\s+b/i, /\bsecond\s+b/i, /\bthird\s+b/i, /\bfourth\s+b/i, /\bfifth\s+b/i,
    /\bsixth\s+b/i, /\bseventh\s+b/i, /\beighth\s+b/i, /\bninth\s+b/i, /\btenth\s+b/i,
  ];
  const bookStarts = new Map();
  bookStarts.set(1, txt.search(/Aphorisms\s+of\s+Kanada/i));
  for (let b = 2; b <= 10; b++) {
    const prevEnd = ends.find((e) => /\bsecond\s+ch[ap]{2,4}ter\b/i.test(e.text) && bookPats[b - 2].test(e.text));
    if (prevEnd) bookStarts.set(b, prevEnd.pos + 80);
  }

  const out = new Map();
  for (let b = 1; b <= 10; b++) {
    const start = bookStarts.get(b);
    const bEndObj = ends.find((e) => e.pos > start && /\bsecond\s+ch[ap]{2,4}ter\b/i.test(e.text) && bookPats[b - 1].test(e.text));
    const end = bEndObj ? bEndObj.pos : (b === 10 ? 1078500 : (bookStarts.get(b + 1) || txt.length));
    if (!start || end <= start) continue;

    const ah1EndObj = ends.find((e) => e.pos > start && e.pos < end && /\b(?:first|lirst)\s+ch/i.test(e.text));
    if (ah1EndObj) {
      out.set(`${b}:1`, cleanNoise(txt.slice(start, ah1EndObj.pos)));
      out.set(`${b}:2`, cleanNoise(txt.slice(ah1EndObj.pos + 80, end)));
    } else {
      for (const [k, v] of distributeIntoSecChapters(chapters, b, cleanNoise(txt.slice(start, end))).entries()) {
        out.set(k, v);
      }
    }
  }
  return out;
}

// 3. SANKHYA SUTRAS (Ballantyne 1885) -> 6 Books Map<"1".."6", string>
function parseSankhyaSutrasEn() {
  const txt = readEn('sankhyaaphorisms032069mbp');
  if (!txt) return new Map();
  const starts = [
    txt.indexOf('BOOK I.', 9000),
    txt.indexOf('BOOK II.', 214000),
    txt.indexOf('BOOK III.', 251500),
    txt.indexOf('BOOK IV.', 307000),
    txt.indexOf('BOOK V.', 333000),
    txt.indexOf('BOOK VI.', 440000),
  ];
  const end = txt.lastIndexOf('BOOK VI.', 485000) > 480000 ? 485500 : txt.length;
  const out = new Map();
  for (let i = 0; i < 6; i++) {
    const s = starts[i];
    const e = i < 5 ? starts[i + 1] : end;
    if (s > 0 && e > s) out.set(String(i + 1), cleanNoise(txt.slice(s, e)));
  }
  return out;
}

// 4. SANKHYA KARIKA (Sinha 1915, Appendix VI in thesamkhyaphilos00sinhuoft) -> Chapter "1"
function parseSankhyaKarikaEn() {
  const txt = readEn('thesamkhyaphilos00sinhuoft');
  if (!txt) return new Map();
  const mStart = txt.slice(211000).search(/SAMKHYA-KAR[IT]KA/i);
  const s = mStart >= 0 ? 211000 + mStart : -1;
  const e = txt.indexOf('APPENDIX', 355000);
  if (s < 0 || e <= s) return new Map();
  return new Map([['1', cleanNoise(txt.slice(s, e))]]);
}

// 5. YOGA SUTRAS (Charles Johnston 1912, en.wikisource.org) -> Chapters "1".."4"
function parseYogaSutrasEn() {
  const f = path.join(DARSHANA_CACHE_DIR, 'en_wikisource_patanjala_yogasutras.json');
  if (!fs.existsSync(f)) return new Map();
  const data = JSON.parse(fs.readFileSync(f, 'utf8'));
  const out = new Map();
  const books = ['Book I', 'Book II', 'Book III', 'Book IV'];
  for (let i = 0; i < 4; i++) {
    const page = (data.pages || []).find((p) => p.title.endsWith(books[i]));
    if (!page) continue;
    const clean = page.wikitext
      .replace(/\{\{\s*header[\s\S]*?\n\}\}/gi, '')
      .replace(/\[\[Category:[^\]]+\]\]/gi, '')
      .replace(/''+/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    out.set(String(i + 1), clean);
  }
  return out;
}

// 6. PURVA MIMAMSA SUTRAS (Mohan Lal Sandal 1923–1925) -> 12 Adhyayas distributed across their Padas
function parseMimamsaEn(chapters) {
  const txt = readEn('mimamsasutra00jaimuoft');
  if (!txt) return new Map();
  const findAfter = (minPos, re) => {
    const m = txt.slice(minPos).match(re);
    return m ? minPos + m.index : -1;
  };
  const starts = [
    findAfter(145000, /CHAPTER\s+I\.\s+Adhik/i),
    findAfter(225000, /CHAPTER\s+II\.\s+PAD/i),
    findAfter(310000, /CHAPTER\s+III\./i),
    findAfter(538000, /CHAPT[ER]+\s+IV[.,]/i),
    findAfter(655000, /CHAPTER\s+V\./i),
    findAfter(745000, /CHAPTER\s+VI\./i),
    findAfter(1008000, /CHAPTER\s+VII[.,]/i),
    findAfter(1095000, /CHAPTER\s+V[Il1t]+/i),
    findAfter(1195000, /CHAPTER\s+IX\./i),
    findAfter(1420000, /CHAPTER\s+X\.\s+PAD/i),
    findAfter(1938000, /END\s+OF\s+CHAP\.?\s+X\b/i) + 18,
    findAfter(2150000, /CHAPTER\s+XII\./i),
  ];

  const end = findAfter(2285000, /END\s+OF\s+CHAP\.?\s+XI[IL]/i);
  const finalEnd = end > 0 ? end : txt.length;
  const out = new Map();
  for (let ad = 1; ad <= 12; ad++) {
    const s = starts[ad - 1];
    const e = ad < 12 ? starts[ad] : finalEnd;
    if (s <= 0 || e <= s) continue;
    for (const [k, v] of distributeIntoSecChapters(chapters, ad, cleanNoise(txt.slice(s, e))).entries()) {
      out.set(k, v);
    }
  }
  return out;
}

// 7. BRAHMA SUTRAS (George Thibaut 1890–1896 SBE Vols. 34 & 38) -> All 16 Padas
function parseBrahmaSutrasEn() {
  const v1 = readEn('vedntasutrastr01bdar');
  const v2 = readEn('vedntasutrastr02bdar');
  if (!v1 || !v2) return new Map();

  const out = new Map();
  const c1 = [
    ['1:1', 320954],
    ['1:2', 590889],
    ['1:3', 711270],
    ['1:4', 923390],
    ['2:1', 1058602],
    ['2:2', 1243557],
  ];
  const v1End = v1.indexOf('Transliteration of Oriental', 1460000) > 0 ? v1.indexOf('Transliteration of Oriental', 1460000) : v1.length;
  for (let i = 0; i < c1.length; i++) {
    const e = i + 1 < c1.length ? c1[i + 1][1] : v1End;
    out.set(c1[i][0], cleanNoise(v1.slice(c1[i][1], e)));
  }

  const p23Start = v2.indexOf('SECOND ADHYAYA', 1500) > 0 ? v2.indexOf('SECOND ADHYAYA', 1500) : 1775;
  const c2 = [
    ['2:3', p23Start],
    ['2:4', 179511],
    ['3:1', 246131],
    ['3:2', 325621],
    ['3:3', 454016],
    ['3:4', 710726],
    ['4:1', 822987],
    ['4:2', 905912],
    ['4:3', 948943],
    ['4:4', 1005120],
  ];
  const v2End = v2.indexOf('INDEXES', 1040000) > 0 ? v2.indexOf('INDEXES', 1040000) : v2.length;
  for (let i = 0; i < c2.length; i++) {
    const e = i + 1 < c2.length ? c2[i + 1][1] : v2End;
    out.set(c2[i][0], cleanNoise(v2.slice(c2[i][1], e)));
  }
  return out;
}

// 8. TARKASANGRAHA (Ballantyne 1876) -> Chapter "1"
function parseTarkasangrahaEn() {
  const txt = readEn('tarkasangrahaofa00annaiala');
  if (!txt) return new Map();
  const m = txt.match(/Having\s+placed\s+in\s+my\s+heart/i);
  const s = m ? m.index : -1;
  const e = txt.indexOf('INDEX.', s > 0 ? s : 0);
  if (s < 0) return new Map();
  return new Map([['1', cleanNoise(txt.slice(s, e > s ? e : txt.length))]]);
}

// 10. VEDANTASARA (Jacob 1888) -> Chapter "1"
function parseVedantasaraEn() {
  const txt = readEn('amanualofhindu00jacouoft');
  if (!txt) return new Map();
  const s = txt.indexOf('VEDANTASARA.', 74500);
  const e = txt.indexOf('INDEX', 260000) > 0 ? txt.indexOf('INDEX', 260000) : 263500;
  if (s < 0 || e <= s) return new Map();
  return new Map([['1', cleanNoise(txt.slice(s, e))]]);
}

// 11. SARVADARSHANASAMGRAHA (Cowell & Gough 1882) -> Chapters "1".."15" (Ch 16 omitted in Cowell 1882)
function parseSarvadarsanaEn() {
  const txt = readEn('thesarvadarsanas00madhuoft');
  if (!txt) return new Map();
  const starts = [
    79949,   // 1. Charvaka
    103755,  // 2. Bauddha
    161351,  // 3. Arhata
    226628,  // 4. Ramanuja
    278835,  // 5. Purnaprajna
    312551,  // 6. Pasupata
    332107,  // 7. Saiva
    370573,  // 8. Pratyabhijna
    393926,  // 9. Rasesvara
    404457,  // 10. Aulukya (Vaisheshika)
    447724,  // 11. Akshapada (Nyaya)
    490830,  // 12. Jaimini
    557777,  // 13. Panini
    601104,  // 14. Sankhya
    623463,  // 15. Patanjali
  ];
  const ch15End = 730500;
  const out = new Map();
  for (let i = 0; i < starts.length; i++) {
    const e = i + 1 < starts.length ? starts[i + 1] : ch15End;
    out.set(String(i + 1), cleanNoise(txt.slice(starts[i], e)));
  }
  return out;
}

function resolveDarshanaChapterEnglishMap(key, chapters) {
  if (key === 'nyaya_sutras') return parseNyayaEn();
  if (key === 'vaisheshika_sutras') return parseVaisheshikaEn(chapters);
  if (key === 'sankhya_sutras') return parseSankhyaSutrasEn();
  if (key === 'sankhya_karika') return parseSankhyaKarikaEn();
  if (key === 'patanjala_yogasutras') return parseYogaSutrasEn();
  if (key === 'purva_mimamsa_sutras') return parseMimamsaEn(chapters);
  if (key === 'brahma_sutras') return parseBrahmaSutrasEn();
  if (key === 'tarkasangraha') return parseTarkasangrahaEn();
  if (key === 'vedantasara') return parseVedantasaraEn();
  if (key === 'sarvadarsana_samgraha') return parseSarvadarsanaEn();
  return new Map();
}

module.exports = {
  resolveDarshanaChapterEnglishMap,
  alignDarshanaChapterText: alignPuranaChapterText,
};
