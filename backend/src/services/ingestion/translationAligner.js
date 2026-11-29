/**
 * translationAligner.js — Phase 2 Bhagavad Gita Ingestion (Task 6)
 *
 * Aligns standalone multilingual translations (English, Hindi, Telugu, Sanskrit
 * commentary/word-by-word) against canonical BG.CC.VVV identifiers without
 * duplicating or silently mutating published verses.
 *
 * Hard rules:
 *  - Separates Telugu-script Sanskrit (Passage.teluguScript) from Telugu translation.
 *  - Tracks independent translator, attribution, copyright, commercialUse, attribution, shareAlike.
 *  - Blocks machine-generated translations from ever entering PUBLISHED state.
 */
'use strict';

const { parseCanonicalReference } = require('./canonicalMapper');
const { computeTranslationChecksum, normalizeUnicodeNFC } = require('../../utils/sanskritValidator');
const { Passage, Translation } = require('../../models');

/**
 * Align and upsert standalone translation entries keyed by verse ref (`BG.02.047` or `2.47`).
 */
async function alignTranslationBatch({
  scriptureId,
  editionId,
  source,
  batch,
  entries = [],
}) {
  const stagedTranslationIds = [];
  const alignedRefs = [];
  const unmappedRefs = [];
  const warnings = [];

  for (const item of entries) {
    const parsedRef = parseCanonicalReference(item.canonicalVerseId || item.ref || `${item.chapter}.${item.verse}`);
    if (!parsedRef) {
      unmappedRefs.push(String(item.canonicalVerseId || item.ref || 'unknown'));
      continue;
    }

    // Look up matching Passage by canonicalVerseId (prefer batch editionId, fall back to scripture)
    const passage =
      (editionId
        ? await Passage.findOne({ scriptureId, editionId, canonicalVerseId: parsedRef.canonicalVerseId })
        : null) ||
      (await Passage.findOne({ scriptureId, canonicalVerseId: parsedRef.canonicalVerseId }));

    if (!passage) {
      unmappedRefs.push(parsedRef.canonicalVerseId);
      warnings.push(`No Passage found for ${parsedRef.canonicalVerseId}; skipping translation alignment.`);
      continue;
    }

    const cleanText = normalizeUnicodeNFC(item.translatedText || '');
    if (!cleanText) continue;

    const lang = item.language;
    if (!['en', 'hi', 'te', 'sa'].includes(lang)) {
      warnings.push(`${parsedRef.canonicalVerseId}: unsupported translation language '${lang}'`);
      continue;
    }

    const translator =
      item.isMachineGenerated
        ? 'Machine-Assisted Draft (Unverified)'
        : (item.translator || source?.editor || 'Attribution Pending');

    const checksum = computeTranslationChecksum(
      parsedRef.canonicalVerseId,
      lang,
      translator,
      cleanText
    );

    const existing = await Translation.findOne({
      passageId: passage._id,
      language: lang,
      contentChecksum: checksum,
    });

    if (existing) {
      alignedRefs.push(parsedRef.canonicalVerseId);
      continue;
    }

    const created = await Translation.create({
      passageId: passage._id,
      language: lang,
      translatedText: cleanText,
      translationType: item.translationType || (lang === 'sa' ? 'WordByWord' : 'Scholarly'),
      translator,
      attributionSource: item.attributionSource || source?.requiredAttributionText || source?.sourceTitle || 'Registered Source',
      publicationYear: item.publicationYear ?? source?.publicationYear ?? null,
      license: item.license || source?.license || 'Restricted / Pending',
      copyrightStatus:
        item.copyrightStatus ||
        (source?.copyrightStatus === 'PUBLIC_DOMAIN' || source?.copyrightStatus === 'OPEN_LICENSE' || source?.copyrightStatus === 'PERMISSION_GRANTED'
          ? source.copyrightStatus
          : 'PERMISSION_GRANTED'),
      spdxLicenseId: item.spdxLicenseId || source?.spdxLicenseId || 'NONE',
      commercialUseAllowed: item.commercialUseAllowed ?? Boolean(source?.commercialUseAllowed),
      attributionRequired: item.attributionRequired ?? Boolean(source?.attributionRequired ?? true),
      shareAlikeRequired: item.shareAlikeRequired ?? Boolean(source?.shareAlikeRequired),
      permissionDocumentRef: item.permissionDocumentRef || source?.permissionDocumentRef || '',
      canonicalVerseId: parsedRef.canonicalVerseId,
      canonicalSpanIds: Array.isArray(item.canonicalSpanIds) ? item.canonicalSpanIds : [],
      editionId: passage.editionId || editionId,
      sourceId: source?._id || null,
      ingestionBatchId: batch?._id || null,
      isMachineGenerated: Boolean(item.isMachineGenerated),
      contentChecksum: checksum,
      status: 'DRAFT', // Strictly DRAFT; never auto-published
      verificationStatus: 'PENDING_REVIEW',
    });

    stagedTranslationIds.push(created._id);
    alignedRefs.push(parsedRef.canonicalVerseId);
  }

  return { stagedTranslationIds, alignedRefs, unmappedRefs, warnings };
}

module.exports = { alignTranslationBatch };
