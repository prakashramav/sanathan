/**
 * canonicalMapper.js — Phase 2 Bhagavad Gita Ingestion (Task 5)
 *
 * Maps extracted chapter/verse blocks to deterministic `BG.CC.VVV` canonical IDs.
 * Explicitly supports both:
 *   - 700-verse canonical convention (Shankara / BORI standard: Ch 13 = 34 verses)
 *   - 701-verse convention (Ch 13 gains Arjuna's opening question before Idaṁ śarīram)
 *
 * Never silently drops or merges the extra Chapter 13 verse.
 */
'use strict';

const {
  buildCanonicalVerseId,
  buildCanonicalChapterCode,
  buildEpicCanonicalVerseId,
  buildEpicCanonicalChapterCode,
  indicDigitsToAscii,
} = require('../../utils/sanskritValidator');

const VERSE_COUNTS_700 = [
  47, 72, 43, 42, 29, 47, 30, 28, 34,
  42, 55, 20, 34, 27, 20, 24, 28, 78,
];

const EPIC_STRUCTURES = {
  VR: {
    prefix: 'VR',
    slug: 'valmiki-ramayana',
    sectionType: 'Kanda',
    sections: [
      { number: 1, title: 'Bala Kanda', sanskritTitle: 'बालकाण्डम्', transliteratedTitle: 'Bālakāṇḍam' },
      { number: 2, title: 'Ayodhya Kanda', sanskritTitle: 'अयोध्याकाण्डम्', transliteratedTitle: 'Ayodhyākāṇḍam' },
      { number: 3, title: 'Aranya Kanda', sanskritTitle: 'अरण्यकाण्डम्', transliteratedTitle: 'Araṇyakāṇḍam' },
      { number: 4, title: 'Kishkindha Kanda', sanskritTitle: 'किष्किन्धाकाण्डम्', transliteratedTitle: 'Kiṣkindhākāṇḍam' },
      { number: 5, title: 'Sundara Kanda', sanskritTitle: 'सुन्दरकाण्डम्', transliteratedTitle: 'Sundarakāṇḍam' },
      { number: 6, title: 'Yuddha Kanda', sanskritTitle: 'युद्धकाण्डम्', transliteratedTitle: 'Yuddhakāṇḍam' },
      { number: 7, title: 'Uttara Kanda', sanskritTitle: 'उत्तरकाण्डम्', transliteratedTitle: 'Uttarakāṇḍam' },
    ],
  },
  MB: {
    prefix: 'MB',
    slug: 'vyasa-mahabharata',
    sectionType: 'Parva',
    sections: [
      { number: 1, title: 'Adi Parva', sanskritTitle: 'आदिपर्व', transliteratedTitle: 'Ādiparva' },
      { number: 2, title: 'Sabha Parva', sanskritTitle: 'सभापर्व', transliteratedTitle: 'Sabhāparva' },
      { number: 3, title: 'Aranyaka (Vana) Parva', sanskritTitle: 'आरण्यकपर्व', transliteratedTitle: 'Āraṇyakaparva' },
      { number: 4, title: 'Virata Parva', sanskritTitle: 'विराटपर्व', transliteratedTitle: 'Virāṭaparva' },
      { number: 5, title: 'Udyoga Parva', sanskritTitle: 'उद्योगपर्व', transliteratedTitle: 'Udyogaparva' },
      { number: 6, title: 'Bhishma Parva', sanskritTitle: 'भीष्मपर्व', transliteratedTitle: 'Bhīṣmaparva' },
      { number: 7, title: 'Drona Parva', sanskritTitle: 'द्रोणपर्व', transliteratedTitle: 'Droṇaparva' },
      { number: 8, title: 'Karna Parva', sanskritTitle: 'कर्णपर्व', transliteratedTitle: 'Karṇaparva' },
      { number: 9, title: 'Shalya Parva', sanskritTitle: 'शल्यपर्व', transliteratedTitle: 'Śalyaparva' },
      { number: 10, title: 'Sauptika Parva', sanskritTitle: 'सौप्तिकपर्व', transliteratedTitle: 'Sauptikaparva' },
      { number: 11, title: 'Stri Parva', sanskritTitle: 'स्त्रीपर्व', transliteratedTitle: 'Strīparva' },
      { number: 12, title: 'Shanti Parva', sanskritTitle: 'शान्तिपर्व', transliteratedTitle: 'Śāntiparva' },
      { number: 13, title: 'Anushasana Parva', sanskritTitle: 'अनुशासनपर्व', transliteratedTitle: 'Anuśāsanaparva' },
      { number: 14, title: 'Ashvamedhika Parva', sanskritTitle: 'आश्वमेधिकपर्व', transliteratedTitle: 'Āśvamedhikaparva' },
      { number: 15, title: 'Ashramavasika Parva', sanskritTitle: 'आश्रमवासिकपर्व', transliteratedTitle: 'Āśramavāsikaparva' },
      { number: 16, title: 'Mausala Parva', sanskritTitle: 'मौसलपर्व', transliteratedTitle: 'Mausalaparva' },
      { number: 17, title: 'Mahaprasthanika Parva', sanskritTitle: 'महाप्रस्थानिकपर्व', transliteratedTitle: 'Mahāprasthānikaparva' },
      { number: 18, title: 'Svargarohana Parva', sanskritTitle: 'स्वर्गारोहणपर्व', transliteratedTitle: 'Svargārohaṇaparva' },
    ],
  },
};

