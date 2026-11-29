/**
 * extractJson.js — Phase 2 Ingestion
 *
 * Extracts chapter metadata, verses, word-by-word meanings, and attributed
 * translations/commentaries from structured JSON files.
 *
 * Supported JSON shapes:
 *  - Shape A: { chapters: [{ chapter|chapterNumber, colophonText?, verses|passages: [...] }] }
 *  - Shape B: [ { chapter|chapterNumber, verse|passageNumber, ... } ]
 *  - Shape C: { verses: [ ... ] }
 */
'use strict';

/**
 * Normalize translation inputs (either { en: "...", hi: "..." } map or array of attributed translation objects).
 */
function normalizeTranslations(rawTranslations, item) {
  const normalized = [];

  if (Array.isArray(rawTranslations)) {
    for (const tr of rawTranslations) {
      if (!tr || !tr.language || !tr.translatedText) continue;
      normalized.push({
        language: tr.language,
        translatedText: String(tr.translatedText),
        translationType: tr.translationType || 'Literal',
        translator: tr.translator || '',
        attributionSource: tr.attributionSource || '',
        publicationYear: tr.publicationYear ?? null,
        copyrightStatus: tr.copyrightStatus || null,
        spdxLicenseId: tr.spdxLicenseId || '',
        commercialUseAllowed: tr.commercialUseAllowed ?? null,
        attributionRequired: tr.attributionRequired ?? true,
        shareAlikeRequired: tr.shareAlikeRequired ?? false,
        permissionDocumentRef: tr.permissionDocumentRef || '',
        canonicalSpanIds: Array.isArray(tr.canonicalSpanIds) ? tr.canonicalSpanIds : [],
        isMachineGenerated: Boolean(tr.isMachineGenerated),
      });
    }
  } else if (rawTranslations && typeof rawTranslations === 'object') {
    for (const [lang, value] of Object.entries(rawTranslations)) {
      if (!value) continue;
      if (typeof value === 'string') {
        normalized.push({ language: lang, translatedText: value, translationType: 'Literal', isMachineGenerated: false });
      } else if (typeof value === 'object' && value.translatedText) {
        normalized.push({ language: lang, ...value, isMachineGenerated: Boolean(value.isMachineGenerated) });
      }
    }
  }

  // Flat convenience keys
  for (const lang of ['en', 'hi', 'te', 'sa']) {
    if (item[lang] && !normalized.some((t) => t.language === lang)) {
      normalized.push({
        language: lang,
        translatedText: String(item[lang]),
        translationType: lang === 'sa' ? 'WordByWord' : 'Literal',
        translator: item[`${lang}Translator`] || item.translator || '',
        attributionSource: item[`${lang}AttributionSource`] || item.attributionSource || '',
        isMachineGenerated: Boolean(item.isMachineGenerated),
      });
    }
  }

  return normalized;
}

function normalizeVerse(raw, chapterNumber) {
  const verseNum = raw.verse ?? raw.passageNumber ?? raw.verseNumber ?? raw.verse_number ?? null;
  const sanskrit = raw.sanskritText || raw.sanskrit || raw.devanagari || raw.text || '';
  const transliteration = raw.transliteration || raw.iast || '';
  const teluguScript = raw.teluguScript || raw.telugu_script || '';

  return {
    chapterNumber,
    verseNumber: verseNum !== null && verseNum !== undefined ? Number(verseNum) : null,
    verseNumberHint: verseNum !== null && verseNum !== undefined ? String(verseNum) : null,
    originalSourceVerseNumber: raw.originalSourceVerseNumber ? String(raw.originalSourceVerseNumber) : (verseNum !== null ? `${chapterNumber}.${verseNum}` : ''),
    isAlternateNumberingVerse: Boolean(raw.isAlternateNumberingVerse),
    bodyText: sanskrit,
    raw: raw.rawSourceText || sanskrit || JSON.stringify(raw),
    sanskritText: sanskrit,
    transliteration,
    teluguScript,
    meter: raw.meter || 'Anushtup',
    wordByWordMeaning: Array.isArray(raw.wordByWordMeaning) ? raw.wordByWordMeaning : [],
    translations: normalizeTranslations(raw.translations, raw),
    commentaries: Array.isArray(raw.commentaries) ? raw.commentaries : [],
  };
}

function extractFromJson(buffer) {
  const errors = [];
  const warnings = [];
  let parsed;

  try {
    const str = buffer.toString('utf8').replace(/^\uFEFF/, '');
    parsed = JSON.parse(str);
  } catch (e) {
    return { chapters: {}, chapterMetadata: {}, errors: [`JSON parse error: ${e.message}`], warnings };
  }

  const chapters = {};
  const chapterMetadata = {};

  if (parsed && Array.isArray(parsed.chapters)) {
    for (const ch of parsed.chapters) {
      const chNum = Number(ch.chapter ?? ch.chapterNumber ?? ch.chapter_number);
      if (!chNum || Number.isNaN(chNum)) {
        warnings.push(`Chapter record missing chapter number: ${JSON.stringify(ch).slice(0, 60)}`);
        continue;
      }
      const list = ch.verses || ch.passages || [];
      chapters[chNum] = list.map((v) => normalizeVerse(v, chNum));
      chapterMetadata[chNum] = {
        sectionNumber: ch.sectionNumber !== undefined && ch.sectionNumber !== null ? Number(ch.sectionNumber) : null,
        localChapterNumber: ch.localChapterNumber !== undefined && ch.localChapterNumber !== null ? Number(ch.localChapterNumber) : null,
        title: ch.title || '',
        transliteratedTitle: ch.transliteratedTitle || '',
        sanskritTitle: ch.sanskritTitle || '',
        summary: ch.summary || '',
        colophonText: ch.colophonText || '',
      };
    }
    return { chapters, chapterMetadata, errors, warnings };
  }

  const flatItems = Array.isArray(parsed)
    ? parsed
    : parsed && Array.isArray(parsed.verses)
      ? parsed.verses
      : parsed && Array.isArray(parsed.passages)
        ? parsed.passages
        : null;

  if (flatItems) {
    for (const item of flatItems) {
      const chNum = Number(item.chapter ?? item.chapterNumber ?? item.chapter_number);
      if (!chNum || Number.isNaN(chNum)) {
        warnings.push('Item missing valid chapter number');
        continue;
      }
      if (!chapters[chNum]) chapters[chNum] = [];
      chapters[chNum].push(normalizeVerse(item, chNum));
    }
    return { chapters, chapterMetadata, errors, warnings };
  }

  errors.push('Unrecognized JSON structure. Expected { chapters: [...] }, { verses: [...] }, { passages: [...] }, or flat verse array.');
  return { chapters, chapterMetadata, errors, warnings };
}

module.exports = { extractFromJson };
