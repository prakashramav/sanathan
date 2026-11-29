const {
  ScriptureCategory,
  Scripture,
  Edition,
  Chapter,
  Passage,
  Translation,
  Commentary,
  AudioRecording,
  ReadingPlan,
} = require('../models');

const CANONICAL_CHAPTER_VERSES = {
  'bhagavad-gita': {
    expectedChapters: 18,
    expectedPassages: 700,
    chapterVerseCounts: {
      1: 47,
      2: 72,
      3: 43,
      4: 42,
      5: 29,
      6: 47,
      7: 30,
      8: 28,
      9: 34,
      10: 42,
      11: 55,
      12: 20,
      13: 34,
      14: 27,
      15: 20,
      16: 24,
      17: 28,
      18: 78,
    },
  },
  'isha-upanishad': {
    expectedChapters: 1,
    expectedPassages: 18,
    chapterVerseCounts: {
      1: 18,
    },
  },
  'rigveda-samhita': {
    expectedChapters: 10,
    expectedPassages: 10552,
    chapterVerseCounts: {},
  },
};

const REQUIRED_TRANSLATION_LANGUAGES = ['te', 'hi', 'en'];
const TELUGU_SCRIPT_REGEX = /[\u0C00-\u0C7F]/;
const DEVANAGARI_SCRIPT_REGEX = /[\u0900-\u097F]/;

function compressNumberRanges(numbers) {
  if (!Array.isArray(numbers) || numbers.length === 0) return [];
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const ranges = [];
  let start = sorted[0];
  let end = sorted[0];

  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i] === end + 1) {
      end = sorted[i];
    } else {
      ranges.push(start === end ? `${start}` : `${start}-${end}`);
      start = sorted[i];
      end = sorted[i];
    }
  }
  ranges.push(start === end ? `${start}` : `${start}-${end}`);
  return ranges;
}

function findMissingVerseNumbers(presentNumbers, expectedCount) {
  if (!expectedCount || expectedCount <= 0) return [];
  const presentSet = new Set(presentNumbers);
  const missing = [];
  for (let n = 1; n <= expectedCount; n += 1) {
    if (!presentSet.has(n)) {
      missing.push(n);
    }
  }
  return missing;
}

