/**
 * Pure formatting and validation helpers for the Editorial Admin CMS.
 * Eliminates hardcoded demo review arrays and enforces real role & comment checks.
 */

export const EDITORIAL_ROLES = ['reviewer', 'editor', 'admin', 'super_admin'];
export const ADMIN_ROLES = ['admin', 'super_admin'];
export const BOOK_SUGGESTION_STATUSES = ['ALL', 'NEW', 'UNDER_REVIEW', 'PLANNED', 'ADDED', 'DECLINED'];

export function hasEditorialAccess(user) {
  return Boolean(user && EDITORIAL_ROLES.includes(user.role));
}

export function hasFullAdminAccess(user) {
  return Boolean(user && ADMIN_ROLES.includes(user.role));
}

export function normalizeAdminMetrics(metrics) {
  const source = metrics && typeof metrics === 'object' ? metrics : {};
  const toNonNegInt = (value) => {
    const num = Number(value);
    return Number.isFinite(num) && num >= 0 ? num : 0;
  };

  return {
    totalScriptures: toNonNegInt(source.totalScriptures),
    totalPassages: toNonNegInt(source.totalPassages),
    totalTranslations: toNonNegInt(source.totalTranslations),
    pendingReviews: toNonNegInt(source.pendingReviews),
  };
}

export function formatReviewItem(review) {
  const summary = review?.entitySummary && typeof review.entitySummary === 'object' ? review.entitySummary : {};
  const submittedByName = review?.submittedBy?.name || review?.submittedBy?.email || 'Contributor';
  const reviewerName = review?.reviewerId?.name || null;

  const verificationParts = [
    review?.sourceVerified ? 'Source Verified' : 'Needs Source Check',
    review?.orthographyVerified ? 'Orthography Verified' : 'Pending Orthography Check',
  ];

  return {
    id: review?._id || '',
    entityType: review?.entityType || 'Content',
    entityId: review?.entityId || '',
    reference: summary.reference || `${review?.entityType || 'Item'} (${review?.entityId || ''})`,
    title: summary.title || review?.entityType || 'Editorial Submission',
    language: summary.language || 'Sanskrit / Vernacular',
    translator: summary.authorOrTranslator || submittedByName,
    submittedByName,
    reviewerName,
    submittedText: summary.previewText || review?.comments || 'No excerpt available for preview.',
    submissionNotes: review?.comments || '',
    sourceAttribution: summary.sourceAttribution || verificationParts.join(' • '),
    verificationSummary: verificationParts.join(' • '),
    rawSourceText: summary.rawSourceText || '',
    transliteration: summary.transliteration || '',
    teluguScript: summary.teluguScript || '',
    canonicalVerseId: summary.canonicalVerseId || '',
    isOcrDerived: Boolean(summary.isOcrDerived),
    isMachineGenerated: Boolean(summary.isMachineGenerated),
    status: review?.status || 'PENDING',
    orthographyVerified: Boolean(review?.orthographyVerified),
    sourceVerified: Boolean(review?.sourceVerified),
    decidedAt: review?.decidedAt || null,
    createdAt: review?.createdAt || null,
  };
}

export function formatAuditLogItem(log) {
  const actorName = log?.userId?.name || log?.userId?.email || 'System';
  const actorRole = log?.userId?.role || '';
  const targetLabel = `${log?.targetEntity || 'Entity'}${log?.targetId ? ` (${log.targetId})` : ''}`;
  const reviewerNotes = log?.metadata && typeof log.metadata === 'object' ? log.metadata.comments || '' : '';

  return {
    id: log?._id || `${log?.action || 'LOG'}-${log?.createdAt || ''}`,
    action: log?.action || 'ACTION',
    user: actorRole ? `${actorName} (${actorRole})` : actorName,
    entity: targetLabel,
    comments: reviewerNotes,
    createdAt: log?.createdAt || null,
  };
}

export function validateDecisionInput(decision, comments = '') {
  const validDecisions = ['APPROVED', 'REJECTED', 'CHANGES_REQUESTED'];
  if (!validDecisions.includes(decision)) {
    return { valid: false, message: 'Unsupported review decision.' };
  }

  const trimmed = typeof comments === 'string' ? comments.trim() : '';
  if ((decision === 'REJECTED' || decision === 'CHANGES_REQUESTED') && !trimmed) {
    return {
      valid: false,
      message: 'Please enter reviewer comments explaining why this submission is rejected or needs changes.',
    };
  }

  if (trimmed.length > 2000) {
    return {
      valid: false,
      message: 'Reviewer comments cannot exceed 2000 characters.',
    };
  }

  return { valid: true, comments: trimmed };
}

export function normalizeUserStats(metrics) {
  const source = metrics && typeof metrics === 'object' ? metrics : {};
  const toNonNegInt = (value) => {
    const num = Number(value);
    return Number.isFinite(num) && num >= 0 ? num : 0;
  };

  return {
    totalUsers: toNonNegInt(source.totalUsers),
    premiumUsers: toNonNegInt(source.premiumUsers),
    standardUsers: toNonNegInt(source.standardUsers),
    editorialUsers: toNonNegInt(source.editorialUsers),
    adminUsers: toNonNegInt(source.adminUsers),
    activeUsers7d: toNonNegInt(source.activeUsers7d),
    newUsers7d: toNonNegInt(source.newUsers7d),
    openBookSuggestions: toNonNegInt(source.openBookSuggestions),
    totalBookSuggestions: toNonNegInt(source.totalBookSuggestions),
  };
}

export function formatBookSuggestionItem(item) {
  const authorName = item?.userId?.name || item?.submitterName || 'Reader';
  const email = item?.userId?.email || item?.submitterEmail || '';
  return {
    id: item?._id || '',
    bookTitle: item?.bookTitle || 'Untitled Suggestion',
    authorOrTradition: item?.authorOrTradition || '',
    preferredLanguage: item?.preferredLanguage || 'en',
    category: item?.category || 'Sacred Scripture',
    sourceLinkOrEdition: item?.sourceLinkOrEdition || '',
    reason: item?.reason || '',
    submitterName: authorName,
    submitterEmail: email,
    status: item?.status || 'NEW',
    adminNotes: item?.adminNotes || '',
    reviewedByName: item?.reviewedBy?.name || null,
    createdAt: item?.createdAt || null,
    reviewedAt: item?.reviewedAt || null,
  };
}
