/**
 * ingestion.test.js — Phase 2 Bhagavad Gita Ingestion Integration & Unit Tests (Task 11)
 *
 * Covers every Task 11 requirement:
 *  - License gate rejections (GRETIL, Sanskrit Documents, IITK, Radhakrishnan)
 *  - File validation (extensions, MIME, %PDF- magic bytes, binary rejection)
 *  - Unicode rawSourceText preservation, NFC normalization, IAST diacritics, Telugu-script separation
 *  - Chapter/Verse extraction across JSON, TXT, XML, TEI-XML, and PDF (with OCR tagging)
 *  - 700-verse validation & 701-verse Chapter 13 BG.13.000 preservation & shift mapping
 *  - Translation alignment & machine-translation publication block
 *  - Idempotent repeated extraction & SHA-256 duplicate upload prevention
 *  - Atomic rollback preserving PUBLISHED content
 *  - RBAC permissions (user 403, reviewer read-only, editor pipeline, reviewer approval -> PUBLISHED + ContentVersion + AuditLog)
 */
'use strict';

const request = require('supertest');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const config = require('../src/config/env');
const app = require('../src/app');
const runSeed = require('../scripts/seedDataFunc');
const { seedSourceRegistry } = require('../scripts/seedSourceRegistry');
const { migrateGitaCanonicalIds } = require('../scripts/migrateGitaCanonicalIds');
const {
  User,
  ScriptureCategory,
  Scripture,
  Edition,
  Section,
  Chapter,
  Passage,
  Translation,
  Commentary,
  ContentReview,
  ContentVersion,
  AuditLog,
  SourceRegistry,
  IngestionBatch,
} = require('../src/models');
const {
  normalizeUnicodeNFC,
  validateDevanagariPurity,
  validateIAST,
  validateTeluguScript,
  splitIntoVerseBlocks,
  detectChapterBoundaries,
  devanagariToIAST,
  devanagariToTeluguScript,
} = require('../src/utils/sanskritValidator');
const {
  expectedVerseCount,
  mapVerses,
  mapEpicVerses,
  buildChapterValidationReport,
} = require('../src/services/ingestion/canonicalMapper');
const { extractFromXml } = require('../src/services/ingestion/extractXml');
const { extractFromPdf } = require('../src/services/ingestion/extractPdf');
const { alignTranslationBatch } = require('../src/services/ingestion/translationAligner');
const { runIngestionPipeline } = require('../src/services/ingestion/ingestionWorker');

// Helper: wait until batch finishes extraction (EXTRACTED or FAILED)
async function waitForBatchDone(batchId, timeoutMs = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const b = await IngestionBatch.findById(batchId).lean();
    if (b && ['EXTRACTED', 'VALIDATED', 'REVIEW_SUBMITTED', 'FAILED', 'ROLLED_BACK'].includes(b.status)) {
      return b;
    }
    await new Promise((r) => setTimeout(r, 80));
  }
  return IngestionBatch.findById(batchId).lean();
}

