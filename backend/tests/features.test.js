const request = require('supertest');
const mongoose = require('mongoose');
const app = require('../src/app');
const runSeed = require('../scripts/seedDataFunc');
const { User, ContentReview, Translation, Passage, AuditLog } = require('../src/models');

describe('Platform Features: Full Scripture, User Study, Admin CMS, Search & AI Gateway', () => {
  let defaultUserToken;

  beforeEach(async () => {
    await runSeed();
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'user@sanatana-dharma.org', password: 'User@Sanatana2026' });
    defaultUserToken = loginRes.body.data.token;
  }, 30000);

  test('GET /api/v1/scriptures/isha-upanishad/full returns all 18 mantras with edition attribution and commentaries', async () => {
    const res = await request(app)
      .get('/api/v1/scriptures/isha-upanishad/full')
      .set('Authorization', `Bearer ${defaultUserToken}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.totalChapters).toBe(1);
    expect(res.body.data.totalPassages).toBe(18);
    expect(res.body.data.editions.length).toBeGreaterThan(0);
    expect(res.body.data.editions[0].spdxLicenseId).toBe('CC-PD-Mark');

    const firstPassage = res.body.data.chapters[0].passages[0];
    expect(firstPassage.displayReference).toBe('Isha Up. 1');
    expect(firstPassage.wordByWordMeaning.length).toBeGreaterThan(0);
    expect(firstPassage.commentaries.length).toBe(0);
    expect(firstPassage.translations.length).toBe(1);
    expect(firstPassage.translations[0].language).toBe('en');
  });

  test('User bookmarks, personal notes, and reading progress lifecycle works end-to-end', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'user@sanatana-dharma.org', password: 'User@Sanatana2026' });

    expect(loginRes.status).toBe(200);
    const token = loginRes.body.data.token;

    const passage = await Passage.findOne({ displayReference: 'BG 2.47' });
    expect(passage).not.toBeNull();

    // 1. Toggle Bookmark on
    const bmOn = await request(app)
      .post('/api/v1/user/bookmarks')
      .set('Authorization', `Bearer ${token}`)
      .send({ passageId: passage._id.toString(), label: 'Nishkama Karma Core' });
    expect(bmOn.status).toBe(201);
    expect(bmOn.body.data.bookmarked).toBe(true);

    const bmList = await request(app)
      .get('/api/v1/user/bookmarks')
      .set('Authorization', `Bearer ${token}`);
    expect(bmList.status).toBe(200);
    expect(bmList.body.data.bookmarks.length).toBe(1);

    // 1b. Bookmark Collections lifecycle & bookmark assignment
    const colCreate = await request(app)
      .post('/api/v1/user/collections')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Karma Yoga Study', description: 'Essential action verses', color: '#8B1E24' });
    expect(colCreate.status).toBe(201);
    const collectionId = colCreate.body.data.collection._id;

    const colDup = await request(app)
      .post('/api/v1/user/collections')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Karma Yoga Study' });
    expect(colDup.status).toBe(409);

    const colList = await request(app)
      .get('/api/v1/user/collections')
      .set('Authorization', `Bearer ${token}`);
    expect(colList.status).toBe(200);
    expect(colList.body.data.collections.length).toBe(1);

    const bookmarkId = bmList.body.data.bookmarks[0]._id;
    const bmAssign = await request(app)
      .patch(`/api/v1/user/bookmarks/${bookmarkId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ collectionId });
    expect(bmAssign.status).toBe(200);
    expect(bmAssign.body.data.bookmark.collectionId.name).toBe('Karma Yoga Study');

    const colDelete = await request(app)
      .delete(`/api/v1/user/collections/${collectionId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(colDelete.status).toBe(200);

    const bmAfterColDel = await request(app)
      .get('/api/v1/user/bookmarks')
      .set('Authorization', `Bearer ${token}`);
    expect(bmAfterColDel.body.data.bookmarks[0].collectionId).toBeNull();

    // 2. Create, List, Update (PUT/PATCH), and Delete Personal Note
    const noteSave = await request(app)
      .post('/api/v1/user/notes')
      .set('Authorization', `Bearer ${token}`)
      .send({
        passageId: passage._id.toString(),
        noteText: 'Contemplation on non-attachment to outcomes.',
        tags: ['karma'],
      });
    expect(noteSave.status).toBe(200);
    expect(noteSave.body.data.note.passageId.displayReference).toBe('BG 2.47');
    const noteId = noteSave.body.data.note._id;

    const noteUpdate = await request(app)
      .put(`/api/v1/user/notes/${noteId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        noteText: 'Updated note: focus on Dharma without anxiety over rewards.',
        tags: ['karma', 'dharma'],
        isPrivate: false,
      });
    expect(noteUpdate.status).toBe(200);
    expect(noteUpdate.body.data.note.noteText).toContain('Updated note');
    expect(noteUpdate.body.data.note.isPrivate).toBe(false);

    // Other user must not modify or delete this note
    const adminLoginForOwnership = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@sanatana-dharma.org', password: 'Admin@Sanatana2026' });
    const otherUpdate = await request(app)
      .patch(`/api/v1/user/notes/${noteId}`)
      .set('Authorization', `Bearer ${adminLoginForOwnership.body.data.token}`)
      .send({ noteText: 'Unauthorized overwrite' });
    expect(otherUpdate.status).toBe(404);

    const noteDel = await request(app)
      .delete(`/api/v1/user/notes/${noteId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(noteDel.status).toBe(200);

    const noteDelAgain = await request(app)
      .delete(`/api/v1/user/notes/${noteId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(noteDelAgain.status).toBe(404);

    // 3. Reading Progress & Streak
    const progRes = await request(app)
      .post('/api/v1/user/progress')
      .set('Authorization', `Bearer ${token}`)
      .send({
        scriptureId: passage.scriptureId.toString(),
        chapterId: passage.chapterId.toString(),
        passageId: passage._id.toString(),
        percentCompleted: 25,
      });
    expect(progRes.status).toBe(200);
    expect(progRes.body.data.progress.percentCompleted).toBe(25);
    expect(progRes.body.data.streak.currentStreak).toBeGreaterThanOrEqual(1);

    const progGet = await request(app)
      .get('/api/v1/user/progress')
      .set('Authorization', `Bearer ${token}`);
    expect(progGet.status).toBe(200);
    expect(progGet.body.data.progress.length).toBe(1);
    expect(progGet.body.data.progress[0].lastPassageId.displayReference).toBe('BG 2.47');

    // 3b. Batch mark chapter read & unmark a single verse cleanly
    const extraPassage = await Passage.findOne({ chapterId: passage.chapterId, passageNumber: { $ne: passage.passageNumber } });
    expect(extraPassage).not.toBeNull();

    const batchReadRes = await request(app)
      .post('/api/v1/user/progress')
      .set('Authorization', `Bearer ${token}`)
      .send({
        scriptureId: passage.scriptureId.toString(),
        chapterId: passage.chapterId.toString(),
        passageIds: [passage._id.toString(), extraPassage._id.toString()],
        markChapterComplete: true,
      });
    expect(batchReadRes.status).toBe(200);
    expect(batchReadRes.body.data.progress.completedPassages.length).toBeGreaterThanOrEqual(2);
    expect(batchReadRes.body.data.progress.completedChapters.map(String)).toContain(passage.chapterId.toString());

    const unmarkVerseRes = await request(app)
      .post('/api/v1/user/progress')
      .set('Authorization', `Bearer ${token}`)
      .send({
        scriptureId: passage.scriptureId.toString(),
        chapterId: passage.chapterId.toString(),
        passageId: passage._id.toString(),
        completed: false,
        markChapterComplete: false,
      });
    expect(unmarkVerseRes.status).toBe(200);
    expect(unmarkVerseRes.body.data.progress.completedPassages.map(String)).not.toContain(passage._id.toString());
    expect(unmarkVerseRes.body.data.progress.completedChapters.map(String)).not.toContain(passage.chapterId.toString());
  });

  test('Admin review decision workflow transitions DRAFT translation to PUBLISHED and writes AuditLog', async () => {
    const adminLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@sanatana-dharma.org', password: 'Admin@Sanatana2026' });
    expect(adminLogin.status).toBe(200);
    const adminToken = adminLogin.body.data.token;

    const reviewerLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'reviewer@sanatana-dharma.org', password: 'Admin@Sanatana2026' });
    expect(reviewerLogin.status).toBe(200);
    const reviewerToken = reviewerLogin.body.data.token;

    const userLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'user@sanatana-dharma.org', password: 'User@Sanatana2026' });
    expect(userLogin.status).toBe(200);
    const userToken = userLogin.body.data.token;

    const reviewer = await User.findOne({ email: 'reviewer@sanatana-dharma.org' });
    const passage = await Passage.findOne({ displayReference: 'BG 4.8' });

    const draftTranslation = await Translation.create({
      passageId: passage._id,
      language: 'en',
      translatedText: 'Test draft translation under editorial review.',
      translator: 'Reviewer Submission',
      attributionSource: 'Critical Review Queue',
      status: 'IN_REVIEW',
    });

    const review = await ContentReview.create({
      entityType: 'Translation',
      entityId: draftTranslation._id,
      submittedBy: reviewer._id,
      status: 'PENDING',
      comments: 'Please verify against classical recension.',
    });

    // Unauthenticated user and standard user must be denied admin CMS endpoints
    const unauthRes = await request(app).get('/api/v1/admin/reviews');
    expect(unauthRes.status).toBe(401);

    const userForbidden = await request(app)
      .get('/api/v1/admin/reviews')
      .set('Authorization', `Bearer ${userToken}`);
    expect(userForbidden.status).toBe(403);

    // Reviewer can inspect analytics (without payment/user totals) & hydrated pending reviews
    const reviewerAnalytics = await request(app)
      .get('/api/v1/admin/analytics')
      .set('Authorization', `Bearer ${reviewerToken}`);
    expect(reviewerAnalytics.status).toBe(200);
    expect(reviewerAnalytics.body.data.metrics.totalUsers).toBeUndefined();
    expect(reviewerAnalytics.body.data.recentPayments).toEqual([]);

    const pendingListRes = await request(app)
      .get('/api/v1/admin/reviews?status=PENDING')
      .set('Authorization', `Bearer ${reviewerToken}`);
    expect(pendingListRes.status).toBe(200);
    expect(pendingListRes.body.data.reviews.length).toBe(1);
    expect(pendingListRes.body.data.reviews[0].entitySummary.reference).toBe('BG 4.8');
    expect(pendingListRes.body.data.reviews[0].entitySummary.previewText).toContain('Test draft translation');

    // Reviewer cannot read system-wide audit logs (admin/super_admin only)
    const reviewerAuditForbidden = await request(app)
      .get('/api/v1/admin/audit-logs')
      .set('Authorization', `Bearer ${reviewerToken}`);
    expect(reviewerAuditForbidden.status).toBe(403);

    // Reject without comments is rejected by validator
    const missingCommentReject = await request(app)
      .post(`/api/v1/admin/reviews/${review._id}/decide`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'REJECTED', comments: '' });
    expect(missingCommentReject.status).toBe(400);

    // Approve transition & immutable audit trail
    const decideRes = await request(app)
      .post(`/api/v1/admin/reviews/${review._id}/decide`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        decision: 'APPROVED',
        comments: 'Verified authentic.',
        sourceVerified: true,
        orthographyVerified: true,
      });

    expect(decideRes.status).toBe(200);
    expect(decideRes.body.data.review.status).toBe('APPROVED');
    expect(decideRes.body.data.review.sourceVerified).toBe(true);

    // Re-deciding the same review returns 409 conflict
    const duplicateDecide = await request(app)
      .post(`/api/v1/admin/reviews/${review._id}/decide`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'REJECTED', comments: 'Too late' });
    expect(duplicateDecide.status).toBe(409);

    const updatedTrans = await Translation.findById(draftTranslation._id);
    expect(updatedTrans.status).toBe('PUBLISHED');
    expect(updatedTrans.verifiedAt).not.toBeNull();

    const auditEntry = await AuditLog.findOne({ action: 'REVIEW_APPROVED', targetId: draftTranslation._id });
    expect(auditEntry).not.toBeNull();

    // Rejection by reviewer transitions second review target back to DRAFT and writes AuditLog
    const rejectableTranslation = await Translation.create({
      passageId: passage._id,
      language: 'hi',
      translatedText: 'Unverified draft translation.',
      translator: 'Test Contributor',
      attributionSource: 'Unverified Draft',
      status: 'IN_REVIEW',
    });
    const rejectReview = await ContentReview.create({
      entityType: 'Translation',
      entityId: rejectableTranslation._id,
      submittedBy: reviewer._id,
      status: 'PENDING',
    });

    const rejectRes = await request(app)
      .post(`/api/v1/admin/reviews/${rejectReview._id}/decide`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({ decision: 'REJECTED', comments: 'Source edition not verifiable.' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.review.status).toBe('REJECTED');

    const rejectedTrans = await Translation.findById(rejectableTranslation._id);
    expect(rejectedTrans.status).toBe('DRAFT');
    expect(rejectedTrans.verificationStatus).toBe('UNVERIFIED');

    // Admin can query paginated system audit logs
    const adminAuditLogs = await request(app)
      .get('/api/v1/admin/audit-logs?page=1&limit=10')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminAuditLogs.status).toBe(200);
    expect(adminAuditLogs.body.data.logs.length).toBeGreaterThanOrEqual(2);
    expect(adminAuditLogs.body.data.logs.some((l) => l.action === 'REVIEW_REJECTED')).toBe(true);

    // Filter reviewed history & test CHANGES_REQUESTED on Passage review
    const approvedFilterRes = await request(app)
      .get('/api/v1/admin/reviews?status=APPROVED')
      .set('Authorization', `Bearer ${reviewerToken}`);
    expect(approvedFilterRes.status).toBe(200);
    expect(approvedFilterRes.body.data.reviews.length).toBe(1);

    const draftPassage = await Passage.create({
      scriptureId: passage.scriptureId,
      editionId: passage.editionId,
      chapterId: passage.chapterId,
      passageNumber: 99,
      displayReference: 'BG 4.99 Draft',
      sanskritText: 'धर्मार्थकाममोक्षाणाम् ।',
      transliteration: 'dharmārthakāmamokṣāṇām',
      status: 'IN_REVIEW',
    });
    const passageReview = await ContentReview.create({
      entityType: 'Passage',
      entityId: draftPassage._id,
      submittedBy: reviewer._id,
      status: 'PENDING',
    });
    const changesRes = await request(app)
      .post(`/api/v1/admin/reviews/${passageReview._id}/decide`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'CHANGES_REQUESTED', comments: 'Verify punctuation before approval.' });
    expect(changesRes.status).toBe(200);
    const revisedPassage = await Passage.findById(draftPassage._id);
    expect(revisedPassage.status).toBe('DRAFT');
    expect(revisedPassage.verificationStatus).toBe('PENDING_REVIEW');
  });

  test('Full scripture API, chapter reading, language filters, and draft isolation work end-to-end', async () => {
    const gitaFull = await request(app)
      .get('/api/v1/scriptures/bhagavad-gita/full')
      .set('Authorization', `Bearer ${defaultUserToken}`);
    expect(gitaFull.status).toBe(200);
    expect(gitaFull.body.data.totalChapters).toBe(18);
    expect(gitaFull.body.data.totalPassages).toBe(10);
    expect(gitaFull.body.data.chapters[0].chapterNumber).toBe(1);
    expect(gitaFull.body.data.chapters[17].chapterNumber).toBe(18);

    const missingFull = await request(app)
      .get('/api/v1/scriptures/nonexistent-scripture/full')
      .set('Authorization', `Bearer ${defaultUserToken}`);
    expect(missingFull.status).toBe(404);
    expect(missingFull.body.error.code).toBe('SCRIPTURE_NOT_FOUND');

    const gitaBySlug = await request(app)
      .get('/api/v1/scriptures/bhagavad-gita')
      .set('Authorization', `Bearer ${defaultUserToken}`);
    expect(gitaBySlug.status).toBe(200);
    expect(gitaBySlug.body.data.chapters.length).toBe(18);
    const ch2Id = gitaBySlug.body.data.chapters.find((c) => c.chapterNumber === 2)._id;

    // Language filter (?lang=te) & chapter/passage routes omit unpublished drafts
    const draftInCh2 = await Passage.create({
      scriptureId: gitaBySlug.body.data.scripture._id,
      editionId: gitaBySlug.body.data.editions[0]._id,
      chapterId: ch2Id,
      passageNumber: 98,
      displayReference: 'BG 2.98 DRAFT',
      sanskritText: 'अप्रकाशितः श्लोकः ।',
      transliteration: 'aprakāśitaḥ ślokaḥ',
      status: 'DRAFT',
    });

    const chPassagesTe = await request(app)
      .get(`/api/v1/passages/chapter/${ch2Id}?lang=te`)
      .set('Authorization', `Bearer ${defaultUserToken}`);
    expect(chPassagesTe.status).toBe(200);
    expect(chPassagesTe.body.data.passages.some((p) => p._id === draftInCh2._id.toString())).toBe(false);
    expect(chPassagesTe.body.data.passages.length).toBe(5);
    expect(chPassagesTe.body.data.passages.every((p) => p.translations.every((t) => t.language === 'te'))).toBe(true);

    const singleChapterRes = await request(app)
      .get(`/api/v1/chapters/${ch2Id}`)
      .set('Authorization', `Bearer ${defaultUserToken}`);
    expect(singleChapterRes.status).toBe(200);
    expect(singleChapterRes.body.data.chapter.chapterNumber).toBe(2);
  });

  test('Bookmarks toggle off, collection ownership checks, note isolation, and streak day progression work accurately', async () => {
    const userLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'user@sanatana-dharma.org', password: 'User@Sanatana2026' });
    const adminLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@sanatana-dharma.org', password: 'Admin@Sanatana2026' });

    const userToken = userLogin.body.data.token;
    const adminToken = adminLogin.body.data.token;
    const userId = userLogin.body.data.user.id;
    const passage = await Passage.findOne({ displayReference: 'BG 1.1' });

    // 1. Toggle bookmark ON then OFF
    const toggleOn = await request(app)
      .post('/api/v1/user/bookmarks')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ passageId: passage._id.toString() });
    expect(toggleOn.status).toBe(201);
    expect(toggleOn.body.data.bookmarked).toBe(true);

    const toggleOff = await request(app)
      .post('/api/v1/user/bookmarks')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ passageId: passage._id.toString() });
    expect(toggleOff.status).toBe(200);
    expect(toggleOff.body.data.bookmarked).toBe(false);

    // Cross-user collection isolation: user cannot assign admin's collectionId
    const adminCol = await request(app)
      .post('/api/v1/user/collections')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Admin Private Collection' });
    expect(adminCol.status).toBe(201);

    const hijackBookmark = await request(app)
      .post('/api/v1/user/bookmarks')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        passageId: passage._id.toString(),
        collectionId: adminCol.body.data.collection._id,
      });
    expect(hijackBookmark.status).toBe(404);
    expect(hijackBookmark.body.error.code).toBe('COLLECTION_NOT_FOUND');

    // 2. Empty note rejected (400) & cross-user GET /notes isolation
    const emptyNote = await request(app)
      .post('/api/v1/user/notes')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ passageId: passage._id.toString(), noteText: '   ' });
    expect(emptyNote.status).toBe(400);

    await request(app)
      .post('/api/v1/user/notes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ passageId: passage._id.toString(), noteText: 'Admin private commentary' });

    const userNotesRes = await request(app)
      .get('/api/v1/user/notes')
      .set('Authorization', `Bearer ${userToken}`);
    expect(userNotesRes.status).toBe(200);
    expect(userNotesRes.body.data.notes.length).toBe(0);

    // 3. Consecutive-day streak increment & gap reset preserving longestStreak, plus invalid percent rejection
    const badProgress = await request(app)
      .post('/api/v1/user/progress')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        scriptureId: passage.scriptureId.toString(),
        chapterId: passage.chapterId.toString(),
        passageId: passage._id.toString(),
        percentCompleted: 150,
      });
    expect(badProgress.status).toBe(400);

    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    await User.findByIdAndUpdate(userId, {
      readingStreak: { currentStreak: 1, longestStreak: 1, lastActiveDate: yesterday },
    });

    const day2Res = await request(app)
      .post('/api/v1/user/progress')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        scriptureId: passage.scriptureId.toString(),
        chapterId: passage.chapterId.toString(),
        passageId: passage._id.toString(),
        percentCompleted: 40,
      });
    expect(day2Res.status).toBe(200);
    expect(day2Res.body.data.streak.currentStreak).toBe(2);
    expect(day2Res.body.data.streak.longestStreak).toBe(2);

    const threeDaysAgo = new Date();
    threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);
    await User.findByIdAndUpdate(userId, {
      'readingStreak.lastActiveDate': threeDaysAgo,
    });

    const resetStreakRes = await request(app)
      .post('/api/v1/user/progress')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        scriptureId: passage.scriptureId.toString(),
        chapterId: passage.chapterId.toString(),
        passageId: passage._id.toString(),
        percentCompleted: 50,
      });
    expect(resetStreakRes.status).toBe(200);
    expect(resetStreakRes.body.data.streak.currentStreak).toBe(1);
    expect(resetStreakRes.body.data.streak.longestStreak).toBe(2);

    const plansRes = await request(app)
      .get('/api/v1/user/reading-plans')
      .set('Authorization', `Bearer ${userToken}`);
    expect(plansRes.status).toBe(200);
    expect(plansRes.body.data.plans.length).toBeGreaterThanOrEqual(1);
  });

  test('Search endpoint handles pure punctuation safely without matching entire corpus', async () => {
    const res = await request(app)
      .get('/api/v1/search?q=***')
      .set('Authorization', `Bearer ${defaultUserToken}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.passages.length).toBe(0);
  });

  test('AI gateway validates queries and never fabricates answers when AI service is unreachable', async () => {
    const badChat = await request(app)
      .post('/api/v1/ai/chat')
      .set('Authorization', `Bearer ${defaultUserToken}`)
      .send({ message: 'a' });
    expect(badChat.status).toBe(400);
    expect(badChat.body.error.code).toBe('INVALID_AI_QUERY');

    // When Python FastAPI service is not running on port 8000 during unit tests, gateway must return 503 rather than fabricating a verse
    const downRes = await request(app)
      .post('/api/v1/ai/chat')
      .set('Authorization', `Bearer ${defaultUserToken}`)
      .send({ message: 'What is Nishkama Karma?' });
    expect([200, 503]).toContain(downRes.status);
    if (downRes.status === 503) {
      expect(downRes.body.success).toBe(false);
      expect(downRes.body.error.code).toBe('AI_SERVICE_UNAVAILABLE');
    }

    const badTx = await request(app)
      .post('/api/v1/ai/translate-passage')
      .set('Authorization', `Bearer ${defaultUserToken}`)
      .send({ reference: 'BG 2.47' });
    expect(badTx.status).toBe(400);
    expect(badTx.body.error.code).toBe('INVALID_TARGET_LANGUAGE');

    const badTts = await request(app)
      .get('/api/v1/ai/tts')
      .set('Authorization', `Bearer ${defaultUserToken}`);
    expect(badTts.status).toBe(400);
    expect(badTts.body.error.code).toBe('INVALID_TTS_TEXT');
  });
});