function isGitaConvention(convention = '700') {
  return convention === '700' || convention === '701';
}

function epicPrefixForConvention(convention = '700') {
  if (String(convention).startsWith('VR_')) return 'VR';
  if (String(convention).startsWith('MB_')) return 'MB';
  return 'BG';
}

// Distinct signature of Arjuna's 701-verse extra opening question (13.0/13.1) — must NOT match Krishna's 13.19 ("प्रकृतिं पुरुषं चैव विद्ध्यनादी उभावपि")
const CH13_ARJUNA_OPENING_RE = /(प्रकृतिं\s*पुरुषं\s*चैव[^\n]*क्षेत्रं|क्षेत्रं\s*क्षेत्रज्ञमेव\s*च|एतद्वेदितुमिच्छामि|prakṛti[ṁṃ]\s*puruṣa[ṁṃ]\s*caiva[^\n]*(?:kṣetra|etad\s*veditum))/i;

function expectedVerseCount(chapter, convention = '700') {
  if (chapter < 1 || chapter > 18) return 0;
  const base = VERSE_COUNTS_700[chapter - 1];
  if (convention === '701' && chapter === 13) return base + 1;
  return base;
}

/**
 * Parse any canonical verse reference ("BG 2.47", "BG.02.047", "VR.01.001.001", "MB 1.1.1")
 * into canonical ID form, returning { chapter, verse, canonicalVerseId, ... } or null.
 */
function parseCanonicalReference(ref) {
  if (!ref || typeof ref !== 'string') return null;
  const cleaned = indicDigitsToAscii(ref).trim();

  const epicMatch = cleaned.match(/^(VR|MB)\.?\s*(\d{1,2})\s*[-.:]\s*(\d{1,3})\s*[-.:]\s*(\d{1,3})$/i);
  if (epicMatch) {
    const prefix = epicMatch[1].toUpperCase();
    const section = parseInt(epicMatch[2], 10);
    const localCh = parseInt(epicMatch[3], 10);
    const v = parseInt(epicMatch[4], 10);
    if (section >= 1 && localCh >= 1 && v >= 0) {
      return {
        prefix,
        section,
        chapter: localCh,
        verse: v,
        canonicalVerseId: buildEpicCanonicalVerseId(prefix, section, localCh, v),
      };
    }
  }

  const fullMatch = cleaned.match(/^(?:BG\.?)?(\d{1,2})\.(\d{1,3})$/i);
  if (fullMatch) {
    const ch = parseInt(fullMatch[1], 10);
    const v = parseInt(fullMatch[2], 10);
    if (ch >= 1 && ch <= 18 && v >= 0 && v <= 999) {
      return { chapter: ch, verse: v, canonicalVerseId: buildCanonicalVerseId(ch, v) };
    }
  }

  const sepMatch = cleaned.match(/(\d{1,2})\s*[-.:]\s*(\d{1,3})/);
  if (sepMatch) {
    const ch = parseInt(sepMatch[1], 10);
    const v = parseInt(sepMatch[2], 10);
    if (ch >= 1 && ch <= 18 && v >= 0 && v <= 999) {
      return { chapter: ch, verse: v, canonicalVerseId: buildCanonicalVerseId(ch, v) };
    }
  }

  return null;
}

function isCh13ArjunaOpeningVerse(block) {
  const combined = `${block.bodyText || ''} ${block.sanskritText || ''} ${block.transliteration || ''}`;
  return CH13_ARJUNA_OPENING_RE.test(combined);
}

