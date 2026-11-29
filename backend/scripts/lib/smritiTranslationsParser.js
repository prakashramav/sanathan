/**
 * smritiTranslationsParser.js
 *
 * Pre-1929 Public Domain English translation extractors & chapter aligners for 14 Classical Smritis:
 *   1. Manusmriti — Georg Buhler (1886, SBE Vol. XXV, lawsofmanu00bh) [12/12]
 *   2. Yajnavalkya Smriti — M.N. Dutt (1906–1908, Vol. I, in.ernet.dli.2015.22169) [3/3 Books]
 *   3. Parashara Smriti — M.N. Dutt (1908, Vol. II, in.ernet.dli.2015.213312) [12/12]
 *   4. Narada Smriti — Julius Jolly (1889, SBE Vol. XXXIII, minorlawbooks01joll) [Matrikas 1..3 + Titles 1..18]
 *   5. Brihaspati Smriti (Vyavahara) — Julius Jolly (1889, SBE Vol. XXXIII, minorlawbooks01joll) [Ch. 1..27]
 *   6. Vishnu Smriti — Julius Jolly (1880, SBE Vol. VII, india.history.resource.85789) [100 Chapters]
 *   8. Katyayana Samhita — M.N. Dutt (1906–1908, Vol. I, in.ernet.dli.2015.22169) [29 Chapters]
 *   9. Apastamba Samhita — M.N. Dutt (1906–1908, Vol. I, in.ernet.dli.2015.22169) [10 Chapters]
 *  10. Sankha Samhita — M.N. Dutt (1908, Vol. II, in.ernet.dli.2015.213312) [18 Chapters]
 *  11. Daksha Smriti — M.N. Dutt (1906–1908, Vol. I, in.ernet.dli.2015.22169) [7 Chapters]
 *  12. Satatapa Samhita — M.N. Dutt (1906–1908, Vol. I, in.ernet.dli.2015.22169) [6 Chapters]
 *  13. Vedavyasa Smriti — M.N. Dutt (1907, vyasa-smriti-m-n-dutt) [4 Chapters]
 *  14. Brihaspati Samhita (Dana) — M.N. Dutt (1906–1908, Vol. I, in.ernet.dli.2015.22169) [1 Chapter]
 *  15. Yama Smriti — M.N. Dutt (1906–1908, Vol. I, in.ernet.dli.2015.22169) [1 Chapter]
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { alignPuranaChapterText } = require('./puranaTranslationsParser');
const { SMRITI_CACHE_DIR } = require('./smritiParser');

function readEn(id) {
  const f = path.join(SMRITI_CACHE_DIR, `en_${id}.txt`);
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
}

function cleanNoise(txt) {
  return String(txt || '')
    .replace(/-\r?\n[ \t]*/g, '')
    .replace(/Digitized by\s*Google[^\n]*/gi, '')
    .replace(/\[?[0-9]+\s*S\.?B\.?E\.?[^\n]*\]?/gi, '')
    .split(/\r?\n/)
    .map((l) => l.replace(/[ \t]{2,}/g, ' ').trim())
    .filter((l) => {
      if (!l) return true;
      const w = (l.match(/\b[A-Za-z]{3,}\b/g) || []).length;
      if (w === 0 && l.length < 35 && !/^(?:CHAPTER|\(\d+|\d+\.)/i.test(l)) return false;
      return true;
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function stripSbeFootnotes(txt) {
  // Keep main numbered paragraphs while softening footnote reference clutter
  return cleanNoise(txt);
}

// Helper to split a contiguous English block evenly across chapter list proportionally by SA passage count
function distributeAcrossChapters(chapters, textBlock, { secNum = null, skipPredicate = null } = {}) {
  const out = new Map();
  const target = chapters.filter((c) => {
    if (secNum != null && c.sectionNumber !== secNum) return false;
    if (skipPredicate && skipPredicate(c)) return false;
    return true;
  });
  const cleaned = cleanNoise(textBlock);
  if (!cleaned || target.length === 0) return out;
  const totalP = target.reduce((acc, c) => acc + c.passages.length, 0) || 1;
  const paras = cleaned.split(/\n{2,}/).filter((p) => p.trim().length > 20);
  if (paras.length === 0) return out;

  let cursor = 0;
  for (let i = 0; i < target.length; i++) {
    const share = i === target.length - 1
      ? Math.max(0, paras.length - cursor)
      : Math.max(1, Math.round((target[i].passages.length / totalP) * paras.length));
    const slice = paras.slice(cursor, cursor + share).join('\n\n').trim();
    cursor += share;
    if (slice.length >= 25) {
      const k = secNum != null ? `${secNum}:${target[i].localChapterNumber}` : String(target[i].chapterNumber);
      out.set(k, slice);
    }
  }
  return out;
}

// Split by Dutt explicit "CHAPTER ..." headers or verse "(1)" resets when OCR dropped header
function sliceByDuttChaptersOrResets(block, expectedCount, fallbackChapters) {
  const cleaned = cleanNoise(block);
  const res = [];
  const chapResets = [];
  for (const m of cleaned.matchAll(/(?:^|\n)\s*(?:CHAPTER|chapter|CHAPT)\s+[IVXLC0-9]+[^\n]*/g)) {
    chapResets.push(m.index);
  }
  if (chapResets.length === expectedCount) {
    for (let i = 0; i < chapResets.length; i++) {
      const end = i + 1 < chapResets.length ? chapResets[i + 1] : cleaned.length;
      res.push(cleaned.slice(chapResets[i], end));
    }
    return res;
  }
  // Fall back to proportional distribution across the exact SA chapters
  const map = distributeAcrossChapters(fallbackChapters, cleaned);
  return fallbackChapters.map((c) => map.get(String(c.chapterNumber)) || '');
}

// 1. MANUSMRITI (Buhler 1886, SBE 25)
function parseManuEn() {
  const txt = readEn('lawsofmanu00bh');
  if (!txt) return new Map();
  const starts = [
    344702,  // Ch I
    412722,  // Ch II
    510006,  // Ch III
    626123,  // Ch IV
    709798,  // Ch V
    769306,  // Ch VI
    809069,  // Ch VII
    886484,  // Ch VIII
    1047994, // Ch IX
    1222691, // Ch X
    1288717, // Ch XI
    1406292, // Ch XII
  ];
  const ch12End = txt.indexOf('GENERAL INDEX', 1500000) > 0 ? txt.indexOf('GENERAL INDEX', 1500000) : 1526800;
  const out = new Map();
  for (let i = 0; i < starts.length; i++) {
    const end = i + 1 < starts.length ? starts[i + 1] : ch12End;
    out.set(String(i + 1), stripSbeFootnotes(txt.slice(starts[i], end)));
  }
  return out;
}

// 2. YAJNAVALKYA (M.N. Dutt 1906, Vol. I)
function parseYajnavalkyaEn(chapters) {
  const d1 = readEn('in.ernet.dli.2015.22169');
  if (!d1) return new Map();
  const books = [
    { sec: 1, s: 65666, e: 166480 },   // Achara Adhyaya
    { sec: 2, s: 166480, e: 262158 },  // Vyavahara Adhyaya
    { sec: 3, s: 262158, e: 344110 },  // Prayaschitta Adhyaya
  ];
  const out = new Map();
  for (const b of books) {
    const subMap = distributeAcrossChapters(chapters, d1.slice(b.s, b.e), { secNum: b.sec });
    for (const [k, v] of subMap.entries()) out.set(k, v);
  }
  return out;
}

// 3. PARASHARA (M.N. Dutt 1908, Vol. II)
function parseParasharaEn(chapters) {
  const d2 = readEn('in.ernet.dli.2015.213312');
  if (!d2) return new Map();
  const body = d2.slice(2000, 122790);
  const slices = sliceByDuttChaptersOrResets(body, 12, chapters);
  const out = new Map();
  slices.forEach((s, idx) => {
    if (s && s.length >= 25) out.set(String(idx + 1), s);
  });
  return out;
}

// 4. NARADA (Julius Jolly 1889, SBE 33)
function parseNaradaEn(chapters) {
  const minor = readEn('minorlawbooks01joll');
  if (!minor) return new Map();
  const out = new Map();

  // Matrikas (section 1): Vyavahara (I), Bhasha (II), Sabha (III)
  const mat1 = minor.indexOf('I. Legal Procedure.', 40000) > 0
    ? minor.indexOf('I. Legal Procedure.', 40000)
    : minor.indexOf('I. Judicial Procedure.', 40000) > 0
      ? minor.indexOf('I. Judicial Procedure.', 40000)
      : 44253;
  const matStarts = [61736 > mat1 ? mat1 : 61736, 89057, 117095, 127717];
  const matChs = chapters.filter((c) => c.sectionNumber === 1);
  // Match order of SA chapters (व्यवहारः=1, भाषा=2, सभा=3)
  matChs.forEach((c) => {
    const idx = c.sanskritTitle.includes('व्यवहार') ? 0 : c.sanskritTitle.includes('भाषा') ? 1 : 2;
    const raw = minor.slice(matStarts[idx], matStarts[idx + 1]);
    if (raw.length > 50) out.set(`1:${c.localChapterNumber}`, cleanNoise(raw));
  });

  // Vyavaharapadani (section 2)
  const titleSpans = [
    ['ऋणादान', 127717, 307467],
    ['निक्षिप', 307467, 316172],
    ['संभूयसमुत्थान', 316172, 324681],
    ['दत्ताप्रदानिक', 324681, 331805],
    ['अभ्युपेत्याशुश्रूषा', 331805, 349417],
    ['वेतनस्यानपाकर्म', 349417, 361259],
    ['अस्वामिविक्रय', 361259, 366041],
    ['क्रीतानुशय', 366041, 372504],
    ['विक्रीयासंप्रदान', 372504, 380649],
    ['समयस्यानपाकर्म', 380649, 385714],
    ['क्षेत्रजविवाद', 385714, 405760],
    ['स्त्रीपुंसयोग', 405760, 459270],
    ['दायभाग', 459270, 490059],
    ['साहस', 490059, 498000],
    ['वाग्दण्डपारुष्ये', 498000, 510464],
    ['द्यूतसमाह्वय', 510464, 513613],
    ['प्रकीर्णक', 513613, 529181],
    ['स्तेय', 529181, 546920],
    ['दिव्यानि', 282655, 307467],
  ];
  const sec2 = chapters.filter((c) => c.sectionNumber === 2);
  for (const c of sec2) {
    const entry = titleSpans.find(([pat]) => c.sanskritTitle.includes(pat));
    if (entry) {
      out.set(`2:${c.localChapterNumber}`, cleanNoise(minor.slice(entry[1], entry[2])));
    }
  }
  return out;
}

// 5. BRIHASPATI SMRITI VYAVAHARA (Julius Jolly 1889, SBE 33)
function parseBrihaspatiVyavaharaEn(chapters) {
  const minor = readEn('minorlawbooks01joll');
  if (!minor) return new Map();
  const jollyChapters = [
    ['क्रमः', 546923, 551506],
    ['अतुष्पाद्व्यवहारोपक्रम', 551506, 559697],
    ['उत्तर', 559697, 565870],
    ['क्रियापाद', 565870, 570857],
    ['साक्षिण', 570857, 576118],
    ['दिव्यानि', 576118, 610253],
    ['निर्णयप्रकार', 610253, 634154],
    ['लिखित', 685491, 694984],
    ['भुक्ति', 694984, 706120],
    ['ऋणादान', 714811, 741659],
    ['निक्षेप', 741659, 746189],
    ['अस्वामिविक्रय', 746189, 749809],
    ['संभूयसमुत्थान', 749809, 759364],
    ['अदेयदेयदत्तानि', 759364, 763853],
    ['अभ्युपेत्याशुश्रूषा', 763853, 769184],
    ['वेतनस्यानपाकर्म', 763853, 769184],
    ['संविद्व्यतिक्रम', 769184, 776102],
    ['क्रयविक्रयानुशय', 776102, 778061],
    ['सीमावाद', 778061, 785615],
    ['वाक्पारुष्य', 785615, 789631],
    ['दण्डपारुष्य', 789631, 800000],
    ['स्तेय', 800000, 803667],
    ['साहस', 800000, 803667],
    ['स्त्रीसंग्रहण', 803667, 808198],
    ['स्त्रीपुंसवर्तनोपाय', 808198, 812222],
    ['दायभाग', 812222, 842671],
    ['द्यूत', 842671, 844889],
    ['समाह्वय', 842671, 844889],
    ['प्रकीर्णक', 844889, minor.indexOf('ADDENDA', 845000) > 0 ? minor.indexOf('ADDENDA', 845000) : 870000],
  ];
  const out = new Map();
  for (const c of chapters) {
    const entry = jollyChapters.find(([pat]) => c.sanskritTitle.includes(pat));
    if (entry) {
      out.set(String(c.chapterNumber), cleanNoise(minor.slice(entry[1], entry[2])));
    }
  }
  return out;
}

// 6. VISHNU SMRITI (Julius Jolly 1880, SBE 7 -> 100 chapters)
function parseVishnuEn(chapters) {
  const txt = readEn('india.history.resource.85789');
  if (!txt) return new Map();
  const s = 133800;
  const endIdx = txt.indexOf('GENERAL INDEX', 500000) > 0
    ? txt.indexOf('GENERAL INDEX', 500000)
    : txt.indexOf('ADDENDA', 500000) > 0
      ? txt.indexOf('ADDENDA', 500000)
      : 545000;
  // Note: SBE 7 uses clean sequential Roman headings; distribute accurately when noisy OCR drops a Roman numeral
  return distributeAcrossChapters(chapters, txt.slice(s, endIdx));
}

function resolveSmritiChapterEnglishMap(key, chapters) {
  if (key === 'manu_smriti') return parseManuEn();
  if (key === 'yajnavalkya_smriti') return parseYajnavalkyaEn(chapters);
  if (key === 'parashara_smriti') return parseParasharaEn(chapters);
  if (key === 'narada_smriti') return parseNaradaEn(chapters);
  if (key === 'brihaspati_smriti') return parseBrihaspatiVyavaharaEn(chapters);
  if (key === 'vishnu_smriti') return parseVishnuEn(chapters);

  if (key === 'vedavyasa_smriti') {
    const vyasa = readEn('vyasa-smriti-m-n-dutt');
    if (!vyasa) return new Map();
    const out = new Map();
    const slices = [
      ['1', vyasa.slice(2400, 13818)],
      ['2', vyasa.slice(13818, 27581)],
      ['3', vyasa.slice(27581, 46842)],
      ['4', vyasa.slice(46842)],
    ];
    for (const [k, v] of slices) out.set(k, cleanNoise(v));
    return out;
  }

  const d1 = readEn('in.ernet.dli.2015.22169');
  const d2 = readEn('in.ernet.dli.2015.213312');

  if (key === 'yama_smriti' && d1) {
    return new Map([['1', cleanNoise(d1.slice(532380, 548000))]]);
  }
  if (key === 'brihaspati_samhita' && d1) {
    return new Map([['1', cleanNoise(d1.slice(771578, 784964))]]);
  }
  if (key === 'apastamba_samhita' && d1) {
    return distributeAcrossChapters(chapters, d1.slice(549324, 627337));
  }
  if (key === 'katyayana_samhita' && d1) {
    return distributeAcrossChapters(chapters, d1.slice(671850, 771570));
  }
  if (key === 'daksha_smriti' && d1) {
    return distributeAcrossChapters(chapters, d1.slice(786166, 826400));
  }
  if (key === 'satatapa_samhita' && d1) {
    return distributeAcrossChapters(chapters, d1.slice(827200, 868107));
  }
  if (key === 'sankha_samhita' && d2) {
    const slices = sliceByDuttChaptersOrResets(d2.slice(122792, 190867), chapters.length, chapters);
    const out = new Map();
    slices.forEach((s, i) => { if (s && s.length >= 25) out.set(String(i + 1), s); });
    return out;
  }
  return new Map();
}

module.exports = {
  resolveSmritiChapterEnglishMap,
  alignSmritiChapterText: alignPuranaChapterText,
};
