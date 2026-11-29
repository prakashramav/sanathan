/**
 * ingestMuktikaUpanishads.js
 *
 * Stages the remaining 95 Minor / Muktika Upanishads (#11 Brahma .. #108 Muktika)
 * alongside the 13 Principal Upanishads to complete all 108 Muktika Upanishads:
 *   - Sanskrit (sa): sa.wikisource.org (CC-BY-SA-4.0) — all 95 Upanishads
 *   - IAST & Telugu-script Sanskrit (teluguScript): deterministic 100% transliteration
 *   - English (en): K. Narayanasvami Aiyar (1914), Thirty Minor Upanishads (CC-PD-Mark) — 30 covered Upanishads
 *   - Hindi (hi) & Telugu prose (te): cleanly held at 0 rows (no verified pre-1929 PD / open-license sources available)
 *
 * Strictly NON-AUTO-PUBLISHING:
 *   - Never touches live `isha-upanishad` (`PUBLISHED`) or the 12 already-staged Principal Upanishads
 *   - New Scriptures & Editions stay `DRAFT` (`isDefault: false`)
 *   - Chapters, Passages (`Mantra`), and Translations enter `IN_REVIEW`
 *   - Submits 95 `IngestionBatch` (`REVIEW_SUBMITTED`) + 95 `ContentReview` (`PENDING`) records
 *
 * Usage:
 *   node scripts/ingestMuktikaUpanishads.js
 *   node scripts/ingestMuktikaUpanishads.js --replace
 *   node scripts/ingestMuktikaUpanishads.js --slugs=muktika-upanishad,kaivalya-upanishad --replace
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
const { MUKTIKA_95_CONFIGS } = require('./lib/muktikaCatalog');
const { parseMuktikaUpanishad } = require('./lib/muktikaParser');
const {
  parseSlugFilter,
  cleanupUnpublishedUpanishad,
  stageUpanishadBatch,
} = require('./lib/upanishadIngestHelper');

const PRINCIPAL_SLUGS = new Set([
  'isha-upanishad',
  'kena-upanishad',
  'katha-upanishad',
  'prashna-upanishad',
  'mundaka-upanishad',
  'mandukya-upanishad',
  'taittiriya-upanishad',
  'aitareya-upanishad',
  'chandogya-upanishad',
  'brihadaranyaka-upanishad',
  'shvetashvatara-upanishad',
  'kaushitaki-upanishad',
  'maitrayani-upanishad',
]);

async function main() {
  const slugFilter = parseSlugFilter();
  const replaceMode = process.argv.includes('--replace');

  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/sanatana_dharma');
  console.log('[Muktika 95 Upanishads] Connected to MongoDB.');

  try {
    const reviewer =
      (await User.findOne({ role: { $in: ['admin', 'superadmin', 'editor'] } }).sort({ createdAt: 1 })) ||
      (await User.findOne().sort({ createdAt: 1 }));
    if (!reviewer) throw new Error('No admin/editor User found in DB.');

    const upanishadCategory = await ScriptureCategory.findOne({ slug: 'upanishads' });
    if (!upanishadCategory) throw new Error('ScriptureCategory slug="upanishads" not found. Run seed.js first.');

    const saSource = await SourceRegistry.findOne({ sourceKey: 'sanskrit-wikisource-upanishads' });
    const enSource = await SourceRegistry.findOne({ sourceKey: 'narayanasvami-1914-thirty-minor-upanishads-en' });
    if (!saSource || !enSource) {
      throw new Error('Missing Muktika SourceRegistry entries. Run `node scripts/seedSourceRegistry.js` first.');
    }

    const summaryRows = [];
    let grandChapters = 0;
    let grandPassages = 0;
    let grandEn = 0;

    for (const cfg of MUKTIKA_95_CONFIGS) {
      if (slugFilter && !slugFilter.has(cfg.slug)) continue;
      if (PRINCIPAL_SLUGS.has(cfg.slug)) {
        throw new Error(`Principal Upanishad slug collision in Muktika catalog: ${cfg.slug}`);
      }

      let scripture = await Scripture.findOne({ slug: cfg.slug });
      if (!scripture) {
        scripture = await Scripture.create({
          title: cfg.title,
          transliteratedTitle: cfg.translit,
          sanskritTitle: cfg.sa,
          slug: cfg.slug,
          categoryId: upanishadCategory._id,
          description: `Muktika Canon #${cfg.num} (${cfg.group} Upanishad, ${cfg.veda}) — Sanskrit Shruti staged with IAST, Telugu-script Sanskrit${cfg.narayanasvami ? ', and K. Narayanasvami Aiyar (1914) Public Domain English translation' : ''}.`,
          traditionalAuthor: 'Vedic Seers (Shruti)',
          estimatedPeriod: 'Post-Vedic / Classical Upanishad',
          language: 'Sanskrit',
          structuralType: 'ChapterVerse',
          status: 'DRAFT',
          displayOrder: 100 + cfg.num,
          totalChapters: 0,
          totalPassages: 0,
        });
      }

      const hasEn = Boolean(cfg.narayanasvami);
      const editionName = hasEn
        ? `${cfg.title} — Canonical Edition (SA + Narayanasvami 1914 EN + TE-Script)`
        : `${cfg.title} — Canonical Sanskrit Edition (SA + IAST + TE-Script)`;

      let draftEdition = await Edition.findOne({ scriptureId: scripture._id, name: editionName });
      if (!draftEdition) {
        draftEdition = await Edition.create({
          scriptureId: scripture._id,
          name: editionName,
          editor: hasEn
            ? 'Sanskrit Wikisource / K. Narayanasvami Aiyar (1914)'
            : 'Sanskrit Wikisource (CC-BY-SA-4.0)',
          publisher: 'Sanatana Dharma Verified Canonical Digital Preservation Edition',
          publicationYear: hasEn ? 1914 : 2024,
          recension: `${cfg.veda} Recension (${cfg.group} Group)`,
          manuscriptBasis: hasEn
            ? 'sa.wikisource.org (CC-BY-SA-4.0) + K. Narayanasvami Aiyar 1914 Thirty Minor Upanishads (CC-PD-Mark)'
            : 'sa.wikisource.org (CC-BY-SA-4.0)',
          license: hasEn ? 'CC BY-SA 4.0 (Sanskrit) / CC-PD-Mark (EN Translation)' : 'CC BY-SA 4.0 (Sanskrit)',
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
        console.log(`  [Skip #${cfg.num} ${cfg.code}] Already ${existingBatch.status} (${existingBatch.batchCode})`);
        continue;
      }

      if (existingBatch?.status === 'APPROVED') {
        console.log(`  [Skip #${cfg.num} ${cfg.code}] Already APPROVED (${existingBatch.batchCode}) — preserved.`);
        continue;
      }

      await cleanupUnpublishedUpanishad(scripture._id, draftEdition._id, cfg.slug);

      const parsed = parseMuktikaUpanishad(cfg);
      const batchLabel = `${cfg.title} (#${cfg.num}, ${parsed.chapters.length} chapters, ${parsed.passageDocs.length} mantras, SA+${parsed.enSlices.length > 0 ? 'EN+' : ''}TE-Script)`;

      const row = await stageUpanishadBatch({
        cfg: {
          ...cfg,
          transliteratedTitle: cfg.translit,
        },
        scripture,
        draftEdition,
        parsed,
        batchLabel,
        saSource,
        enSource: parsed.enSlices.length > 0 ? enSource : null,
        enMeta: {
          translator: 'K. Narayanasvami Aiyar (1914)',
          checksumAuthor: 'K. Narayanasvami Aiyar',
          attributionSource:
            'narayanasvami-1914-thirty-minor-upanishads-en (Theosophical Publishing House / Adyar, 1914, CC-PD-Mark)',
          publicationYear: 1914,
          permissionDocumentRef: 'UPANISHADS_SOURCE_AND_LICENSE_REGISTER.md#2-english-sources-en',
        },
        reviewer,
        warnings: [
          ...(parsed.enSlices.length === 0
            ? [
                'English prose translation (en) held at 0: not included in K. Narayanasvami Aiyar (1914) Thirty Minor Upanishads; post-1929 translations excluded.',
              ]
            : []),
          'Hindi prose (hi) and Telugu prose (te) intentionally held at 0 pending verified Public Domain / CC-BY-SA sources; 100% IAST + Telugu-script Sanskrit (teluguScript) populated deterministically.',
        ],
      });

      grandChapters += row.chapters;
      grandPassages += row.mantras;
      grandEn += row.en;
      summaryRows.push({ num: cfg.num, ...row });
      console.log(`  [Staged #${String(cfg.num).padStart(3)} ${cfg.code.padEnd(5)}]`, JSON.stringify(row));
    }

    console.log('\n=== Muktika 95 Upanishads Staging Summary ===');
    console.log({
      upanishadsStaged: summaryRows.length,
      grandChapters,
      grandPassages,
      grandEn,
      englishUpanishadsCovered: summaryRows.filter((r) => r.en > 0).length,
      principalUpanishadsPreserved: 13,
      totalMuktikaUpanishadsCatalog: 13 + summaryRows.length,
    });
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('[Muktika 95 Upanishads ERROR]', err);
  process.exit(1);
});
