const request = require('supertest');
const jwt = require('jsonwebtoken');
const app = require('../src/app');
const config = require('../src/config/env');
const runSeed = require('../scripts/seedDataFunc');
const { User, ScriptureCategory, Scripture, Chapter, Passage, Translation } = require('../src/models');
const { auditScriptureDatabase, compressNumberRanges } = require('../src/services/scriptureAuditService');

describe('Scripture & Content API (/api/v1)', () => {
  let category, scripture, chapter, passage, userToken;

  beforeEach(async () => {
    const readerUser = await User.create({
      name: 'Verified Reader',
      email: 'reader@sanatana-dharma.org',
      passwordHash: 'hashed-test-placeholder',
      role: 'user',
    });
    userToken = jwt.sign(
      { id: readerUser._id, role: readerUser.role, tv: readerUser.tokenVersion ?? 0 },
      config.jwtSecret,
      { expiresIn: '1h' }
    );
    category = await ScriptureCategory.create({
      name: 'Itihasas',
      slug: 'itihasas',
      sanskritName: 'इतिहास',
      traditionalClassification: 'Itihasa',
    });

    scripture = await Scripture.create({
      title: 'Bhagavad Gita',
      transliteratedTitle: 'Śrīmadbhagavadgītā',
      sanskritTitle: 'श्रीमद्भगवद्गीता',
      slug: 'bhagavad-gita',
      categoryId: category._id,
      status: 'PUBLISHED',
      isFeatured: true,
    });

    chapter = await Chapter.create({
      scriptureId: scripture._id,
      editionId: new (require('mongoose')).Types.ObjectId(),
      chapterNumber: 2,
      title: 'Sankhya Yoga',
      transliteratedTitle: 'Sāṅkhyayogaḥ',
      sanskritTitle: 'साङ्ख्ययोगः',
    });

    passage = await Passage.create({
      scriptureId: scripture._id,
      editionId: chapter.editionId,
      chapterId: chapter._id,
      passageNumber: 47,
      displayReference: 'BG 2.47',
      sanskritText: 'कर्मण्येवाधिकारस्ते मा फलेषु कदाचन ।',
      transliteration: 'karmaṇyevādhikāraste mā phaleṣu kadācana',
      status: 'PUBLISHED',
    });

    await Translation.create({
      passageId: passage._id,
      language: 'en',
      translatedText: 'Your right is to work only, never to its fruits.',
      translator: 'Swami Swarupananda',
      attributionSource: 'Srimad Bhagavad-Gita (1909)',
      status: 'PUBLISHED',
    });
  });

  test('unauthenticated requests to scriptures catalog return 401 UNAUTHORIZED', async () => {
    const res = await request(app).get('/api/v1/scriptures');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  test('GET /api/v1/categories should list active categories', async () => {
    const res = await request(app)
      .get('/api/v1/categories')
      .set('Authorization', `Bearer ${userToken}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.categories.length).toBeGreaterThan(0);
    expect(res.body.data.categories[0].slug).toBe('itihasas');
  });

  test('GET /api/v1/scriptures/featured should return featured scriptures', async () => {
    const res = await request(app)
      .get('/api/v1/scriptures/featured')
      .set('Authorization', `Bearer ${userToken}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.scriptures[0].slug).toBe('bhagavad-gita');
  });

  test('GET /api/v1/scriptures default pagination limit returns more than 20 published scriptures', async () => {
    const bulkDocs = Array.from({ length: 24 }, (_, idx) => ({
      title: `Upanishad Sample ${idx + 1}`,
      transliteratedTitle: `Upaniṣad ${idx + 1}`,
      sanskritTitle: `उपनिषद् ${idx + 1}`,
      slug: `upanishad-sample-${idx + 1}`,
      categoryId: category._id,
      structuralType: 'ChapterVerse',
      status: 'PUBLISHED',
      displayOrder: idx + 10,
    }));
    await Scripture.insertMany(bulkDocs);

    const res = await request(app)
      .get('/api/v1/scriptures')
      .set('Authorization', `Bearer ${userToken}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.meta.limit).toBe(500);
    expect(res.body.data.scriptures.length).toBe(25);
  });

  test('GET /api/v1/search should find passage by Sanskrit or transliterated keyword', async () => {
    const res = await request(app)
      .get('/api/v1/search?q=karma')
      .set('Authorization', `Bearer ${userToken}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.passages.length).toBeGreaterThan(0);
    expect(res.body.data.passages[0].displayReference).toBe('BG 2.47');
  });

  test('GET /api/v1/search and /suggestions find scriptures, chapter titles, and verse prefixes cleanly', async () => {
    const bookRes = await request(app)
      .get('/api/v1/search?q=Bhagavad')
      .set('Authorization', `Bearer ${userToken}`);
    expect(bookRes.status).toBe(200);
    expect(bookRes.body.data.scriptures.length).toBeGreaterThan(0);
    expect(bookRes.body.data.scriptures[0].slug).toBe('bhagavad-gita');

    const refRes = await request(app)
      .get('/api/v1/search?q=BG%202.47')
      .set('Authorization', `Bearer ${userToken}`);
    expect(refRes.status).toBe(200);
    expect(refRes.body.data.passages[0].displayReference).toBe('BG 2.47');

    const suggestRes = await request(app)
      .get('/api/v1/search/suggestions?q=Bhagavad')
      .set('Authorization', `Bearer ${userToken}`);
    expect(suggestRes.status).toBe(200);
    expect(suggestRes.body.data.suggestions.some((s) => s.slug === 'bhagavad-gita')).toBe(true);
  });

  test('auditScriptureDatabase accurately measures completeness, translations, licensing, and missing canonical verses of runSeed()', async () => {
    expect(compressNumberRanges([3, 5, 6, 7, 10])).toEqual(['3', '5-7', '10']);

    await runSeed();
    const audit = await auditScriptureDatabase();

    expect(audit.totals.scriptures).toBe(3);
    expect(audit.totals.editions).toBe(3);
    expect(audit.totals.passages).toBe(29);
    expect(audit.totals.translations).toBe(39);

    const isha = audit.scriptures.find((s) => s.slug === 'isha-upanishad');
    expect(isha).toBeDefined();
    expect(isha.seededPassages).toBe(18);
    expect(isha.missingPassagesCount).toBe(0);
    expect(isha.passagesMissingSanskrit).toEqual([]);
    expect(isha.passagesMissingIast).toEqual([]);
    expect(isha.translationLanguageCounts.en).toBe(8);
    expect(isha.editions[0].spdxLicenseId).toBe('CC-PD-Mark');
    expect(isha.passagesMissingEditionOrCitation).toEqual([]);
    expect(isha.translationsMissingAttribution).toEqual([]);
    expect(isha.translationsMissingLicensing).toEqual([]);

    const gita = audit.scriptures.find((s) => s.slug === 'bhagavad-gita');
    expect(gita).toBeDefined();
    expect(gita.seededChapters).toBe(18);
    expect(gita.seededPassages).toBe(10);
    expect(gita.missingPassagesCount).toBe(690);
    expect(gita.passagesMissingSanskrit).toEqual([]);
    expect(gita.passagesMissingIast).toEqual([]);
    expect(gita.translationLanguageCounts.en).toBe(10);
    expect(gita.translationLanguageCounts.te).toBe(10);
    expect(gita.translationLanguageCounts.hi).toBe(9);
    expect(gita.translationsMissingAttribution).toEqual([]);

    // Clean seed produces zero mixed-script anomalies; verify detector catches injected Telugu-in-Devanagari contamination
    expect(audit.mixedScriptAnomalies).toEqual([]);

    const ch = await Chapter.findOne({ title: /Isha Upanishad/i });
    await Chapter.updateOne({ _id: ch._id }, { $set: { sanskritTitle: 'ईशावास्योपनिషత్ सम्पूर्णम्' } });
    const auditWithAnomaly = await auditScriptureDatabase();
    expect(auditWithAnomaly.mixedScriptAnomalies.some((a) => a.ref === 'isha-upanishad ch.1')).toBe(true);
  });
});