/**
 * Map extracted verse blocks for a single chapter to canonical BG.CC.VVV IDs.
 */
function mapVerses(chapter, verseBlocks, convention = '700') {
  const mapped = [];
  const hasCh13Opening =
    chapter === 13 &&
    verseBlocks.length > 0 &&
    convention === '701' &&
    (
      verseBlocks[0].verseNumber === 0 ||
      verseBlocks[0].isAlternateNumberingVerse ||
      isCh13ArjunaOpeningVerse(verseBlocks[0]) ||
      verseBlocks.length === 35
    );

  verseBlocks.forEach((block, idx) => {
    const parsedHint =
      typeof block.verseNumber === 'number'
        ? block.verseNumber
        : block.verseNumberHint && /^\d+$/.test(indicDigitsToAscii(block.verseNumberHint))
          ? parseInt(indicDigitsToAscii(block.verseNumberHint), 10)
          : null;

    if (chapter === 13 && convention === '701' && hasCh13Opening) {
      if (idx === 0 || parsedHint === 0 || isCh13ArjunaOpeningVerse(block)) {
        const origRef = block.originalSourceVerseNumber || `13.${parsedHint ?? 1}`;
        mapped.push({
          ...block,
          canonicalVerseNumber: 0,
          canonicalVerseId: 'BG.13.000',
          originalSourceVerseNumber: origRef,
          isAlternateNumberingVerse: true,
          alternateReferences: [`701: BG ${origRef}`],
          variantRelationships: [
            {
              targetCanonicalId: 'BG.13.001',
              editionName: '701-Verse Tradition',
              relationType: 'PRECEDES_UNNUMBERED_OPENING',
              variantType: 'PRECEDES_UNNUMBERED_OPENING',
              note: 'Opening verse by Arjuna (prakṛtiṁ puruṣaṁ caiva...) in 701-verse convention; omitted as a numbered shloka in Adi Shankara / BORI 700-verse convention.',
            },
          ],
        });
        return;
      }

      // Subsequent 701 verses (source 13.2..13.35) shift sourceVerse - 1 -> BG.13.001..BG.13.034
      const sourceNum = parsedHint !== null ? parsedHint : idx + 1;
      const canonVerse = parsedHint !== null && parsedHint >= 2 ? parsedHint - 1 : idx;
      mapped.push({
        ...block,
        canonicalVerseNumber: canonVerse,
        canonicalVerseId: buildCanonicalVerseId(13, canonVerse),
        originalSourceVerseNumber: block.originalSourceVerseNumber || `13.${sourceNum}`,
        isAlternateNumberingVerse: false,
        alternateReferences: [`701: BG 13.${sourceNum}`],
        variantRelationships: [
          {
            targetCanonicalId: 'BG.13.000',
            editionName: '701-Verse Tradition',
            relationType: 'OFFSET_BY_OPENING_VERSE',
            variantType: 'ALTERNATE_NUMBERING',
            note: `Numbered 13.${sourceNum} in 701-verse convention; canonical 700-verse position is BG 13.${canonVerse}.`,
          },
        ],
      });
      return;
    }

    const canonVerse = parsedHint !== null ? parsedHint : idx + 1;
    const isAltExtraCh13 = chapter === 13 && (canonVerse === 0 || isCh13ArjunaOpeningVerse(block));

    if (isAltExtraCh13) {
      mapped.push({
        ...block,
        canonicalVerseNumber: 0,
        canonicalVerseId: 'BG.13.000',
        originalSourceVerseNumber: block.originalSourceVerseNumber || `13.${parsedHint ?? 1}`,
        isAlternateNumberingVerse: true,
        alternateReferences: ['701: BG 13.1'],
        variantRelationships: [
          {
            targetCanonicalId: 'BG.13.001',
            editionName: 'Alternate 701-Verse Opening Detected',
            relationType: 'PRECEDES_UNNUMBERED_OPENING',
            variantType: 'PRECEDES_UNNUMBERED_OPENING',
            note: 'Detected 701-verse opening verse inside batch marked 700; preserved as BG.13.000 without silent deletion.',
          },
        ],
      });
    } else {
      mapped.push({
        ...block,
        canonicalVerseNumber: canonVerse,
        canonicalVerseId: buildCanonicalVerseId(chapter, canonVerse),
        originalSourceVerseNumber: block.originalSourceVerseNumber || `${chapter}.${canonVerse}`,
        isAlternateNumberingVerse: false,
        alternateReferences: block.alternateReferences || [],
        variantRelationships: block.variantRelationships || [],
      });
    }
  });

  return mapped;
}