async function auditScriptureDatabase() {
  const [
    categoriesCount,
    scriptures,
    editions,
    chapters,
    passages,
    translations,
    commentaries,
    audioCount,
    readingPlanCount,
  ] = await Promise.all([
    ScriptureCategory.countDocuments(),
    Scripture.find().sort({ displayOrder: 1, title: 1 }).lean(),
    Edition.find().lean(),
    Chapter.find().sort({ chapterNumber: 1 }).lean(),
    Passage.find().sort({ passageNumber: 1 }).lean(),
    Translation.find().lean(),
    Commentary.find().lean(),
    AudioRecording.countDocuments(),
    ReadingPlan.countDocuments(),
  ]);

  const editionMap = new Map();
  for (const edition of editions) {
    editionMap.set(String(edition._id), edition);
  }

  const translationsByPassage = new Map();
  for (const translation of translations) {
    const key = String(translation.passageId);
    if (!translationsByPassage.has(key)) translationsByPassage.set(key, []);
    translationsByPassage.get(key).push(translation);
  }

  const commentariesByPassage = new Map();
  for (const commentary of commentaries) {
    const key = String(commentary.passageId);
    if (!commentariesByPassage.has(key)) commentariesByPassage.set(key, []);
    commentariesByPassage.get(key).push(commentary);
  }

  const scriptureReports = [];
  const mixedScriptAnomalies = [];

  for (const scripture of scriptures) {
    const sid = String(scripture._id);
    const canonical = CANONICAL_CHAPTER_VERSES[scripture.slug] || null;
    const scriptureEditions = editions.filter((e) => String(e.scriptureId) === sid);
    const scriptureChapters = chapters.filter((c) => String(c.scriptureId) === sid);
    const scripturePassages = passages.filter((p) => String(p.scriptureId) === sid);
    const isSequentialVerseBook = scripture.structuralType !== 'MandalaSuktaMantra';

    if (scripture.sanskritTitle && TELUGU_SCRIPT_REGEX.test(scripture.sanskritTitle)) {
      mixedScriptAnomalies.push({
        entity: 'Scripture',
        ref: scripture.slug,
        field: 'sanskritTitle',
        value: scripture.sanskritTitle,
        issue: 'Contains Telugu Unicode characters inside Devanagari title field',
      });
    }

    const chapterReports = [];
    const presentChapterNumbers = new Set();

    for (const chapter of scriptureChapters) {
      presentChapterNumbers.add(chapter.chapterNumber);
      if (chapter.sanskritTitle && TELUGU_SCRIPT_REGEX.test(chapter.sanskritTitle)) {
        mixedScriptAnomalies.push({
          entity: 'Chapter',
          ref: `${scripture.slug} ch.${chapter.chapterNumber}`,
          field: 'sanskritTitle',
          value: chapter.sanskritTitle,
          issue: 'Contains Telugu Unicode characters inside Devanagari sanskritTitle field',
        });
      }

      const cid = String(chapter._id);
      const chapterPassages = scripturePassages.filter((p) => String(p.chapterId) === cid);
      const seededVerseNums = chapterPassages.map((p) => p.passageNumber).sort((a, b) => a - b);
      const canonicalCount = canonical?.chapterVerseCounts?.[chapter.chapterNumber] ?? null;
      const missingNumbers =
        isSequentialVerseBook && canonicalCount > 0
          ? findMissingVerseNumbers(seededVerseNums, canonicalCount)
          : [];

      chapterReports.push({
        chapterNumber: chapter.chapterNumber,
        title: chapter.title,
        declaredPassageCount: chapter.passageCount,
        expectedCanonicalCount: canonicalCount ?? chapter.passageCount,
        seededPassageCount: chapterPassages.length,
        seededVerseNumbers: seededVerseNums,
        missingVerseCount: isSequentialVerseBook && canonicalCount ? missingNumbers.length : null,
        missingVerseRanges: compressNumberRanges(missingNumbers),
      });
    }

    const missingChapterNumbers = [];
    if (canonical?.expectedChapters) {
      for (let ch = 1; ch <= canonical.expectedChapters; ch += 1) {
        if (!presentChapterNumbers.has(ch)) {
          missingChapterNumbers.push(ch);
        }
      }
    }

    const translationLanguageCounts = { te: 0, hi: 0, en: 0, sa: 0 };
    const passagesMissingTranslations = [];
    const passagesMissingSanskrit = [];
    const passagesMissingIast = [];
    const passagesMissingTeluguScript = [];
    const passagesMissingWordByWord = [];
    const passagesMissingCommentary = [];
    const passagesMissingEditionOrCitation = [];
    const translationsMissingAttribution = [];
    const translationsMissingLicensing = [];
    const uniqueTranslatorAttributions = new Set();

    for (const passage of scripturePassages) {
      const ref = passage.displayReference || `${scripture.slug}:${passage.passageNumber}`;
      if (!passage.sanskritText || !DEVANAGARI_SCRIPT_REGEX.test(passage.sanskritText)) {
        passagesMissingSanskrit.push(ref);
      }
      if (!passage.transliteration || !passage.transliteration.trim()) {
        passagesMissingIast.push(ref);
      }
      if (!passage.teluguScript || !TELUGU_SCRIPT_REGEX.test(passage.teluguScript)) {
        passagesMissingTeluguScript.push(ref);
      }
      if (!Array.isArray(passage.wordByWordMeaning) || passage.wordByWordMeaning.length === 0) {
        passagesMissingWordByWord.push(ref);
      }

      const pComms = commentariesByPassage.get(String(passage._id)) || [];
      if (pComms.length === 0) {
        passagesMissingCommentary.push(ref);
      }

      const missingEdition = !editionMap.has(String(passage.editionId));
      const missingCitation = !passage.sourceCitation || !passage.sourceCitation.trim();
      if (missingEdition || missingCitation) {
        passagesMissingEditionOrCitation.push({
          ref,
          missingEdition,
          missingSourceCitation: missingCitation,
        });
      }

      const pTrans = translationsByPassage.get(String(passage._id)) || [];
      const langSet = new Set();
      for (const tr of pTrans) {
        langSet.add(tr.language);
        translationLanguageCounts[tr.language] = (translationLanguageCounts[tr.language] || 0) + 1;
        uniqueTranslatorAttributions.add(
          `${tr.language} | ${tr.translator} | ${tr.attributionSource} | ${tr.copyrightStatus || 'UNSET'} (${tr.spdxLicenseId || 'NO-SPDX'})`
        );

        if (!tr.translator || !tr.attributionSource) {
          translationsMissingAttribution.push({
            ref,
            language: tr.language,
            missingTranslator: !tr.translator,
            missingAttributionSource: !tr.attributionSource,
          });
        }
        if (!tr.license || !tr.copyrightStatus || !tr.spdxLicenseId) {
          translationsMissingLicensing.push({
            ref,
            language: tr.language,
            missingLicense: !tr.license,
            missingCopyrightStatus: !tr.copyrightStatus,
            missingSpdxLicenseId: !tr.spdxLicenseId,
          });
        }
      }

      const missingLangs = REQUIRED_TRANSLATION_LANGUAGES.filter((lang) => !langSet.has(lang));
      if (missingLangs.length > 0) {
        passagesMissingTranslations.push({ ref, missingLanguages: missingLangs });
      }
    }

    const editionAttributionGaps = [];
    for (const edition of scriptureEditions) {
      if (!edition.name || !edition.editor || !edition.publisher || !edition.license || !edition.copyrightStatus || !edition.spdxLicenseId) {
        editionAttributionGaps.push({
          editionName: edition.name || 'Unnamed',
          issue: 'Incomplete edition attribution or licensing metadata',
        });
      }
    }

    const seededPassagesTotal = scripturePassages.length;
    const expectedTotalPassages = canonical?.expectedPassages ?? scripture.totalPassages;

    scriptureReports.push({
      slug: scripture.slug,
      title: scripture.title,
      status: scripture.status,
      declaredChapters: scripture.totalChapters,
      seededChapters: scriptureChapters.length,
      missingChapterNumbers,
      missingChapterRanges: compressNumberRanges(missingChapterNumbers),
      expectedCanonicalPassages: expectedTotalPassages,
      seededPassages: seededPassagesTotal,
      missingPassagesCount: Math.max(0, expectedTotalPassages - seededPassagesTotal),
      editions: scriptureEditions.map((e) => ({
        name: e.name,
        editor: e.editor,
        publisher: e.publisher,
        publicationYear: e.publicationYear,
        copyrightStatus: e.copyrightStatus,
        spdxLicenseId: e.spdxLicenseId,
        license: e.license,
        verificationStatus: e.verificationStatus,
      })),
      editionAttributionGaps,
      translationLanguageCounts,
      passagesMissingSanskrit,
      passagesMissingIast,
      passagesMissingTeluguScript,
      passagesMissingTranslations,
      passagesMissingWordByWord,
      passagesMissingCommentary,
      passagesMissingEditionOrCitation,
      translationsMissingAttribution,
      translationsMissingLicensing,
      translatorAttributions: [...uniqueTranslatorAttributions].sort(),
      commentariesCount: scripturePassages.reduce(
        (sum, p) => sum + (commentariesByPassage.get(String(p._id))?.length || 0),
        0
      ),
      chapters: chapterReports,
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    totals: {
      categories: categoriesCount,
      scriptures: scriptures.length,
      editions: editions.length,
      chapters: chapters.length,
      passages: passages.length,
      translations: translations.length,
      commentaries: commentaries.length,
      audioRecordings: audioCount,
      readingPlans: readingPlanCount,
    },
    mixedScriptAnomalies,
    scriptures: scriptureReports,
  };
}

module.exports = {
  CANONICAL_CHAPTER_VERSES,
  REQUIRED_TRANSLATION_LANGUAGES,
  compressNumberRanges,
  findMissingVerseNumbers,
  auditScriptureDatabase,
};
