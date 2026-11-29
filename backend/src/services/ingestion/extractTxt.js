/**
 * extractTxt.js — Phase 2 Ingestion
 *
 * Extracts chapter metadata, colophons, and verse blocks from plain-text files
 * (including text-layer output from PDF extraction).
 */
'use strict';

const {
  detectChapterBoundaries,
  splitIntoVerseBlocks,
  extractColophon,
} = require('../../utils/sanskritValidator');

function extractFromTxt(bufferOrString, encoding = 'utf8', defaultTargetChapter = 1) {
  const errors = [];
  const warnings = [];
  const rawText = typeof bufferOrString === 'string'
    ? bufferOrString
    : bufferOrString.toString(encoding);

  const normalized = rawText.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!normalized) {
    errors.push('Plain text input is empty.');
    return { chapters: {}, chapterMetadata: {}, errors, warnings };
  }

  const boundaries = detectChapterBoundaries(normalized);
  const chapters = {};
  const chapterMetadata = {};

  if (!boundaries.length) {
    warnings.push(`No explicit chapter header found — mapping block to Chapter ${defaultTargetChapter}`);
    const verses = splitIntoVerseBlocks(normalized);
    chapters[defaultTargetChapter] = verses.map((v) => ({ ...v, chapterNumber: defaultTargetChapter }));
    chapterMetadata[defaultTargetChapter] = { colophonText: extractColophon(normalized) };
    return { chapters, chapterMetadata, errors, warnings };
  }

  for (let i = 0; i < boundaries.length; i++) {
    const start = boundaries[i].position;
    const end = i + 1 < boundaries.length ? boundaries[i + 1].position : normalized.length;
    const chapterText = normalized.slice(start, end).trim();
    const chNum = boundaries[i].chapterNumberHint;

    if (!chNum) {
      warnings.push(`Chapter boundary "${boundaries[i].matchedText}" missing numeric chapter hint`);
      continue;
    }

    const verses = splitIntoVerseBlocks(chapterText);
    chapters[chNum] = verses.map((v) => ({ ...v, chapterNumber: chNum }));
    chapterMetadata[chNum] = { colophonText: extractColophon(chapterText) };
  }

  return { chapters, chapterMetadata, errors, warnings };
}

module.exports = { extractFromTxt };
