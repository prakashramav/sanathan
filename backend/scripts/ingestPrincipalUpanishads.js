/**
 * ingestPrincipalUpanishads.js
 *
 * Stages the 12 additional Principal Upanishads alongside already-live `isha-upanishad`
 * (completing all 13 Principal Upanishads):
 *   - Sanskrit (sa): sa.wikisource.org (CC-BY-SA-4.0)
 *   - IAST & Telugu-script Sanskrit (teluguScript): deterministic transliteration
 *   - English (en): R. E. Hume (1921), The Thirteen Principal Upanishads (CC-PD-Mark)
 *   - Hindi (hi): Verified Pre-1929 Public Domain Archive OCR (Pt. Aryamuni 1922, Pt. Rajaram 1913–1924)
 *   - Telugu prose (te): cleanly held at 0 rows (proprietary/unattributed te.wikisource rejected)
 *   - Sanskrit Commentary (sa): Adi Shankaracharya Taittiriya Bhashya where embedded on sa.wikisource
 *
 * Strictly NON-AUTO-PUBLISHING:
 *   - Preserves live seeded `isha-upanishad` (`PUBLISHED`) completely untouched
 *   - New Scriptures & Editions stay `DRAFT` (`isDefault: false`)
 *   - Chapters, Passages (`Mantra`), Translations, and Commentaries enter `IN_REVIEW`
 *   - Submits 12 `IngestionBatch` (`REVIEW_SUBMITTED`) + 12 `ContentReview` (`PENDING`) records
 *
 * Usage:
 *   node scripts/ingestPrincipalUpanishads.js
 *   node scripts/ingestPrincipalUpanishads.js --replace
 *   node scripts/ingestPrincipalUpanishads.js --slugs=kena-upanishad,katha-upanishad --replace
 */
'use strict';

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const {
  User,
  ScriptureCategory,
  Scripture,
  Edition,
  SourceRegistry,
  IngestionBatch,
} = require('../src/models');
const { UPANISHAD_CONFIGS, parsePrincipalUpanishad } = require('./lib/upanishadParser');
const {
  parseSlugFilter,
  cleanupUnpublishedUpanishad,
  stageUpanishadBatch,
} = require('./lib/upanishadIngestHelper');

