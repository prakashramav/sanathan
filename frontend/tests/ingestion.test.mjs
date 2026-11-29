import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canViewIngestion,
  canOperateIngestion,
  canApproveIngestion,
  parseTargetChaptersInput,
  getSourceGateBadge,
  getBatchStatusTone,
  isBatchPollingRequired,
} from '../utils/ingestionHelpers.js';

test('canViewIngestion & canOperateIngestion enforce editor vs reviewer vs user roles', () => {
  assert.equal(canViewIngestion(null), false);
  assert.equal(canViewIngestion({ role: 'user' }), false);
  assert.equal(canViewIngestion({ role: 'reviewer' }), true);
  assert.equal(canOperateIngestion({ role: 'reviewer' }), false);
  assert.equal(canOperateIngestion({ role: 'editor' }), true);
  assert.equal(canOperateIngestion({ role: 'admin' }), true);
  assert.equal(canApproveIngestion({ role: 'editor' }), false);
  assert.equal(canApproveIngestion({ role: 'reviewer' }), true);
  assert.equal(canApproveIngestion({ role: 'admin' }), true);
});

test('parseTargetChaptersInput resolves presets and deduplicates custom CSV chapters', () => {
  assert.deepEqual(parseTargetChaptersInput('pilot_ch1'), [1]);
  assert.deepEqual(parseTargetChaptersInput('ch13_check'), [13]);
  assert.equal(parseTargetChaptersInput('all_18').length, 18);
  assert.deepEqual(parseTargetChaptersInput('custom', '4, 1, 18, 99, 1, -2'), [1, 4, 18]);
});

test('getSourceGateBadge reflects approved vs blocked vs conditional sources', () => {
  assert.equal(getSourceGateBadge(null).allowed, false);
  assert.equal(
    getSourceGateBadge({
      ingestionAllowed: true,
      verificationStatus: 'APPROVED',
      commercialUseAllowed: true,
    }).allowed,
    true
  );
  assert.equal(
    getSourceGateBadge({
      ingestionAllowed: false,
      verificationStatus: 'REJECTED',
      commercialUseAllowed: false,
    }).allowed,
    false
  );
  assert.equal(
    getSourceGateBadge({
      ingestionAllowed: false,
      verificationStatus: 'CONDITIONAL',
      commercialUseAllowed: true,
    }).tone,
    'warning'
  );
});

test('isBatchPollingRequired detects active background processing states', () => {
  assert.equal(isBatchPollingRequired('EXTRACTING'), true);
  assert.equal(isBatchPollingRequired('VALIDATING'), true);
  assert.equal(isBatchPollingRequired('VALIDATED'), false);
  assert.equal(getBatchStatusTone('APPROVED'), 'emerald');
});
