/**
 * Pure formatting and permission helpers for the Bhagavad Gita Data Ingestion Workspace (/admin/ingestion).
 */

export const INGESTION_READ_ROLES = ['reviewer', 'editor', 'admin', 'super_admin'];
export const INGESTION_WRITE_ROLES = ['editor', 'admin', 'super_admin'];
export const INGESTION_APPROVE_ROLES = ['reviewer', 'admin', 'super_admin'];

export const BG_700_EXPECTED_COUNTS = [
  47, 72, 43, 42, 29, 47, 30, 28, 34,
  42, 55, 20, 34, 27, 20, 24, 28, 78,
];

export function canViewIngestion(user) {
  return Boolean(user && INGESTION_READ_ROLES.includes(user.role));
}

export function canOperateIngestion(user) {
  return Boolean(user && INGESTION_WRITE_ROLES.includes(user.role));
}

export function canApproveIngestion(user) {
  return Boolean(user && INGESTION_APPROVE_ROLES.includes(user.role));
}

export function parseTargetChaptersInput(preset = 'pilot_ch1', customCsv = '') {
  if (preset === 'pilot_ch1') return [1];
  if (preset === 'all_18') return Array.from({ length: 18 }, (_, i) => i + 1);
  if (preset === 'ch13_check') return [13];

  const nums = String(customCsv)
    .split(',')
    .map((s) => parseInt(s.trim(), 10))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 18);

  return [...new Set(nums)].sort((a, b) => a - b);
}

export function getSourceGateBadge(source) {
  if (!source) {
    return { label: 'UNSELECTED', tone: 'neutral', allowed: false };
  }
  if (source.ingestionAllowed && source.verificationStatus === 'APPROVED' && source.commercialUseAllowed) {
    return { label: 'APPROVED — COMMERCIAL OK', tone: 'approved', allowed: true };
  }
  if (source.verificationStatus === 'CONDITIONAL') {
    return { label: 'CONDITIONAL — HELD', tone: 'warning', allowed: false };
  }
  return {
    label: `BLOCKED (${source.verificationStatus || 'REJECTED'})`,
    tone: 'blocked',
    allowed: false,
  };
}

export function getBatchStatusTone(status) {
  switch (status) {
    case 'VALIDATED':
    case 'REVIEW_SUBMITTED':
    case 'APPROVED':
      return 'emerald';
    case 'EXTRACTED':
    case 'UPLOADED':
    case 'CREATED':
      return 'amber';
    case 'EXTRACTING':
    case 'VALIDATING':
      return 'blue';
    case 'FAILED':
      return 'red';
    case 'ROLLED_BACK':
    default:
      return 'stone';
  }
}

export function isBatchPollingRequired(status) {
  return status === 'EXTRACTING' || status === 'VALIDATING' || status === 'UPLOADING';
}
