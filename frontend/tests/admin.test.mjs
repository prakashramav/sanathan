import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hasEditorialAccess,
  hasFullAdminAccess,
  normalizeAdminMetrics,
  normalizeUserStats,
  formatBookSuggestionItem,
  formatReviewItem,
  formatAuditLogItem,
  validateDecisionInput,
} from '../utils/adminHelpers.js';

test('role permission helpers separate editorial reviewers from full admins and standard users', () => {
  assert.equal(hasEditorialAccess(null), false);
  assert.equal(hasEditorialAccess({ role: 'user' }), false);
  assert.equal(hasEditorialAccess({ role: 'premium_user' }), false);
  assert.equal(hasEditorialAccess({ role: 'reviewer' }), true);
  assert.equal(hasEditorialAccess({ role: 'editor' }), true);
  assert.equal(hasEditorialAccess({ role: 'admin' }), true);

  assert.equal(hasFullAdminAccess({ role: 'reviewer' }), false);
  assert.equal(hasFullAdminAccess({ role: 'editor' }), false);
  assert.equal(hasFullAdminAccess({ role: 'admin' }), true);
  assert.equal(hasFullAdminAccess({ role: 'super_admin' }), true);
});

test('normalizeAdminMetrics defaults cleanly to zero without demo metric placeholders', () => {
  assert.deepEqual(normalizeAdminMetrics(null), {
    totalScriptures: 0,
    totalPassages: 0,
    totalTranslations: 0,
    pendingReviews: 0,
  });

  assert.deepEqual(
    normalizeAdminMetrics({
      totalScriptures: 3,
      totalPassages: 50,
      totalTranslations: 150,
      pendingReviews: 2,
    }),
    {
      totalScriptures: 3,
      totalPassages: 50,
      totalTranslations: 150,
      pendingReviews: 2,
    }
  );
});

test('formatReviewItem and formatAuditLogItem hydrate backend payloads cleanly', () => {
  const formatted = formatReviewItem({
    _id: 'rev-101',
    entityType: 'Translation',
    entityId: 'trans-1',
    status: 'PENDING',
    comments: 'Check diacritics.',
    sourceVerified: true,
    orthographyVerified: false,
    submittedBy: { name: 'Acharya Ramanathan', role: 'reviewer' },
    entitySummary: {
      reference: 'BG 4.8',
      title: 'Bhagavad Gita',
      language: 'English',
      authorOrTranslator: 'Swami Swarupananda',
      sourceAttribution: 'Advaita Ashrama 1909',
      previewText: 'For the protection of the good...',
    },
  });

  assert.equal(formatted.id, 'rev-101');
  assert.equal(formatted.reference, 'BG 4.8');
  assert.equal(formatted.submittedText, 'For the protection of the good...');
  assert.equal(formatted.translator, 'Swami Swarupananda');
  assert.match(formatted.verificationSummary, /Source Verified/);

  const audit = formatAuditLogItem({
    _id: 'log-1',
    action: 'REVIEW_APPROVED',
    targetEntity: 'Translation',
    targetId: 'trans-1',
    userId: { name: 'Dr. Vidya Bhushan', role: 'admin' },
    metadata: { comments: 'Verified authentic.' },
    createdAt: '2026-11-27T05:00:00.000Z',
  });

  assert.equal(audit.action, 'REVIEW_APPROVED');
  assert.equal(audit.user, 'Dr. Vidya Bhushan (admin)');
  assert.equal(audit.comments, 'Verified authentic.');
});

test('validateDecisionInput requires reviewer comments for rejection and change requests', () => {
  assert.equal(validateDecisionInput('APPROVED', '').valid, true);
  assert.equal(validateDecisionInput('REJECTED', '   ').valid, false);
  assert.equal(validateDecisionInput('CHANGES_REQUESTED', '').valid, false);
  assert.equal(validateDecisionInput('REJECTED', 'Mistranslated second pada').comments, 'Mistranslated second pada');
  assert.equal(validateDecisionInput('INVALID_ACTION', 'note').valid, false);
});

test('normalizeUserStats and formatBookSuggestionItem format user metrics and reader requests cleanly', () => {
  assert.deepEqual(normalizeUserStats(null), {
    totalUsers: 0,
    premiumUsers: 0,
    standardUsers: 0,
    editorialUsers: 0,
    adminUsers: 0,
    activeUsers7d: 0,
    newUsers7d: 0,
    openBookSuggestions: 0,
    totalBookSuggestions: 0,
  });

  const stats = normalizeUserStats({
    totalUsers: 1200,
    premiumUsers: 45,
    standardUsers: 1150,
    activeUsers7d: 310,
    newUsers7d: 88,
    openBookSuggestions: 4,
    totalBookSuggestions: 9,
  });
  assert.equal(stats.totalUsers, 1200);
  assert.equal(stats.activeUsers7d, 310);
  assert.equal(stats.openBookSuggestions, 4);

  const formatted = formatBookSuggestionItem({
    _id: 'sug-1',
    bookTitle: 'Ashtavakra Gita',
    authorOrTradition: 'Sage Ashtavakra',
    preferredLanguage: 'te',
    category: 'Darshana',
    status: 'NEW',
    userId: { name: 'Kaveri', email: 'kaveri@example.com' },
  });
  assert.equal(formatted.bookTitle, 'Ashtavakra Gita');
  assert.equal(formatted.submitterName, 'Kaveri');
  assert.equal(formatted.status, 'NEW');
});