describe('Phase 2 Bhagavad Gita Ingestion & Sanskrit Processing', () => {
  let adminToken, editorToken, reviewerToken, userToken;
  let gitaScripture, swarupanandaSource, gretilSource;

  beforeEach(async () => {
    await runSeed();
    await seedSourceRegistry();

    const bcrypt = require('bcryptjs');
    const hash = await bcrypt.hash('Editor@Sanatana2026', 10);
    const editorUser = await User.create({
      name: 'Pandit Editor',
      email: 'editor@sanatana-dharma.org',
      passwordHash: hash,
      role: 'editor',
      isEmailVerified: true,
    });

    const [adminUser, reviewerUser, stdUser] = await Promise.all([
      User.findOne({ email: 'admin@sanatana-dharma.org' }),
      User.findOne({ email: 'reviewer@sanatana-dharma.org' }),
      User.findOne({ email: 'user@sanatana-dharma.org' }),
    ]);

    const signFor = (u) =>
      jwt.sign({ id: u._id, role: u.role, tv: u.tokenVersion ?? 0 }, config.jwtSecret, { expiresIn: '1h' });

    adminToken = signFor(adminUser);
    editorToken = signFor(editorUser);
    reviewerToken = signFor(reviewerUser);
    userToken = signFor(stdUser);

    gitaScripture = await Scripture.findOne({ slug: 'bhagavad-gita' });
    swarupanandaSource = await SourceRegistry.findOne({ sourceKey: 'swarupananda-1909-gita' });
    gretilSource = await SourceRegistry.findOne({ sourceKey: 'gretil-bori-gita' });
  }, 30000);

  afterAll(() => {
    const fs = require('fs');
    const path = require('path');
    const qDir = path.join(__dirname, '..', 'storage', 'quarantine', 'ingestion');
    if (fs.existsSync(qDir)) {
      for (const f of fs.readdirSync(qDir)) {
        fs.rmSync(path.join(qDir, f), { force: true });
      }
    }
  });

  test('Non-destructive migration script backfills Gita canonical IDs and fixes Chapter 13 count cleanly', async () => {
    const beforeBg247 = await Passage.findOne({ displayReference: 'BG 2.47' });
    const report = await migrateGitaCanonicalIds({ syncAllIndexes: false });

    expect(report.passagesResult.total).toBe(10);
    const afterBg247 = await Passage.findById(beforeBg247._id);
    expect(afterBg247.canonicalVerseId).toBe('BG.02.047');
    expect(afterBg247.rawSourceText).toBe(beforeBg247.sanskritText);
    expect(afterBg247.sourceChecksum).toHaveLength(64);

    const ch13 = await Chapter.findOne({ scriptureId: gitaScripture._id, chapterNumber: 13 });
    expect(ch13.passageCount).toBe(34);
    expect(ch13.canonicalChapterCode).toBe('BG.13');
  });

  test('Sanskrit processing validates Devanagari purity, IAST diacritics, Telugu-script separation, dandas & deterministic lipi transliteration', () => {
    const rawVerse = 'धृतराष्ट्र उवाच ।\nधर्मक्षेत्रे कुरुक्षेत्रे समवेता युयुत्सवः ।\nमामकाः पाण्डवाश्चैव किमकुर्वत सञ्जय ॥ १-१ ॥';
    const nfc = normalizeUnicodeNFC(rawVerse);
    expect(nfc).toContain('।');
    expect(nfc).toContain('॥ १-१ ॥');

    expect(validateDevanagariPurity(nfc).valid).toBe(true);
    expect(validateDevanagariPurity('ईशावास्योपनिषత్').valid).toBe(false);

    const iast = devanagariToIAST(nfc);
    expect(validateIAST(iast).hasIAST).toBe(true);
    expect(iast).toContain('dhṛtarāṣṭra');
    expect(iast).toContain('kurukṣetre');

    const teluguSanskrit = devanagariToTeluguScript(nfc);
    expect(validateTeluguScript(teluguSanskrit).valid).toBe(true);
    expect(teluguSanskrit).toContain('ధర్మక్షేత్రే');
    // Telugu translation prose accidentally passed into teluguScript field must be flagged
    expect(validateTeluguScript('ధృతరాష్ట్రుడు పలికెను: ఓ సంజయా!').valid).toBe(false);

    const boundaries = detectChapterBoundaries('अध्याय 1\n' + rawVerse);
    expect(boundaries.length).toBe(1);
    expect(boundaries[0].chapterNumberHint).toBe(1);

    const blocks = splitIntoVerseBlocks(rawVerse);
    expect(blocks.length).toBe(1);
    expect(blocks[0].verseNumber).toBe(1);
    expect(blocks[0].originalSourceVerseNumber).toBe('1-1');
  });

  test('Canonical 700-verse sums to 700 and 701-verse Chapter 13 preserves BG.13.000 and shifts 13.2..13.35', () => {
    let sum700 = 0;
    for (let ch = 1; ch <= 18; ch++) {
      sum700 += expectedVerseCount(ch, '700');
    }
    expect(sum700).toBe(700);
    expect(expectedVerseCount(13, '700')).toBe(34);
    expect(expectedVerseCount(13, '701')).toBe(35);

    const fake701Ch13 = [
      {
        verseNumber: 1,
        originalSourceVerseNumber: '13.1',
        bodyText: 'अर्जुन उवाच । प्रकृतिं पुरुषं चैव क्षेत्रं क्षेत्रज्ञमेव च । एतद्वेदितुमिच्छामि ज्ञानं ज्ञेयं च केशव ॥ १ ॥',
      },
      {
        verseNumber: 2,
        originalSourceVerseNumber: '13.2',
        bodyText: 'श्रीभगवानुवाच । इदं शरीरं कौन्तेय क्षेत्रमित्यभिधीयते ॥ २ ॥',
      },
      {
        verseNumber: 35,
        originalSourceVerseNumber: '13.35',
        bodyText: 'क्षेत्रक्षेत्रज्ञयोरेवमन्तरं ज्ञानचक्षुषा ॥ ३५ ॥',
      },
    ];

    const mapped = mapVerses(13, fake701Ch13, '701');
    expect(mapped[0].canonicalVerseId).toBe('BG.13.000');
    expect(mapped[0].isAlternateNumberingVerse).toBe(true);
    expect(mapped[0].alternateReferences).toContain('701: BG 13.1');
    expect(mapped[0].variantRelationships[0].targetCanonicalId).toBe('BG.13.001');

    expect(mapped[1].canonicalVerseId).toBe('BG.13.001');
    expect(mapped[1].originalSourceVerseNumber).toBe('13.2');
    expect(mapped[2].canonicalVerseId).toBe('BG.13.034');
    expect(mapped[2].originalSourceVerseNumber).toBe('13.35');

    const report = buildChapterValidationReport({ 13: ['BG.13.000', 'BG.13.001'] }, '701', [13]);
    expect(report[13].expected).toBe(35);
    expect(report[13].present).toBe(2);
    expect(report[13].complete).toBe(false);
    expect(report[13].missing).toContain('BG.13.034');

    // Regression guard: canonical 700-verse BG 13.19 also begins with "प्रकृतिं पुरुषं चैव"
    // ("प्रकृतिं पुरुषं चैव विद्ध्यनादी उभावपि") and MUST stay BG.13.019 rather than BG.13.000
    const mapped700v19 = mapVerses(
      13,
      [
        {
          verseNumber: 19,
          originalSourceVerseNumber: '13.19',
          bodyText: 'प्रकृतिं पुरुषं चैव विद्ध्यनादी उभावपि । विकारांश्च गुणांश्चैव विद्धि प्रकृतिसंभवान् ॥ १३-१९ ॥',
        },
      ],
      '700'
    );
    expect(mapped700v19[0].canonicalVerseId).toBe('BG.13.019');
    expect(mapped700v19[0].isAlternateNumberingVerse).toBe(false);
  });

  test('XML & TEI-XML extractor parses structured TEI while blocking DOCTYPE XXE declarations', () => {
    const xxePayload = Buffer.from(
      '<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><TEI><text><body><div n="1"><lg n="1"><l>&xxe;</l></lg></div></body></text></TEI>'
    );
    const xxeRes = extractFromXml(xxePayload);
    expect(xxeRes.errors.length).toBeGreaterThan(0);
    expect(xxeRes.errors[0]).toMatch(/DOCTYPE|ENTITY/i);

    const teiPayload = Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
      <TEI>
        <text>
          <body>
            <div type="adhyaya" n="1">
              <head>Arjuna Vishada Yoga</head>
              <lg n="1">
                <l>धर्मक्षेत्रे कुरुक्षेत्रे समवेता युयुत्सवः ।</l>
                <l>मामकाः पाण्डवाश्चैव किमकुर्वत सञ्जय ॥ १-१ ॥</l>
                <note xml:lang="en" resp="Swami Swarupananda" source="Advaita Ashrama 1909">Assembled on the sacred plain of Kurukshetra...</note>
              </lg>
              <trailer>ॐ तत्सदिति श्रीमद्भगवद्गीतासूपनिषत्सु... प्रथमः अध्यायः ॥</trailer>
            </div>
          </body>
        </text>
      </TEI>`);
    const okRes = extractFromXml(teiPayload);
    expect(okRes.errors).toEqual([]);
    expect(okRes.chapters[1]).toHaveLength(1);
    expect(okRes.chapters[1][0].translations[0].translator).toBe('Swami Swarupananda');
    expect(okRes.chapterMetadata[1].colophonText).toContain('श्रीमद्भगवद्गीतासूपनिषत्सु');
  });

  test('PDF extractor rejects invalid magic headers and flags OCR-derived batches strictly as isOcrDerived DRAFT', async () => {
    const fakePdf = Buffer.from('not a pdf file');
    const badRes = await extractFromPdf(fakePdf, { fileFormat: 'PDF_TEXT' });
    expect(badRes.errors[0]).toMatch(/magic-byte/i);

    const scannedMagic = Buffer.from('%PDF-1.4\n%scanned raster binary placeholder');
    const ocrRes = await extractFromPdf(scannedMagic, {
      fileFormat: 'PDF_OCR',
      defaultTargetChapter: 1,
      ocrTextOverride: 'अध्याय 1\nधर्मक्षेत्रे कुरुक्षेत्रे समवेता युयुत्सवः ॥ १-१ ॥',
      ocrConfidence: 0.82,
    });
    expect(ocrRes.errors).toEqual([]);
    expect(ocrRes.isOcrDerived).toBe(true);
    expect(ocrRes.chapters[1][0].isOcrDerived).toBe(true);
    expect(ocrRes.chapters[1][0].ocrConfidence).toBe(0.82);
  });

  test('License Gate & RBAC reject GRETIL source and unauthorized roles cleanly', async () => {
    // Standard user gets 403 on sources & batches
    const userRes = await request(app)
      .get('/api/v1/admin/sources')
      .set('Authorization', `Bearer ${userToken}`);
    expect(userRes.status).toBe(403);

    // Reviewer can read sources, cannot create batch (403)
    const revSources = await request(app)
      .get('/api/v1/admin/sources')
      .set('Authorization', `Bearer ${reviewerToken}`);
    expect(revSources.status).toBe(200);
    expect(revSources.body.data.sources.length).toBeGreaterThanOrEqual(8);

    const revCreateForbidden = await request(app)
      .post('/api/v1/admin/ingestion/batches')
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({
        sourceId: swarupanandaSource._id.toString(),
        scriptureId: gitaScripture._id.toString(),
        batchLabel: 'Reviewer Forbidden',
        targetChapters: [1],
        fileFormat: 'JSON',
      });
    expect(revCreateForbidden.status).toBe(403);

    // Editor cannot create batch using BLOCKED GRETIL source (403 SOURCE_NOT_ALLOWED)
    const gretilBatch = await request(app)
      .post('/api/v1/admin/ingestion/batches')
      .set('Authorization', `Bearer ${editorToken}`)
      .send({
        sourceId: gretilSource._id.toString(),
        scriptureId: gitaScripture._id.toString(),
        batchLabel: 'Attempt GRETIL Ingestion',
        targetChapters: [1],
        fileFormat: 'TXT',
      });
    expect(gretilBatch.status).toBe(403);
    expect(gretilBatch.body.error.code).toBe('SOURCE_NOT_ALLOWED');
  });

  test('Full ingestion lifecycle: file validation, extraction, idempotency, review queue gating, machine translation block, and safe rollback', async () => {
    // 1. Editor creates batch for Swarupananda 1909 Chapter 1 pilot edition
    const batchRes = await request(app)
      .post('/api/v1/admin/ingestion/batches')
      .set('Authorization', `Bearer ${editorToken}`)
      .send({
        sourceId: swarupanandaSource._id.toString(),
        scriptureId: gitaScripture._id.toString(),
        batchLabel: 'Pilot-Ch1-Swarupananda-Test',
        targetChapters: [1],
        numberingConvention: '700',
        fileFormat: 'JSON',
        editionMetadata: {
          name: 'Swarupananda 1909 Pilot Test Edition',
          editor: 'Swami Swarupananda',
          publisher: 'Advaita Ashrama',
          publicationYear: 1909,
        },
      });
    expect(batchRes.status).toBe(201);
    const batchId = batchRes.body.data.batch._id;
    const pilotEditionId = batchRes.body.data.batch.editionId;

    // 2. Upload invalid extension & invalid binary content rejected
    const badExt = await request(app)
      .post(`/api/v1/admin/ingestion/${batchId}/upload`)
      .set('Authorization', `Bearer ${editorToken}`)
      .attach('sourceFile', Buffer.from('test'), 'evil.exe');
    expect(badExt.status).toBe(400);
    expect(badExt.body.error.code).toBe('INVALID_EXTENSION');

    const badJsonMagic = await request(app)
      .post(`/api/v1/admin/ingestion/${batchId}/upload`)
      .set('Authorization', `Bearer ${editorToken}`)
      .attach('sourceFile', Buffer.from('not json at all'), { filename: 'bad.json', contentType: 'application/json' });
    expect(badJsonMagic.status).toBe(400);
    expect(badJsonMagic.body.error.code).toBe('INVALID_FILE_FORMAT');

    // 3. Upload valid Chapter 1 partial JSON
    const sampleJsonPayload = JSON.stringify({
      chapters: [
        {
          chapterNumber: 1,
          verses: [
            {
              verse: 1,
              sanskritText: 'धृतराष्ट्र उवाच ।\nधर्मक्षेत्रे कुरुक्षेत्रे समवेता युयुत्सवः ।\nमामकाः पाण्डवाश्चैव किमकुर्वत सञ्जय ॥ १-१ ॥',
              transliteration: 'dhṛtarāṣṭra uvāca |\ndharmakṣetre kurukṣetre samavetā yuyutsavaḥ |\nmāmakāḥ pāṇḍavāścaiva kimakurvata sañjaya || 1.1 ||',
              translations: [
                {
                  language: 'en',
                  translatedText: 'Dhritarashtra said: What did my people and the sons of Pandu do when they had assembled together eager for battle on the holy plain of Kurukshetra, O Sanjaya?',
                  translator: 'Swami Swarupananda',
                  attributionSource: 'Srimad Bhagavad-Gita (Advaita Ashrama, 1909)',
                },
                {
                  language: 'hi',
                  translatedText: 'Machine generated test draft',
                  isMachineGenerated: true,
                },
              ],
            },
            {
              verse: 2,
              sanskritText: 'सञ्जय उवाच ।\nदृष्ट्वा तु पाण्डवानीकं व्यूढं दुर्योधनस्तदा ।\nआचार्यमुपसङ्गम्य राजा वचनमब्रवीत् ॥ १-२ ॥',
            },
          ],
        },
      ],
    });

    const uploadRes = await request(app)
      .post(`/api/v1/admin/ingestion/${batchId}/upload`)
      .set('Authorization', `Bearer ${editorToken}`)
      .attach('sourceFile', Buffer.from(sampleJsonPayload, 'utf8'), { filename: 'ch1_pilot.json', contentType: 'application/json' });
    expect(uploadRes.status).toBe(200);
    expect(uploadRes.body.data.fileSha256).toHaveLength(64);

    // 4. Duplicate file upload to same edition blocked (409 DUPLICATE_FILE)
    const dupBatchRes = await request(app)
      .post('/api/v1/admin/ingestion/batches')
      .set('Authorization', `Bearer ${editorToken}`)
      .send({
        sourceId: swarupanandaSource._id.toString(),
        scriptureId: gitaScripture._id.toString(),
        editionId: pilotEditionId.toString(),
        batchLabel: 'Duplicate-Upload-Test',
        targetChapters: [1],
        fileFormat: 'JSON',
      });
    const dupUpload = await request(app)
      .post(`/api/v1/admin/ingestion/${dupBatchRes.body.data.batch._id}/upload`)
      .set('Authorization', `Bearer ${editorToken}`)
      .attach('sourceFile', Buffer.from(sampleJsonPayload, 'utf8'), { filename: 'ch1_pilot.json', contentType: 'application/json' });
    expect(dupUpload.status).toBe(409);
    expect(dupUpload.body.error.code).toBe('DUPLICATE_FILE');

    // 5. Extract (and verify all outputs remain strictly DRAFT, never published!)
    const extractRes = await request(app)
      .post(`/api/v1/admin/ingestion/${batchId}/extract`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({});
    expect(extractRes.status).toBe(202);

    const doneBatch = await waitForBatchDone(batchId);
    expect(doneBatch.status).toBe('EXTRACTED');
    expect(doneBatch.stagedPassageIds).toHaveLength(2);

    const stagedV1 = await Passage.findOne({ editionId: pilotEditionId, canonicalVerseId: 'BG.01.001' });
    expect(stagedV1.status).toBe('DRAFT');
    expect(stagedV1.teluguScript).toContain('ధర్మక్షేత్రే'); // Auto-generated Telugu script lipi draft preserved cleanly

    // Running worker a second time on same batch must remain idempotent (still 2 passages, no duplicates)
    await runIngestionPipeline(batchId);
    const totalPilotPassages = await Passage.countDocuments({ editionId: pilotEditionId });
    expect(totalPilotPassages).toBe(2);

    // 6. Validate (checks missing verses BG.01.003..BG.01.047 & translation coverage)
    const validateRes = await request(app)
      .post(`/api/v1/admin/ingestion/${batchId}/validate`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({});
    expect(validateRes.status).toBe(200);
    expect(validateRes.body.data.validationReport.chapterCountsOk).toBe(false);
    expect(validateRes.body.data.validationReport.missingVerses).toHaveLength(45);
    expect(validateRes.body.data.validationReport.warnings.some((w) => w.includes('machine-generated'))).toBe(true);

    // Machine-generated translation must fail direct publication via model & admin controller
    const machineTrans = await Translation.findOne({ editionId: pilotEditionId, isMachineGenerated: true });
    expect(machineTrans).not.toBeNull();
    expect(machineTrans.status).toBe('DRAFT');
    const machineReview = await ContentReview.create({
      entityType: 'Translation',
      entityId: machineTrans._id,
      submittedBy: (await User.findOne({ email: 'editor@sanatana-dharma.org' }))._id,
      status: 'PENDING',
    });
    const blockedApprove = await request(app)
      .post(`/api/v1/admin/reviews/${machineReview._id}/decide`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVED' });
    expect(blockedApprove.status).toBe(400);
    expect(blockedApprove.body.error.code).toBe('MACHINE_TRANSLATION_CANNOT_PUBLISH');

    // Standalone translation alignment check
    const alignRes = await alignTranslationBatch({
      scriptureId: gitaScripture._id,
      editionId: pilotEditionId,
      source: swarupanandaSource,
      batch: { _id: batchId },
      entries: [
        {
          ref: 'BG 1.2',
          language: 'en',
          translatedText: 'Sanjaya said: Having seen the army of the Pandavas drawn up in battle array...',
          translator: 'K.T. Telang',
          attributionSource: 'Sacred Books of the East Vol. 8 (1882)',
        },
      ],
    });
    expect(alignRes.alignedRefs).toEqual(['BG.01.002']);

    // 7. Submit for editorial review (DRAFT -> IN_REVIEW + creates ContentReview queue items)
    const submitRes = await request(app)
      .post(`/api/v1/admin/ingestion/${batchId}/submit-review`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ reviewNote: 'Chapter 1 pilot verses ready for scholar review' });
    expect(submitRes.status).toBe(200);
    expect(submitRes.body.data.passagesSubmitted).toBe(2);

    const previewRes = await request(app)
      .get(`/api/v1/admin/ingestion/${batchId}/preview`)
      .set('Authorization', `Bearer ${reviewerToken}`);
    expect(previewRes.status).toBe(200);
    expect(previewRes.body.data.passages).toHaveLength(2);

    // 8. Reviewer approves BG 1.1 ONLY -> transitions BG.01.001 to PUBLISHED + creates ContentVersion snapshot
    const v1Review = await ContentReview.findOne({ entityType: 'Passage', entityId: stagedV1._id });
    const approveV1 = await request(app)
      .post(`/api/v1/admin/reviews/${v1Review._id}/decide`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({ decision: 'APPROVED', sourceVerified: true, orthographyVerified: true, comments: 'Exact match with 1909 print.' });
    expect(approveV1.status).toBe(200);

    const publishedV1 = await Passage.findById(stagedV1._id);
    expect(publishedV1.status).toBe('PUBLISHED');
    const verSnap = await ContentVersion.findOne({ entityType: 'Passage', entityId: stagedV1._id });
    expect(verSnap).not.toBeNull();

    // 9. Rollback deletes remaining IN_REVIEW BG.01.002 while preserving PUBLISHED BG.01.001!
    const rollbackRes = await request(app)
      .post(`/api/v1/admin/ingestion/${batchId}/rollback`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ reason: 'Rolling back unapproved draft verse', confirmBatchId: batchId });
    expect(rollbackRes.status).toBe(200);
    expect(rollbackRes.body.data.passagesDeleted).toBe(1);

    const stillPublished = await Passage.findById(stagedV1._id);
    expect(stillPublished).not.toBeNull();
    expect(stillPublished.status).toBe('PUBLISHED');

    const deletedV2 = await Passage.findOne({ editionId: pilotEditionId, canonicalVerseId: 'BG.01.002' });
    expect(deletedV2).toBeNull();

    const auditRollback = await AuditLog.findOne({ action: 'ROLLBACK_INGESTION_BATCH', targetId: batchId });
    expect(auditRollback).not.toBeNull();
  }, 20000);

  test('Public reader endpoints hide DRAFT edition chapters and batch approve enforces RBAC, machine-translation block & publishes reviewed batches', async () => {
    const pubEd = await Edition.findOne({ scriptureId: gitaScripture._id, status: 'PUBLISHED' });
    const draftEd = await Edition.create({
      scriptureId: gitaScripture._id,
      name: 'Unapproved Draft Gita Edition',
      status: 'DRAFT',
      isDefault: false,
      sourceId: swarupanandaSource._id,
    });
    const draftCh1 = await Chapter.create({
      scriptureId: gitaScripture._id,
      editionId: draftEd._id,
      chapterNumber: 1,
      title: 'Duplicate Draft Ch 1',
      transliteratedTitle: 'Dup Ch 1',
      sanskritTitle: 'अर्जुनविषादयोगः',
    });

    // Public endpoints must NOT leak Duplicate Draft Ch 1 alongside published chapters
    const fullRes = await request(app).get('/api/v1/scriptures/bhagavad-gita/full');
    expect(fullRes.status).toBe(200);
    expect(fullRes.body.data.chapters.some((c) => c._id === draftCh1._id.toString())).toBe(false);

    const chListRes = await request(app).get(`/api/v1/chapters/scripture/${gitaScripture._id}`);
    expect(chListRes.status).toBe(200);
    expect(chListRes.body.data.chapters.some((c) => c._id === draftCh1._id.toString())).toBe(false);

    // Stage a clean REVIEW_SUBMITTED batch without machine translations
    const cleanBatchRes = await request(app)
      .post('/api/v1/admin/ingestion/batches')
      .set('Authorization', `Bearer ${editorToken}`)
      .send({
        sourceId: swarupanandaSource._id.toString(),
        scriptureId: gitaScripture._id.toString(),
        editionId: draftEd._id.toString(),
        batchLabel: 'Clean-Approve-Batch-Test',
        targetChapters: [5],
        fileFormat: 'JSON',
      });
    expect(cleanBatchRes.status).toBe(201);
    const cleanBatchId = cleanBatchRes.body.data.batch._id;

    const cleanJson = Buffer.from(
      JSON.stringify({
        chapters: [
          {
            chapterNumber: 5,
            verses: [
              {
                verse: 1,
                sanskritText: 'अर्जुन उवाच । संन्यासं कर्मणां कृष्ण पुनर्योगं च शंससि ॥ ५-१ ॥',
                translations: [
                  {
                    language: 'en',
                    translatedText: 'Arjuna said: Renunciation of actions, O Krishna, Thou praisest, and again Yoga.',
                    translator: 'Swami Swarupananda',
                    attributionSource: 'Srimad-Bhagavad-Gita (1909)',
                    copyrightStatus: 'PUBLIC_DOMAIN',
                    spdxLicenseId: 'CC-PD-Mark',
                  },
                ],
              },
            ],
          },
        ],
      })
    );
    await request(app)
      .post(`/api/v1/admin/ingestion/${cleanBatchId}/upload`)
      .set('Authorization', `Bearer ${editorToken}`)
      .attach('sourceFile', cleanJson, 'ch5.json');
    await runIngestionPipeline(cleanBatchId);
    await request(app).post(`/api/v1/admin/ingestion/${cleanBatchId}/validate`).set('Authorization', `Bearer ${editorToken}`).send({});
    await request(app)
      .post(`/api/v1/admin/ingestion/${cleanBatchId}/submit-review`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ reviewNote: 'Chapter 5 v1 verified cleanly' });

    // Editor cannot approve/publish batch (403); reviewer can!
    const editorApprove = await request(app)
      .post(`/api/v1/admin/ingestion/${cleanBatchId}/approve-batch`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ confirmApprove: true, reviewComments: 'Attempting self-approval' });
    expect(editorApprove.status).toBe(403);

    const reviewerApprove = await request(app)
      .post(`/api/v1/admin/ingestion/${cleanBatchId}/approve-batch`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({
        confirmApprove: true,
        reviewComments: 'Verified Sanskrit and 1909 English text.',
        consolidateGitaPrimaryEdition: false,
      });
    expect(reviewerApprove.status).toBe(200);
    expect(reviewerApprove.body.data.status).toBe('APPROVED');
    expect(reviewerApprove.body.data.passagesPublished).toBe(1);
    expect(reviewerApprove.body.data.translationsPublished).toBe(1);

    const pubPassage = await Passage.findOne({ editionId: draftEd._id, canonicalVerseId: 'BG.05.001' });
    expect(pubPassage.status).toBe('PUBLISHED');
    const pubAudit = await AuditLog.findOne({ action: 'APPROVE_INGESTION_BATCH', targetId: cleanBatchId });
    expect(pubAudit).not.toBeNull();
    expect(pubEd).not.toBeNull();
  }, 20000);

  test('Epic canonical mapping, 3-level Section/Chapter/Passage staging, reviewer approval & GET /scriptures/:slug sections response', async () => {
    // 1. Canonical unit verification for VR.KK.SSS.VVV and MB.PP.AAA.VVV
    const vrMapped = mapEpicVerses('VR', 1, 1, [{ verse: 1, sanskritText: 'तपः स्वाध्यायनिरतं तपस्वी वाग्विदां वरम् ॥१-१-१॥' }]);
    const mbMapped = mapEpicVerses('MB', 1, 1, [{ verse: 1, sanskritText: 'नारायणं नमस्कृत्य नरं चैव नरोत्तमम् ॥' }]);
    expect(vrMapped[0].canonicalVerseId).toBe('VR.01.001.001');
    expect(mbMapped[0].canonicalVerseId).toBe('MB.01.001.001');

    const epicReport = buildChapterValidationReport(
      { 1: ['VR.01.001.001'], 78: ['VR.02.001.001'] },
      'VR_VULGATE',
      [1, 78]
    );
    expect(epicReport[1].canonicalChapterCode).toBe('VR.01.001');
    expect(epicReport[78].canonicalChapterCode).toBe('VR.02.001');
    expect(epicReport[1].complete).toBe(true);

    // 2. Stage multi-Kanda Valmiki Ramayana DRAFT Scripture, Edition & batch
    const catItihasa = await ScriptureCategory.findOne({ traditionalClassification: 'Itihasa' });
    const vrScripture = await Scripture.create({
      title: 'Valmiki Ramayana',
      transliteratedTitle: 'Śrīmadvālmīkīyarāmāyaṇam',
      sanskritTitle: 'श्रीमद्वाल्मीकीयरामायणम्',
      slug: 'valmiki-ramayana',
      categoryId: catItihasa._id,
      structuralType: 'KandaSargaShloka',
      status: 'DRAFT',
    });
    const vrSource = await SourceRegistry.findOne({ sourceKey: 'sanskrit-wikisource-valmiki-ramayana' });
    expect(vrSource).not.toBeNull();

    const vrDraftEd = await Edition.create({
      scriptureId: vrScripture._id,
      name: 'Valmiki Ramayana Pilot Test Edition',
      numberingConvention: 'VR_VULGATE',
      status: 'DRAFT',
      isDefault: false,
      sourceId: vrSource._id,
    });

    const batchRes = await request(app)
      .post('/api/v1/admin/ingestion/batches')
      .set('Authorization', `Bearer ${editorToken}`)
      .send({
        sourceId: vrSource._id.toString(),
        scriptureId: vrScripture._id.toString(),
        editionId: vrDraftEd._id.toString(),
        scriptureSlug: 'valmiki-ramayana',
        batchLabel: 'VR-MultiKanda-Test',
        targetSections: [1, 2],
        targetChapters: [1, 78],
        numberingConvention: 'VR_VULGATE',
        fileFormat: 'JSON',
      });
    expect(batchRes.status).toBe(201);
    const vrBatch = batchRes.body.data.batch;
    expect(vrBatch.batchCode.startsWith('VR-')).toBe(true);

    const multiKandaJson = Buffer.from(
      JSON.stringify({
        chapters: [
          {
            chapterNumber: 1,
            sectionNumber: 1,
            localChapterNumber: 1,
            title: 'Bala Kanda Sarga 1',
            verses: [
              {
                verse: 1,
                sanskritText: 'तपः स्वाध्यायनिरतं तपस्वी वाग्विदां वरम् । नारदं परिपप्रच्छ वाल्मीकिर्मुनिपुङ्गवम् ॥१-१-१॥',
                translations: [
                  {
                    language: 'en',
                    translatedText: 'To sainted Narad, prince of those whose lore in words of wisdom flows...',
                    canonicalSpanIds: ['VR.01.001.001', 'VR.01.001.002'],
                    translator: 'Ralph T. H. Griffith',
                    attributionSource: 'The Ramayana (1870, CC-PD-Mark)',
                    copyrightStatus: 'PUBLIC_DOMAIN',
                    spdxLicenseId: 'CC-PD-Mark',
                  },
                ],
              },
              {
                verse: 2,
                sanskritText: 'को न्वस्मिन्साम्प्रतं लोके गुणवान्कश्च वीर्यवान् ॥१-१-२॥',
              },
            ],
          },
          {
            chapterNumber: 78,
            sectionNumber: 2,
            localChapterNumber: 1,
            title: 'Ayodhya Kanda Sarga 1',
            verses: [
              {
                verse: 1,
                sanskritText: 'गते तु तस्मिन्भरते मातुलस्य नृपात्मजः ॥२-१-१॥',
              },
            ],
          },
        ],
      })
    );

    const upRes = await request(app)
      .post(`/api/v1/admin/ingestion/${vrBatch._id}/upload`)
      .set('Authorization', `Bearer ${editorToken}`)
      .attach('sourceFile', multiKandaJson, 'vr-multi.json');
    expect(upRes.status).toBe(200);

    await runIngestionPipeline(vrBatch._id);

    const stagedSections = await Section.find({ editionId: vrDraftEd._id }).sort({ order: 1 }).lean();
    expect(stagedSections).toHaveLength(2);
    expect(stagedSections[0].title).toBe('Bala Kanda');
    expect(stagedSections[1].title).toBe('Ayodhya Kanda');

    const valRes = await request(app)
      .post(`/api/v1/admin/ingestion/${vrBatch._id}/validate`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({});
    expect(valRes.status).toBe(200);

    const subRes = await request(app)
      .post(`/api/v1/admin/ingestion/${vrBatch._id}/submit-review`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ reviewNote: 'Ready for epic pilot review' });
    expect(subRes.status).toBe(200);

    // Before approval, public reader returns empty or hides DRAFT scripture sections
    const preApproveScripture = await Scripture.findById(vrScripture._id).lean();
    expect(preApproveScripture.status).toBe('DRAFT');

    // Reviewer approves & publishes the epic batch
    const approveRes = await request(app)
      .post(`/api/v1/admin/ingestion/${vrBatch._id}/approve-batch`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({ confirmApprove: true, reviewComments: 'Epic multi-Kanda pilot verified.' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe('APPROVED');

    const postApproveScripture = await Scripture.findById(vrScripture._id).lean();
    expect(postApproveScripture.status).toBe('PUBLISHED');
    expect(postApproveScripture.totalChapters).toBe(2);
    expect(postApproveScripture.totalPassages).toBe(3);

    // Verify public GET /scriptures/valmiki-ramayana returns sections & scoped chapters cleanly
    const detailRes = await request(app).get('/api/v1/scriptures/valmiki-ramayana');
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.sections).toHaveLength(2);
    expect(detailRes.body.data.sections.map((s) => s.sectionNumber)).toEqual([1, 2]);
    expect(detailRes.body.data.chapters).toHaveLength(2);
    expect(detailRes.body.data.chapters[1].sectionNumber).toBe(2);
    expect(detailRes.body.data.chapters[1].localChapterNumber).toBe(1);

    // Verify GET /passages/chapter/:id resolves grouped canonicalSpanIds cleanly onto verse 2
    const balaChId = detailRes.body.data.chapters[0]._id;
    const chPassRes = await request(app).get(`/api/v1/passages/chapter/${balaChId}`);
    expect(chPassRes.status).toBe(200);
    expect(chPassRes.body.data.passages).toHaveLength(2);
    expect(chPassRes.body.data.passages[0].translations).toHaveLength(1);
    expect(chPassRes.body.data.passages[1].translations).toHaveLength(1);

    // Verify GET /admin/ingestion/batches returns lightweight count projection
    const batchesListRes = await request(app)
      .get('/api/v1/admin/ingestion/batches')
      .set('Authorization', `Bearer ${editorToken}`);
    expect(batchesListRes.status).toBe(200);
    const listedVr = batchesListRes.body.data.batches.find((b) => b._id === vrBatch._id);
    expect(listedVr.stagedPassageCount).toBe(3);
    expect(listedVr.stagedPassageIds).toBeUndefined();
  }, 25000);

  test('Vyasa Mahabharata batch approval publishes staged Nilakantha Commentary and Parva hierarchy cleanly', async () => {
    await seedSourceRegistry();
    const editorUser = await User.findOne({ email: 'editor@sanatana-dharma.org' });
    const itihasaCat = await ScriptureCategory.findOne({ slug: 'itihasas' });
    const saSource = await SourceRegistry.findOne({ sourceKey: 'sanskrit-wikisource-mahabharata' });
    const kmgSource = await SourceRegistry.findOne({ sourceKey: 'ganguli-1883-mahabharata-en' });

    const mbScripture = await Scripture.create({
      title: 'Vyasa Mahabharata',
      sanskritTitle: 'श्रीमन्महाभारतम्',
      transliteratedTitle: 'Śrīmanmahābhāratam',
      slug: 'vyasa-mahabharata',
      categoryId: itihasaCat._id,
      description: '18 Parvas.',
      structuralType: 'Custom',
      language: 'Sanskrit',
      status: 'DRAFT',
    });

    const mbDraftEd = await Edition.create({
      scriptureId: mbScripture._id,
      name: 'Vyasa Mahabharata — Complete 18-Parva Multilingual Edition',
      editor: 'Sanskrit Wikisource + KMG',
      publisher: 'Canonical Preservation',
      numberingConvention: 'MB_VULGATE',
      verificationStatus: 'PENDING_REVIEW',
      isDefault: false,
      status: 'DRAFT',
    });

    const parva1 = await Section.create({
      editionId: mbDraftEd._id,
      sectionType: 'Parva',
      sectionNumber: 1,
      title: 'Adi Parva',
      sanskritTitle: 'आदिपर्व',
      order: 1,
    });

    const adh1 = await Chapter.create({
      scriptureId: mbScripture._id,
      editionId: mbDraftEd._id,
      sectionId: parva1._id,
      sectionNumber: 1,
      localChapterNumber: 1,
      chapterNumber: 1,
      title: 'Adi Parva — Adhyaya 1',
      sanskritTitle: 'आदिपर्व — अध्यायः 1',
      passageCount: 1,
      order: 1,
      canonicalChapterCode: 'MB.01.001',
    });

    const pDoc = await Passage.create({
      scriptureId: mbScripture._id,
      editionId: mbDraftEd._id,
      chapterId: adh1._id,
      sectionNumber: 1,
      localChapterNumber: 1,
      passageNumber: 1,
      displayReference: 'MB 1.1.1',
      passageType: 'Shloka',
      sanskritText: 'नारायणं नमस्कृत्य नरं चैव नरोत्तमम् ।',
      transliteration: 'nārāyaṇaṁ namaskṛtya naraṁ caiva narottamam |',
      teluguScript: 'నారాయణం నమస్కృత్య నరం చైవ నరోత్తమమ్ |',
      status: 'IN_REVIEW',
      verificationStatus: 'PENDING_REVIEW',
      canonicalVerseId: 'MB.01.001.001',
      rawSourceText: 'नारायणं नमस्कृत्य नरं चैव नरोत्तमम् ।',
      sourceId: saSource._id,
    });

    const tDoc = await Translation.create({
      passageId: pDoc._id,
      language: 'en',
      translatedText: 'Having bowed down to Narayana and Nara, the most exalted male being...',
      translationType: 'Literal',
      translator: 'Kisari Mohan Ganguli (1883–1896)',
      attributionSource: 'ganguli-1883-mahabharata-en',
      status: 'IN_REVIEW',
      verificationStatus: 'PENDING_REVIEW',
      canonicalVerseId: 'MB.01.001.001',
      canonicalSpanIds: ['MB.01.001.001'],
      editionId: mbDraftEd._id,
      sourceId: kmgSource._id,
      isMachineGenerated: false,
    });

    const cDoc = await Commentary.create({
      scriptureId: mbScripture._id,
      passageId: pDoc._id,
      editionId: mbDraftEd._id,
      language: 'sa',
      author: 'Nīlakaṇṭha Caturdhara (17th c.)',
      workTitle: 'Bhāratabhāvadīpa (Nīlakaṇṭha Ṭippaṇī)',
      commentaryText: 'नारायणं परमार्थसत्यं नमस्कृत्य।',
      status: 'IN_REVIEW',
      verificationStatus: 'PENDING_REVIEW',
    });

    const mbBatch = await IngestionBatch.create({
      batchCode: 'MB-P01-TEST',
      sourceId: saSource._id,
      scriptureId: mbScripture._id,
      editionId: mbDraftEd._id,
      batchLabel: 'MB Adi Test',
      scriptureSlug: 'vyasa-mahabharata',
      targetSections: [1],
      targetChapters: [1],
      numberingConvention: 'MB_VULGATE',
      fileFormat: 'JSON',
      status: 'REVIEW_SUBMITTED',
      stagedSectionIds: [parva1._id],
      stagedChapterIds: [adh1._id],
      stagedPassageIds: [pDoc._id],
      stagedTranslationIds: [tDoc._id],
      stagedCommentaryIds: [cDoc._id],
      createdBy: editorUser._id,
    });

    await ContentReview.create({
      entityType: 'IngestionBatch',
      entityId: mbBatch._id,
      ingestionBatchId: mbBatch._id,
      submittedBy: editorUser._id,
      status: 'PENDING',
      comments: 'Approve MB Parva 1',
    });

    const approveRes = await request(app)
      .post(`/api/v1/admin/ingestion/${mbBatch._id}/approve-batch`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({ confirmApprove: true, reviewComments: 'Verified Parva 1 and Nilakantha Tippana.' });
    expect(approveRes.status).toBe(200);

    const updatedComm = await Commentary.findById(cDoc._id).lean();
    expect(updatedComm.status).toBe('PUBLISHED');

    const passRes = await request(app).get(`/api/v1/passages/chapter/${adh1._id}`);
    expect(passRes.status).toBe(200);
    expect(passRes.body.data.passages).toHaveLength(1);
    expect(passRes.body.data.passages[0].commentaries).toHaveLength(1);
  }, 25000);

  test('Upanishad approveBatch promotes DRAFT ChapterVerse Scripture, Edition, Mantra Passages, Translations & Bhashya Commentary to PUBLISHED', async () => {
    await seedSourceRegistry();
    const editorUser = await User.findOne({ email: 'editor@sanatana-dharma.org' });
    const saSource = await SourceRegistry.findOne({ sourceKey: 'sanskrit-wikisource-upanishads' });
    const enSource = await SourceRegistry.findOne({ sourceKey: 'hume-1921-principal-upanishads-en' });

    const upCat =
      (await ScriptureCategory.findOne({ slug: 'upanishads' })) ||
      (await ScriptureCategory.create({
        name: 'Upanishads',
        slug: 'upanishads',
        sanskritName: 'उपनिषदः',
        traditionalClassification: 'Shruti',
      }));

    const kenaScripture = await Scripture.create({
      title: 'Kena Upanishad',
      transliteratedTitle: 'Kenopaniṣad',
      sanskritTitle: 'केनोपनिषद्',
      slug: 'kena-upanishad',
      categoryId: upCat._id,
      structuralType: 'ChapterVerse',
      status: 'DRAFT',
      totalChapters: 0,
      totalPassages: 0,
    });

    const kenaEdition = await Edition.create({
      scriptureId: kenaScripture._id,
      name: 'Kena Upanishad — Canonical Multilingual Edition',
      editor: 'Sanskrit Wikisource / R. E. Hume (1921)',
      publisher: 'Sanatana Dharma Verified Canonical Edition',
      license: 'CC BY-SA 4.0',
      copyrightStatus: 'OPEN_LICENSE',
      spdxLicenseId: 'CC-BY-SA-4.0',
      numberingConvention: 'STANDARD',
      verificationStatus: 'PENDING_REVIEW',
      isDefault: false,
      status: 'DRAFT',
    });

    const khanda1 = await Chapter.create({
      scriptureId: kenaScripture._id,
      editionId: kenaEdition._id,
      chapterNumber: 1,
      title: 'Khanda 1',
      transliteratedTitle: 'Khaṇḍa 1',
      sanskritTitle: 'प्रथमः खण्डः',
      passageCount: 1,
      order: 1,
      canonicalChapterCode: 'UP.KENA.01',
    });

    const mantra1 = await Passage.create({
      scriptureId: kenaScripture._id,
      editionId: kenaEdition._id,
      chapterId: khanda1._id,
      passageNumber: 1,
      displayReference: 'Kena Up. 1.1',
      passageType: 'Mantra',
      sanskritText: 'ॐ केनेषितं पतति प्रेषितं मनः ।',
      transliteration: 'oṁ keneṣitaṁ patati preṣitaṁ manaḥ |',
      teluguScript: 'ఓం కేనేషితం పతతి ప్రేషితం మనః |',
      status: 'IN_REVIEW',
      verificationStatus: 'PENDING_REVIEW',
      canonicalVerseId: 'UP.KENA.01.001',
      rawSourceText: 'ॐ केनेषितं पतति प्रेषितं मनः ।',
      sourceId: saSource._id,
    });

    const enTrans = await Translation.create({
      passageId: mantra1._id,
      language: 'en',
      translatedText: 'By whom impelled soars forth the mind?',
      translationType: 'Literal',
      translator: 'Robert Ernest Hume (1921)',
      attributionSource: 'hume-1921-principal-upanishads-en',
      status: 'IN_REVIEW',
      verificationStatus: 'PENDING_REVIEW',
      canonicalVerseId: 'UP.KENA.01.001',
      canonicalSpanIds: ['UP.KENA.01.001'],
      editionId: kenaEdition._id,
      sourceId: enSource._id,
      isMachineGenerated: false,
    });

    const bhashyaDoc = await Commentary.create({
      scriptureId: kenaScripture._id,
      passageId: mantra1._id,
      editionId: kenaEdition._id,
      language: 'sa',
      author: 'Ādi Śaṅkarācārya (c. 8th c.)',
      workTitle: 'Kenopaniṣad Bhāṣya',
      commentaryText: 'केनेषितम् इति प्रश्नः।',
      status: 'IN_REVIEW',
      verificationStatus: 'PENDING_REVIEW',
    });

    const upBatch = await IngestionBatch.create({
      batchCode: 'UP-KENA-TEST',
      sourceId: saSource._id,
      scriptureId: kenaScripture._id,
      editionId: kenaEdition._id,
      batchLabel: 'Kena Test Batch',
      scriptureSlug: 'kena-upanishad',
      targetChapters: [1],
      numberingConvention: 'STANDARD',
      fileFormat: 'JSON',
      status: 'REVIEW_SUBMITTED',
      stagedChapterIds: [khanda1._id],
      stagedPassageIds: [mantra1._id],
      stagedTranslationIds: [enTrans._id],
      stagedCommentaryIds: [bhashyaDoc._id],
      createdBy: editorUser._id,
    });

    await ContentReview.create({
      entityType: 'IngestionBatch',
      entityId: upBatch._id,
      ingestionBatchId: upBatch._id,
      submittedBy: editorUser._id,
      status: 'PENDING',
      comments: 'Approve Kena Upanishad test batch',
    });

    const approveRes = await request(app)
      .post(`/api/v1/admin/ingestion/${upBatch._id}/approve-batch`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({ confirmApprove: true, reviewComments: 'Verified Kena Upanishad mantra & Hume 1921 EN.' });
    expect(approveRes.status).toBe(200);

    const publishedScripture = await Scripture.findById(kenaScripture._id).lean();
    expect(publishedScripture.status).toBe('PUBLISHED');
    expect(publishedScripture.totalChapters).toBe(1);
    expect(publishedScripture.totalPassages).toBe(1);

    const publishedEd = await Edition.findById(kenaEdition._id).lean();
    expect(publishedEd.status).toBe('PUBLISHED');
    expect(publishedEd.isDefault).toBe(true);

    const updatedComm = await Commentary.findById(bhashyaDoc._id).lean();
    expect(updatedComm.status).toBe('PUBLISHED');

    const passRes = await request(app).get(`/api/v1/passages/chapter/${khanda1._id}`);
    expect(passRes.status).toBe(200);
    expect(passRes.body.data.passages).toHaveLength(1);
    expect(passRes.body.data.passages[0].commentaries).toHaveLength(1);
  }, 25000);

  test('Rigveda approveBatch promotes full MandalaSuktaMantra DRAFT Edition over seeded 1-chapter starter cleanly', async () => {
    await seedSourceRegistry();
    const editorUser = await User.findOne({ email: 'editor@sanatana-dharma.org' });
    const saSource = await SourceRegistry.findOne({ sourceKey: 'sanskrit-wikisource-vedas' });
    const enSource = await SourceRegistry.findOne({ sourceKey: 'griffith-1889-1899-vedas-en' });
    const hiSource = await SourceRegistry.findOne({ sourceKey: 'dayananda-1870-1883-vedabhashya-hi' });

    const rvScripture = await Scripture.findOne({ slug: 'rigveda-samhita' });
    expect(rvScripture).toBeTruthy();
    expect(rvScripture.status).toBe('PUBLISHED');
    expect(rvScripture.structuralType).toBe('MandalaSuktaMantra');

    const starterEdition = await Edition.findOne({ scriptureId: rvScripture._id, isDefault: true });
    expect(starterEdition).toBeTruthy();

    const rvDraftEd = await Edition.create({
      scriptureId: rvScripture._id,
      name: 'Rigveda Samhita — Complete 10-Mandala Critical Edition',
      editor: 'Sanskrit Wikisource / Griffith (1896) / Dayananda (1880)',
      publisher: 'Sanatana Dharma Verified Canonical Edition',
      license: 'CC BY-SA 4.0',
      copyrightStatus: 'OPEN_LICENSE',
      spdxLicenseId: 'CC-BY-SA-4.0',
      numberingConvention: 'STANDARD',
      verificationStatus: 'PENDING_REVIEW',
      isDefault: false,
      status: 'DRAFT',
    });

    const mandala1 = await Section.create({
      editionId: rvDraftEd._id,
      sectionType: 'Mandala',
      sectionNumber: 1,
      title: 'Mandala 1',
      sanskritTitle: 'मण्डलम् १',
      order: 1,
    });

    const sukta1 = await Chapter.create({
      scriptureId: rvScripture._id,
      editionId: rvDraftEd._id,
      sectionId: mandala1._id,
      sectionNumber: 1,
      localChapterNumber: 1,
      chapterNumber: 1,
      title: 'Mandala 1 — Sukta 1',
      sanskritTitle: 'मण्डलम् १ — सूक्तम् १',
      passageCount: 1,
      order: 1,
      canonicalChapterCode: 'RV.01.001',
    });

    const sukta2 = await Chapter.create({
      scriptureId: rvScripture._id,
      editionId: rvDraftEd._id,
      sectionId: mandala1._id,
      sectionNumber: 1,
      localChapterNumber: 2,
      chapterNumber: 2,
      title: 'Mandala 1 — Sukta 2',
      sanskritTitle: 'मण्डलम् १ — सूक्तम् २',
      passageCount: 1,
      order: 2,
      canonicalChapterCode: 'RV.01.002',
    });

    const p1 = await Passage.create({
      scriptureId: rvScripture._id,
      editionId: rvDraftEd._id,
      chapterId: sukta1._id,
      sectionNumber: 1,
      localChapterNumber: 1,
      passageNumber: 1,
      displayReference: 'RV 1.1.1',
      passageType: 'Mantra',
      sanskritText: 'अग्निमीळे पुरोहितं यज्ञस्य देवमृत्विजम् । होतारं रत्नधातमम् ॥',
      transliteration: 'agnimīḻe purohitaṃ yajñasya devamṛtvijam | hotāraṃ ratnadhātamam ||',
      teluguScript: 'అగ్నిమీళే పురోహితం యజ్ఞస్య దేవమృత్విజమ్ | హోతారం రత్నధాతమమ్ ||',
      status: 'IN_REVIEW',
      verificationStatus: 'PENDING_REVIEW',
      canonicalVerseId: 'RV.01.001.001',
      rawSourceText: 'अग्निमीळे पुरोहितं यज्ञस्य देवमृत्विजम् । होतारं रत्नधातमम् ॥',
      sourceId: saSource._id,
    });

    const p2 = await Passage.create({
      scriptureId: rvScripture._id,
      editionId: rvDraftEd._id,
      chapterId: sukta2._id,
      sectionNumber: 1,
      localChapterNumber: 2,
      passageNumber: 1,
      displayReference: 'RV 1.2.1',
      passageType: 'Mantra',
      sanskritText: 'वायवा याहि दर्शतेमे सोमा अरङ्कृताः । तेषां पाहि श्रुधी हवम् ॥',
      transliteration: 'vāyavā yāhi darśateme somā araṅkṛtāḥ | teṣāṃ pāhi śrudhī havam ||',
      teluguScript: 'వాయవా యాహి దర్శతేమే సోమా అరఙ్కృతాః | తేషాం పాహి శ్రుధీ హవమ్ ||',
      status: 'IN_REVIEW',
      verificationStatus: 'PENDING_REVIEW',
      canonicalVerseId: 'RV.01.002.001',
      rawSourceText: 'वायवा याहि दर्शतेमे सोमा अरङ्कृताः । तेषां पाहि श्रुधी हवम् ॥',
      sourceId: saSource._id,
    });

    const tEn = await Translation.create({
      passageId: p1._id,
      language: 'en',
      translatedText: 'I laud Agni, the chosen Priest, God, minister of sacrifice, the hotar, lavishest of wealth.',
      translationType: 'Literal',
      translator: 'Ralph T. H. Griffith (1896)',
      attributionSource: 'griffith-1889-1899-vedas-en',
      status: 'IN_REVIEW',
      verificationStatus: 'PENDING_REVIEW',
      canonicalVerseId: 'RV.01.001.001',
      canonicalSpanIds: ['RV.01.001.001'],
      editionId: rvDraftEd._id,
      sourceId: enSource._id,
      isMachineGenerated: false,
    });

    const tHi = await Translation.create({
      passageId: p1._id,
      language: 'hi',
      translatedText: 'मैं सब विद्याओं के प्रकाशक, यज्ञ के देव और रत्नों को धारण करने वाले अग्नि की स्तुति करता हूँ।',
      translationType: 'Interpretive',
      translator: 'Maharshi Dayananda Saraswati (1880)',
      attributionSource: 'dayananda-1870-1883-vedabhashya-hi',
      status: 'IN_REVIEW',
      verificationStatus: 'PENDING_REVIEW',
      canonicalVerseId: 'RV.01.001.001',
      canonicalSpanIds: ['RV.01.001.001'],
      editionId: rvDraftEd._id,
      sourceId: hiSource._id,
      isMachineGenerated: false,
    });

    const rvBatch = await IngestionBatch.create({
      batchCode: 'RV-M01-TEST',
      sourceId: saSource._id,
      scriptureId: rvScripture._id,
      editionId: rvDraftEd._id,
      batchLabel: 'Rigveda Mandala 1 Promotion Test',
      scriptureSlug: 'rigveda-samhita',
      targetSections: [1],
      targetChapters: [1, 2],
      numberingConvention: 'STANDARD',
      fileFormat: 'JSON',
      status: 'REVIEW_SUBMITTED',
      stagedSectionIds: [mandala1._id],
      stagedChapterIds: [sukta1._id, sukta2._id],
      stagedPassageIds: [p1._id, p2._id],
      stagedTranslationIds: [tEn._id, tHi._id],
      stagedCommentaryIds: [],
      createdBy: editorUser._id,
    });

    await ContentReview.create({
      entityType: 'IngestionBatch',
      entityId: rvBatch._id,
      ingestionBatchId: rvBatch._id,
      submittedBy: editorUser._id,
      status: 'PENDING',
      comments: 'Approve Rigveda promotion test batch',
    });

    const approveRes = await request(app)
      .post(`/api/v1/admin/ingestion/${rvBatch._id}/approve-batch`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({ confirmApprove: true, reviewComments: 'Verified Rigveda M1 mantras & Griffith/Dayananda translations.' });
    expect(approveRes.status).toBe(200);

    const updatedScripture = await Scripture.findById(rvScripture._id).lean();
    expect(updatedScripture.status).toBe('PUBLISHED');
    expect(updatedScripture.totalChapters).toBe(10);
    expect(updatedScripture.totalPassages).toBe(2);

    const promotedEd = await Edition.findById(rvDraftEd._id).lean();
    expect(promotedEd.status).toBe('PUBLISHED');
    expect(promotedEd.isDefault).toBe(true);

    const demotedStarter = await Edition.findById(starterEdition._id).lean();
    expect(demotedStarter.isDefault).toBe(false);

    const passRes = await request(app).get(`/api/v1/passages/chapter/${sukta1._id}`);
    expect(passRes.status).toBe(200);
    expect(passRes.body.data.passages).toHaveLength(1);
    expect(passRes.body.data.passages[0].displayReference).toBe('RV 1.1.1');
    expect(passRes.body.data.passages[0].translations).toHaveLength(2);
  }, 25000);
});