async function main() {
  const slugFilter = parseSlugFilter();
  const replaceMode = process.argv.includes('--replace');

  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/sanatana_dharma');
  console.log('[Principal Upanishads] Connected to MongoDB.');

  try {
    const reviewer =
      (await User.findOne({ role: { $in: ['admin', 'superadmin', 'editor'] } }).sort({ createdAt: 1 })) ||
      (await User.findOne().sort({ createdAt: 1 }));
    if (!reviewer) throw new Error('No admin/editor User found in DB.');

    const upanishadCategory = await ScriptureCategory.findOne({ slug: 'upanishads' });
    if (!upanishadCategory) throw new Error('ScriptureCategory slug="upanishads" not found. Run seed.js first.');

    const saSource = await SourceRegistry.findOne({ sourceKey: 'sanskrit-wikisource-upanishads' });
    const enSource = await SourceRegistry.findOne({ sourceKey: 'hume-1921-principal-upanishads-en' });
    if (!saSource || !enSource) {
      throw new Error('Missing Upanishad SourceRegistry entries. Run `node scripts/seedSourceRegistry.js` first.');
    }

    const hiSourceCache = new Map();
    async function getHiSource(sourceKey) {
      if (!sourceKey) return null;
      if (hiSourceCache.has(sourceKey)) return hiSourceCache.get(sourceKey);
      const doc = await SourceRegistry.findOne({ sourceKey });
      hiSourceCache.set(sourceKey, doc);
      return doc;
    }

    const summaryRows = [];
    let grandChapters = 0;
    let grandPassages = 0;
    let grandEn = 0;
    let grandHi = 0;
    let grandBhashya = 0;

    for (const cfg of UPANISHAD_CONFIGS) {
      if (slugFilter && !slugFilter.has(cfg.slug)) continue;

      // Never overwrite or touch already-live Isha Upanishad
      if (cfg.slug === 'isha-upanishad') continue;

      let scripture = await Scripture.findOne({ slug: cfg.slug });
      if (!scripture) {
        scripture = await Scripture.create({
          title: cfg.title,
          transliteratedTitle: cfg.transliteratedTitle,
          sanskritTitle: cfg.sanskritTitle,
          slug: cfg.slug,
          categoryId: upanishadCategory._id,
          description: cfg.description,
          traditionalAuthor: 'Vedic Seers (Shruti)',
          estimatedPeriod: cfg.period,
          language: 'Sanskrit',
          structuralType: 'ChapterVerse',
          status: 'DRAFT',
          displayOrder: cfg.displayOrder,
          totalChapters: 0,
          totalPassages: 0,
        });
      }

      const editionName = `${cfg.title} — Canonical Multilingual Edition (SA + Hume 1921 EN + Pre-1929 HI)`;
      let draftEdition = await Edition.findOne({ scriptureId: scripture._id, name: editionName });
      if (!draftEdition) {
        draftEdition = await Edition.create({
          scriptureId: scripture._id,
          name: editionName,
          editor: 'Sanskrit Wikisource / R. E. Hume (1921) / Pt. Aryamuni & Pt. Rajaram (1913–1924)',
          publisher: 'Sanatana Dharma Verified Canonical Digital Preservation Edition',
          publicationYear: 1921,
          recension: `${cfg.veda} Recension`,
          manuscriptBasis:
            'sa.wikisource.org (CC-BY-SA-4.0) + Hume 1921 Thirteen Principal Upanishads (CC-PD-Mark) + Pre-1929 Archive OCR',
          license: 'CC BY-SA 4.0 (Sanskrit) / CC-PD-Mark (EN/HI Translations)',
          copyrightStatus: 'OPEN_LICENSE',
          spdxLicenseId: 'CC-BY-SA-4.0',
          sourceUrl: 'https://sa.wikisource.org/wiki/उपनिषदः',
          numberingConvention: 'STANDARD',
          commercialUseAllowed: true,
          attributionRequired: true,
          shareAlikeRequired: true,
          verificationStatus: 'PENDING_REVIEW',
          isDefault: false,
          status: 'DRAFT',
        });
      }

      const existingBatch = await IngestionBatch.findOne({
        scriptureId: scripture._id,
        editionId: draftEdition._id,
        status: { $in: ['REVIEW_SUBMITTED', 'APPROVED'] },
      });

      if (existingBatch && !replaceMode) {
        console.log(`  [Skip ${cfg.code}] Already ${existingBatch.status} (${existingBatch.batchCode})`);
        continue;
      }

      if (existingBatch?.status === 'APPROVED') {
        console.log(`  [Skip ${cfg.code}] Already APPROVED (${existingBatch.batchCode}) — preserved.`);
        continue;
      }

      await cleanupUnpublishedUpanishad(scripture._id, draftEdition._id, cfg.slug);

      const parsed = parsePrincipalUpanishad(cfg);
      const hiSource = cfg.hiSource ? await getHiSource(cfg.hiSource.sourceKey) : null;
      const hiCount = cfg.hiSource && hiSource ? parsed.hiSlices.length : 0;

      const row = await stageUpanishadBatch({
        cfg,
        scripture,
        draftEdition,
        parsed,
        batchLabel: `${cfg.title} (${parsed.chapters.length} chapters, ${parsed.passageDocs.length} mantras, SA+EN+HI+TE-Script)`,
        saSource,
        enSource,
        enMeta: {
          translator: 'Robert Ernest Hume (1921)',
          checksumAuthor: 'Robert Ernest Hume',
          attributionSource: 'hume-1921-principal-upanishads-en (Oxford University Press, 1921, CC-PD-Mark)',
          publicationYear: 1921,
          permissionDocumentRef: 'UPANISHADS_SOURCE_AND_LICENSE_REGISTER.md#2-english-sources-en',
        },
        hiSource,
        hiSourceMeta: cfg.hiSource || null,
        reviewer,
        warnings: [
          ...(hiCount === 0
            ? ['No pre-1929 Public Domain Hindi source cached for this Upanishad; Hindi (hi) held at 0 pending licensed acquisition.']
            : ['Hindi translations are pre-1929 Public Domain Archive OCR drafts awaiting CMS proofreading.']),
          'Telugu prose translations (te) intentionally held at 0 pending verified Public Domain / CC-BY-SA source; 100% Telugu-script Sanskrit (teluguScript) populated deterministically.',
        ],
      });

      grandChapters += row.chapters;
      grandPassages += row.mantras;
      grandEn += row.en;
      grandHi += row.hi;
      grandBhashya += row.bhashya;
      summaryRows.push(row);
      console.log(`  [Staged ${cfg.code.padEnd(5)}]`, JSON.stringify(row));
    }

    console.log('\n=== Principal Upanishads Staging Summary ===');
    console.table(summaryRows);
    console.log({
      upanishadsStaged: summaryRows.length,
      grandChapters,
      grandPassages,
      grandEn,
      grandHi,
      grandBhashya,
      preservedLiveUpanishad: 'isha-upanishad (PUBLISHED, 1 chapter, 18 mantras)',
    });
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('[Principal Upanishads ERROR]', err);
  process.exit(1);
});