function mapEpicVerses(prefix, sectionNumber, localChapterNumber, verseBlocks) {
  return (verseBlocks || []).map((block, idx) => {
    const parsedHint =
      typeof block.verseNumber === 'number'
        ? block.verseNumber
        : block.verseNumberHint && /^\d+$/.test(indicDigitsToAscii(block.verseNumberHint))
          ? parseInt(indicDigitsToAscii(block.verseNumberHint), 10)
          : null;
    const canonVerse = parsedHint !== null ? parsedHint : idx + 1;
    return {
      ...block,
      sectionNumber,
      localChapterNumber,
      canonicalVerseNumber: canonVerse,
      canonicalVerseId: buildEpicCanonicalVerseId(prefix, sectionNumber, localChapterNumber, canonVerse),
      originalSourceVerseNumber:
        block.originalSourceVerseNumber || `${sectionNumber}-${localChapterNumber}-${canonVerse}`,
      isAlternateNumberingVerse: false,
      alternateReferences: block.alternateReferences || [],
      variantRelationships: block.variantRelationships || [],
    };
  });
}

function validateMappedCount(chapter, mappedVerses, convention = '700') {
  if (!isGitaConvention(convention)) {
    const prefix = epicPrefixForConvention(convention);
    return {
      chapter,
      canonicalChapterCode: mappedVerses[0]?.canonicalVerseId?.split('.').slice(0, 3).join('.') || `${prefix}.${chapter}`,
      expected: mappedVerses.length,
      actual: mappedVerses.length,
      ok: mappedVerses.length > 0,
      missing: 0,
      extra: 0,
    };
  }
  const expected = expectedVerseCount(chapter, convention);
  const actual = mappedVerses.length;
  return {
    chapter,
    canonicalChapterCode: buildCanonicalChapterCode(chapter),
    expected,
    actual,
    ok: actual === expected,
    missing: actual < expected ? expected - actual : 0,
    extra: actual > expected ? actual - expected : 0,
  };
}

function findMissingVerses(chapter, presentIds, convention = '700') {
  if (!isGitaConvention(convention)) return [];
  const presentSet = new Set(presentIds);
  const baseCount = VERSE_COUNTS_700[chapter - 1] || 0;
  const missing = [];

  for (let v = 1; v <= baseCount; v++) {
    const cvId = buildCanonicalVerseId(chapter, v);
    if (!presentSet.has(cvId)) missing.push(cvId);
  }
  if (convention === '701' && chapter === 13) {
    if (!presentSet.has('BG.13.000')) missing.unshift('BG.13.000');
  }
  return missing;
}

function buildChapterValidationReport(presentIdsByChapter, convention = '700', targetChapters = null) {
  const chaptersToCheck = targetChapters && targetChapters.length
    ? targetChapters
    : isGitaConvention(convention)
      ? Array.from({ length: 18 }, (_, i) => i + 1)
      : Object.keys(presentIdsByChapter).map(Number).sort((a, b) => a - b);

  const prefix = epicPrefixForConvention(convention);
  const report = {};
  for (const ch of chaptersToCheck) {
    const present = presentIdsByChapter[ch] || [];
    if (!isGitaConvention(convention)) {
      const firstIdParts = (present[0] || '').split('.');
      const canonicalChapterCode =
        firstIdParts.length === 4 ? `${firstIdParts[0]}.${firstIdParts[1]}.${firstIdParts[2]}` : buildEpicCanonicalChapterCode(prefix, 1, ch);
      report[ch] = {
        canonicalChapterCode,
        expected: present.length,
        present: present.length,
        missing: [],
        complete: present.length > 0,
      };
      continue;
    }

    const expected = expectedVerseCount(ch, convention);
    const missing = findMissingVerses(ch, present, convention);
    report[ch] = {
      canonicalChapterCode: buildCanonicalChapterCode(ch),
      expected,
      present: present.length,
      missing,
      complete: missing.length === 0 && present.length === expected,
    };
  }
  return report;
}

module.exports = {
  VERSE_COUNTS_700,
  EPIC_STRUCTURES,
  isGitaConvention,
  epicPrefixForConvention,
  expectedVerseCount,
  parseCanonicalReference,
  isCh13ArjunaOpeningVerse,
  mapVerses,
  mapEpicVerses,
  validateMappedCount,
  findMissingVerses,
  buildChapterValidationReport,
};
