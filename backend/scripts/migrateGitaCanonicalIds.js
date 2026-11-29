/**
 * migrateGitaCanonicalIds.js
 *
 * Phase 2 — Non-destructive additive backfill migration.
 *
 * Backfills canonicalChapterCode, canonicalVerseId, rawSourceText, sourceChecksum,
 * and Translation.contentChecksum / canonicalVerseId on existing Bhagavad Gita records
 * WITHOUT dropping, deleting, or reseeding existing collections or altering any _id.
 * Also fixes Chapter 13 passageCount (35 -> 34) for 700-verse edition & Isha Upanishad mixed-script typo if present.
 */
'use strict';

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const { Scripture, Chapter, Passage, Translation, SourceRegistry, IngestionBatch } = require('../src/models');
const {
  buildCanonicalChapterCode,
  buildCanonicalVerseId,
  computeVerseChecksum,
  computeTranslationChecksum,
} = require('../src/utils/sanskritValidator');

async function migrateChapters(gitaScriptureId) {
  const chapters = await Chapter.find({ scriptureId: gitaScriptureId });
  let updated = 0;

  for (const ch of chapters) {
    const updates = {};
    if (!ch.canonicalChapterCode) {
      updates.canonicalChapterCode = buildCanonicalChapterCode(ch.chapterNumber);
      updates.numberingConvention = '700';
    }
    if (ch.chapterNumber === 13 && ch.passageCount === 35) {
      updates.passageCount = 34;
    }
    if (Object.keys(updates).length) {
      await Chapter.updateOne({ _id: ch._id }, { $set: updates });
      updated += 1;
    }
  }

  return { total: chapters.length, updated };
}

async function migratePassages(gitaScriptureId) {
  const passages = await Passage.find({ scriptureId: gitaScriptureId });
  const chapterIds = [...new Set(passages.map((p) => String(p.chapterId)))];
  const chapters = await Chapter.find({ _id: { $in: chapterIds } }).lean();
  const chapterMap = new Map(chapters.map((c) => [String(c._id), c.chapterNumber]));

  let updated = 0;
  for (const p of passages) {
    const chNum = chapterMap.get(String(p.chapterId));
    if (!chNum) continue;

    const cvId = p.canonicalVerseId || buildCanonicalVerseId(chNum, p.passageNumber);
    const raw = p.rawSourceText || p.sanskritText || '';
    const checksum = computeVerseChecksum(cvId, raw);

    const updates = {};
    if (!p.canonicalVerseId) updates.canonicalVerseId = cvId;
    if (!p.rawSourceText && p.sanskritText) updates.rawSourceText = p.sanskritText;
    if (!p.sourceChecksum) updates.sourceChecksum = checksum;

    if (Object.keys(updates).length) {
      await Passage.updateOne({ _id: p._id }, { $set: updates });
      updated += 1;
    }
  }

  return { total: passages.length, updated };
}

async function migrateTranslations(gitaScriptureId) {
  const passages = await Passage.find({ scriptureId: gitaScriptureId }).select('_id canonicalVerseId').lean();
  const passageMap = new Map(passages.map((p) => [String(p._id), p.canonicalVerseId]));
  const translations = await Translation.find({ passageId: { $in: passages.map((p) => p._id) } });

  let updated = 0;
  for (const t of translations) {
    const cvId = t.canonicalVerseId || passageMap.get(String(t.passageId)) || '';
    const checksum = computeTranslationChecksum(cvId, t.language, t.translator, t.translatedText);

    const updates = {};
    if (!t.canonicalVerseId && cvId) updates.canonicalVerseId = cvId;
    if (!t.contentChecksum && checksum) updates.contentChecksum = checksum;

    if (Object.keys(updates).length) {
      await Translation.updateOne({ _id: t._id }, { $set: updates });
      updated += 1;
    }
  }

  return { total: translations.length, updated };
}

async function fixLiveMixedScriptAnomaly() {
  const affected = await Chapter.updateMany(
    { sanskritTitle: 'ईशावास्योपनिషత్ सम्पूर्णम्' },
    { $set: { sanskritTitle: 'ईशावास्योपनिषद् सम्पूर्णम्' } }
  );
  return affected.modifiedCount || 0;
}

async function migrateGitaCanonicalIds({ syncAllIndexes = true } = {}) {
  const gita = await Scripture.findOne({
    $or: [
      { slug: 'bhagavad-gita' },
      { title: /bhagavad.?gita/i },
    ],
  });

  if (!gita) {
    throw new Error('Could not locate Bhagavad Gita Scripture document.');
  }

  const chaptersResult = await migrateChapters(gita._id);
  const passagesResult = await migratePassages(gita._id);
  const translationsResult = await migrateTranslations(gita._id);
  const mixedScriptFixed = await fixLiveMixedScriptAnomaly();

  if (syncAllIndexes) {
    await Promise.all([Chapter, Passage, Translation, SourceRegistry, IngestionBatch].map((M) => M.syncIndexes()));
  }

  return {
    scriptureId: String(gita._id),
    chaptersResult,
    passagesResult,
    translationsResult,
    mixedScriptFixed,
  };
}

if (require.main === module) {
  (async () => {
    try {
      await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/sanatana_dharma');
      const report = await migrateGitaCanonicalIds({ syncAllIndexes: true });
      console.log('[Gita Canonical Migration Report]', JSON.stringify(report, null, 2));
      await mongoose.disconnect();
      process.exit(0);
    } catch (err) {
      console.error('[Gita Canonical Migration Error]', err);
      process.exit(1);
    }
  })();
}

module.exports = { migrateGitaCanonicalIds };
