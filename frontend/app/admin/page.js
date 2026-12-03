'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  Check,
  X,
  AlertCircle,
  RefreshCw,
  Loader2,
  LogIn,
  Lock,
  MessageSquare,
  RotateCcw,
  Users,
  BookPlus,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { api, extractApiError } from '@/services/api';
import OmLoader from '@/components/common/OmLoader';
import {
  hasEditorialAccess,
  hasFullAdminAccess,
  BOOK_SUGGESTION_STATUSES,
  normalizeAdminMetrics,
  normalizeUserStats,
  formatBookSuggestionItem,
  formatReviewItem,
  formatAuditLogItem,
  validateDecisionInput,
} from '@/utils/adminHelpers';
import { canApproveIngestion } from '@/utils/ingestionHelpers';

const STATUS_TABS = [
  { key: 'PENDING', label: 'Pending Review' },
  { key: 'CHANGES_REQUESTED', label: 'Changes Requested' },
  { key: 'APPROVED', label: 'Approved' },
  { key: 'REJECTED', label: 'Rejected' },
  { key: 'ALL', label: 'All Submissions' },
];

export default function AdminCmsPage() {
  const { user, loading: authLoading } = useAuth();
  const canReview = hasEditorialAccess(user);
  const canViewFullAudit = hasFullAdminAccess(user);
  const canBatchApprove = canApproveIngestion(user);

  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [metrics, setMetrics] = useState(() => normalizeAdminMetrics(null));
  const [userStats, setUserStats] = useState(() => normalizeUserStats(null));
  const [serverMeta, setServerMeta] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [pendingBatches, setPendingBatches] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [suggestionCounts, setSuggestionCounts] = useState({
    NEW: 0,
    UNDER_REVIEW: 0,
    PLANNED: 0,
    ADDED: 0,
    DECLINED: 0,
    total: 0,
  });
  const [suggestionFilter, setSuggestionFilter] = useState('ALL');
  const [suggestionNoteDrafts, setSuggestionNoteDrafts] = useState({});
  const [updatingSuggestionId, setUpdatingSuggestionId] = useState('');
  const [batchApprovalNote, setBatchApprovalNote] = useState('Verified Sanskrit, English, Telugu, and Hindi sources for publication.');
  const [confirmBatchId, setConfirmBatchId] = useState('');
  const [approvingBatchId, setApprovingBatchId] = useState('');

  // Draft reviewer feedback state keyed by review id
  const [commentDrafts, setCommentDrafts] = useState({});
  const [verificationDrafts, setVerificationDrafts] = useState({});

  const [loadingData, setLoadingData] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [actionBanner, setActionBanner] = useState(null); // { type: 'success' | 'error', message: string }
  const [decidingReviewId, setDecidingReviewId] = useState(null);

  const loadAdminData = useCallback(async () => {
    if (!canReview) return;

    setLoadingData(true);
    setLoadError('');

    const requests = [
      api.get('/admin/analytics'),
      api.get(`/admin/reviews?status=${encodeURIComponent(statusFilter)}`),
      api.get('/admin/ingestion/batches').catch(() => ({ success: false })),
      api.get(`/admin/suggestions?status=${encodeURIComponent(suggestionFilter)}`).catch(() => ({ success: false })),
    ];

    if (canViewFullAudit) {
      requests.push(api.get('/admin/audit-logs?page=1&limit=25'));
    }

    const [anRes, revRes, batchRes, suggRes, auditRes] = await Promise.all(requests);
    const errors = [];

    if (anRes.success && anRes.data) {
      setMetrics(normalizeAdminMetrics(anRes.data.metrics));
      setUserStats(normalizeUserStats(anRes.data.metrics));
      setServerMeta(anRes.data.serverMeta || null);
      if (!canViewFullAudit && Array.isArray(anRes.data.recentAuditLogs)) {
        setAuditLogs(anRes.data.recentAuditLogs.map(formatAuditLogItem));
      }
    } else {
      errors.push(`Analytics: ${extractApiError(anRes, 'Could not load editorial metrics.')}`);
    }

    if (revRes.success && Array.isArray(revRes.data?.reviews)) {
      const formatted = revRes.data.reviews.map(formatReviewItem);
      setReviews(formatted);
      setVerificationDrafts((prev) => {
        const next = { ...prev };
        for (const item of formatted) {
          if (!next[item.id]) {
            next[item.id] = {
              sourceVerified: item.sourceVerified,
              orthographyVerified: item.orthographyVerified,
            };
          }
        }
        return next;
      });
    } else {
      errors.push(`Reviews: ${extractApiError(revRes, 'Could not load editorial review queue.')}`);
    }

    if (batchRes?.success && Array.isArray(batchRes.data?.batches)) {
      setPendingBatches(batchRes.data.batches.filter((b) => b.status === 'REVIEW_SUBMITTED'));
    } else {
      setPendingBatches([]);
    }

    if (suggRes?.success && Array.isArray(suggRes.data?.suggestions)) {
      setSuggestions(suggRes.data.suggestions.map(formatBookSuggestionItem));
      if (suggRes.data.countsByStatus) {
        setSuggestionCounts(suggRes.data.countsByStatus);
      }
    } else {
      setSuggestions([]);
    }

    if (canViewFullAudit && auditRes) {
      if (auditRes.success && Array.isArray(auditRes.data?.logs)) {
        setAuditLogs(auditRes.data.logs.map(formatAuditLogItem));
      } else {
        errors.push(`Audit Logs: ${extractApiError(auditRes, 'Could not load system audit history.')}`);
      }
    }

    if (errors.length > 0) {
      setLoadError(errors.join(' '));
    }

    setLoadingData(false);
  }, [canReview, canViewFullAudit, statusFilter, suggestionFilter]);

  useEffect(() => {
    if (!authLoading && canReview) {
      loadAdminData();
    }
  }, [authLoading, canReview, loadAdminData]);

  const handleSuggestionStatusUpdate = async (suggestion, nextStatus) => {
    if (!canViewFullAudit || !suggestion?.id) return;
    setUpdatingSuggestionId(suggestion.id);
    setActionBanner(null);

    const noteDraft =
      suggestionNoteDrafts[suggestion.id] !== undefined
        ? suggestionNoteDrafts[suggestion.id]
        : suggestion.adminNotes || '';

    const res = await api.patch(`/admin/suggestions/${suggestion.id}`, {
      status: nextStatus,
      adminNotes: noteDraft.trim(),
    });

    if (res.success) {
      setActionBanner({
        type: 'success',
        message: `Book suggestion "${suggestion.bookTitle}" updated to ${nextStatus}.`,
      });
      await loadAdminData();
    } else {
      setActionBanner({
        type: 'error',
        message: extractApiError(res, 'Could not update book suggestion status.'),
      });
    }
    setUpdatingSuggestionId('');
  };

  const handleDecision = async (review, decision) => {
    const rawComments = commentDrafts[review.id] ?? '';
    const validation = validateDecisionInput(decision, rawComments);
    if (!validation.valid) {
      setActionBanner({ type: 'error', message: validation.message });
      return;
    }

    const verification = verificationDrafts[review.id] || {
      sourceVerified: review.sourceVerified,
      orthographyVerified: review.orthographyVerified,
    };

    setDecidingReviewId(review.id);
    setActionBanner(null);

    const res = await api.post(`/admin/reviews/${review.id}/decide`, {
      decision,
      comments: validation.comments,
      sourceVerified: verification.sourceVerified,
      orthographyVerified: verification.orthographyVerified,
    });

    if (res.success) {
      setCommentDrafts((prev) => {
        const next = { ...prev };
        delete next[review.id];
        return next;
      });
      setActionBanner({
        type: 'success',
        message: `${review.reference} marked as ${decision}. Queue and audit history refreshed.`,
      });
      await loadAdminData();
    } else {
      setActionBanner({
        type: 'error',
        message: extractApiError(res, `Failed to record ${decision} decision.`),
      });
    }

    setDecidingReviewId(null);
  };

  const handleApproveBatchFromCms = async (batch) => {
    if (!canBatchApprove || !batch?._id) return;
    if (confirmBatchId !== batch._id) {
      setActionBanner({ type: 'error', message: `Check confirmation for "${batch.batchLabel}" before batch approval.` });
      return;
    }
    if (batchApprovalNote.trim().length < 5) {
      setActionBanner({ type: 'error', message: 'Enter reviewer notes (min 5 characters) before batch approval.' });
      return;
    }

    setApprovingBatchId(batch._id);
    setActionBanner(null);

    const res = await api.post(
      `/admin/ingestion/${batch._id}/approve-batch`,
      {
        confirmApprove: true,
        reviewComments: batchApprovalNote.trim(),
        orthographyVerified: true,
        sourceVerified: true,
        consolidateGitaPrimaryEdition: true,
      },
      { timeoutMs: 60000 }
    );

    if (res.success) {
      setConfirmBatchId('');
      setActionBanner({
        type: 'success',
        message: `Batch "${batch.batchLabel}" approved cleanly (${res.data?.passagesPublished || 0} passages & ${res.data?.translationsPublished || 0} translations published).`,
      });
      await loadAdminData();
    } else {
      setActionBanner({
        type: 'error',
        message: extractApiError(res, 'Batch approval failed.'),
      });
    }
    setApprovingBatchId('');
  };

  if (authLoading) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <OmLoader size="lg" message="Verifying editorial permissions..." />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="bg-white dark:bg-[#1A1816] rounded-3xl border border-stone-200 dark:border-stone-800 p-10 text-center shadow-card space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 flex items-center justify-center mx-auto">
            <LogIn className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-stone-900 dark:text-stone-100">
              Editorial Authentication Required
            </h1>
            <p className="text-sm text-stone-600 dark:text-stone-400 max-w-md mx-auto">
              Sign in with an authorized reviewer, editor, or administrator account to review scripture submissions and audit logs.
            </p>
          </div>
          <Link
            href="/auth/login"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition-colors"
          >
            <LogIn className="w-4 h-4" />
            <span>Sign In</span>
          </Link>
        </div>
      </div>
    );
  }

  if (!canReview) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="bg-white dark:bg-[#1A1816] rounded-3xl border border-red-200 dark:border-red-900/60 p-10 text-center shadow-card space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-400 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="font-serif text-2xl font-bold text-stone-900 dark:text-stone-100">
            Editorial Permission Required
          </h1>
          <p className="text-sm text-stone-600 dark:text-stone-400 max-w-md mx-auto">
            Your account ({user.email}) holds the <span className="font-mono font-semibold">{user.role}</span> role. Content review and governance actions require <span className="font-mono">reviewer</span>, <span className="font-mono">editor</span>, or <span className="font-mono">admin</span> permissions.
          </p>
          <div className="pt-2">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-stone-900 text-white dark:bg-stone-800 text-xs font-semibold hover:bg-black transition-colors"
            >
              <span>Return to Study Dashboard</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-200 dark:border-stone-800 pb-6">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
            <ShieldCheck className="w-4 h-4" />
            <span>Administrative CMS &amp; Editorial Gateway</span>
          </div>
          <h1 className="font-serif text-3xl font-bold text-stone-900 dark:text-stone-100 mt-1">
            Scripture Review &amp; Governance
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500">
          {serverMeta && (
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-mono">
              {serverMeta.role === 'admin-server'
                ? `Dedicated Admin Server :${serverMeta.port}`
                : `API Port :${serverMeta.port}`}
            </span>
          )}
          <span className="px-2.5 py-1 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 font-mono">
            Role: {user.role}
          </span>
          <span>
            Workflow: <strong>DRAFT ➔ REVIEW ➔ APPROVED ➔ PUBLISHED</strong>
          </span>
          <Link
            href="/admin/ingestion"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white font-semibold hover:bg-amber-700"
          >
            <span>Data Ingestion</span>
          </Link>
          <button
            onClick={loadAdminData}
            disabled={loadingData}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:border-amber-600 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Global Error / Feedback Banners */}
      {loadError && (
        <div className="rounded-2xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-red-800 dark:text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{loadError}</span>
          </div>
          <button
            onClick={loadAdminData}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 self-start sm:self-auto"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {actionBanner && (
        <div
          role="status"
          className={`rounded-2xl border p-4 flex items-center justify-between gap-3 text-xs ${
            actionBanner.type === 'error'
              ? 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300'
              : 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
          }`}
        >
          <span>{actionBanner.message}</span>
          <button
            onClick={() => setActionBanner(null)}
            aria-label="Dismiss notification"
            className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        <div className="p-5 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 space-y-1">
          <p className="text-xs text-stone-500 font-medium">Published Scriptures</p>
          <p className="text-2xl font-bold text-stone-900 dark:text-stone-100 font-mono">{metrics.totalScriptures}</p>
        </div>
        <div className="p-5 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 space-y-1">
          <p className="text-xs text-stone-500 font-medium">Published Verses</p>
          <p className="text-2xl font-bold text-stone-900 dark:text-stone-100 font-mono">{metrics.totalPassages}</p>
        </div>
        <div className="p-5 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 space-y-1">
          <p className="text-xs text-stone-500 font-medium">Verified Translations</p>
          <p className="text-2xl font-bold text-stone-900 dark:text-stone-100 font-mono">{metrics.totalTranslations}</p>
        </div>
        <div className="p-5 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 space-y-1">
          <p className="text-xs text-stone-500 font-medium">Pending Reviews</p>
          <p className="text-2xl font-bold text-amber-600 font-mono">{metrics.pendingReviews}</p>
        </div>
      </div>

      {/* Reader Users Count & Book Requests Overview (Admin Role) */}
      {canViewFullAudit && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
          <div className="p-5 rounded-2xl bg-white dark:bg-[#1A1816] border border-emerald-200/80 dark:border-emerald-900/50 space-y-1">
            <p className="text-xs text-stone-500 font-medium flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-emerald-600" />
              <span>Total Registered Users</span>
            </p>
            <p className="text-2xl font-bold text-stone-900 dark:text-stone-100 font-mono">
              {userStats.totalUsers}
            </p>
            <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
              +{userStats.newUsers7d} new in last 7 days
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 space-y-1">
            <p className="text-xs text-stone-500 font-medium">Active Readers (7d)</p>
            <p className="text-2xl font-bold text-stone-900 dark:text-stone-100 font-mono">
              {userStats.activeUsers7d}
            </p>
            <p className="text-[11px] text-stone-500">
              Standard Readers: {userStats.standardUsers}
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 space-y-1">
            <p className="text-xs text-stone-500 font-medium">Premium &amp; Admin Seats</p>
            <p className="text-2xl font-bold text-amber-700 dark:text-amber-400 font-mono">
              {userStats.premiumUsers}
            </p>
            <p className="text-[11px] text-stone-500">
              Editorial: {userStats.editorialUsers} • Admins: {userStats.adminUsers}
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-white dark:bg-[#1A1816] border border-amber-200/80 dark:border-amber-900/50 space-y-1">
            <p className="text-xs text-stone-500 font-medium flex items-center gap-1.5">
              <BookPlus className="w-3.5 h-3.5 text-amber-600" />
              <span>Reader Book Suggestions</span>
            </p>
            <p className="text-2xl font-bold text-amber-600 font-mono">
              {userStats.openBookSuggestions}
            </p>
            <p className="text-[11px] text-stone-500">
              {userStats.totalBookSuggestions} total requests submitted
            </p>
          </div>
        </div>
      )}

      {/* Pending Ingestion Batches (1-Click Batch Approval instead of approving 2,600+ items one by one) */}
      {canBatchApprove && pendingBatches.length > 0 && (
        <div className="p-5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-lg font-bold text-emerald-950 dark:text-emerald-200">
                Staged Ingestion Batches ({pendingBatches.length} Ready for Batch Approval)
              </h2>
              <p className="text-xs text-emerald-800 dark:text-emerald-300">
                Approve each verified corpus batch in one step (snapshots ContentVersion &amp; consolidates chapters cleanly) instead of approving verses one by one below.
              </p>
            </div>
            <Link
              href="/admin/ingestion"
              className="px-3 py-1.5 rounded-xl bg-white dark:bg-stone-900 border border-emerald-300 dark:border-emerald-700 text-xs font-semibold text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 self-start sm:self-auto"
            >
              Inspect in Ingestion Pipeline
            </Link>
          </div>

          <input
            type="text"
            value={batchApprovalNote}
            onChange={(e) => setBatchApprovalNote(e.target.value)}
            placeholder="Editorial sign-off comment for batch approval..."
            className="w-full rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs"
          />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {pendingBatches.map((batch) => (
              <div
                key={batch._id}
                className="p-4 rounded-xl bg-white dark:bg-[#1A1816] border border-emerald-200 dark:border-emerald-800/70 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-stone-900 dark:text-stone-100">{batch.batchLabel}</div>
                    <div className="font-mono text-[11px] text-stone-500">
                      {batch.batchCode} • {batch.stagedPassageCount ?? batch.stagedPassageIds?.length ?? 0}v / {batch.stagedTranslationCount ?? batch.stagedTranslationIds?.length ?? 0}t
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                    {batch.status}
                  </span>
                </div>
                <label className="flex items-center gap-2 text-[11px] text-stone-600 dark:text-stone-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmBatchId === batch._id}
                    onChange={(e) => setConfirmBatchId(e.target.checked ? batch._id : '')}
                    className="rounded border-stone-400"
                  />
                  <span>Confirm preview &amp; licenses verified for this batch</span>
                </label>
                <button
                  onClick={() => handleApproveBatchFromCms(batch)}
                  disabled={approvingBatchId === batch._id}
                  className="w-full py-2 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {approvingBatchId === batch._id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  <span>Approve Batch &amp; Publish</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Editorial Review Queue */}
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-serif text-xl font-bold text-stone-900 dark:text-stone-100">
            Editorial Content Review Queue
          </h2>

          <div className="flex flex-wrap items-center gap-1.5">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setStatusFilter(tab.key)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  statusFilter === tab.key
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white dark:bg-[#1A1816] text-stone-600 dark:text-stone-300 border-stone-200 dark:border-stone-800 hover:border-amber-500'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {loadingData && reviews.length === 0 ? (
          <OmLoader size="md" message="Loading submissions from backend..." />
        ) : reviews.length === 0 ? (
          <div className="p-10 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 text-center space-y-2">
            <p className="text-sm font-medium text-stone-700 dark:text-stone-300">
              No submissions found in the {statusFilter === 'ALL' ? 'archive' : `${statusFilter} queue`}.
            </p>
            <p className="text-xs text-stone-500">
              New translation or passage submissions awaiting editorial verification will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {reviews.map((rev) => {
              const verification = verificationDrafts[rev.id] || {
                sourceVerified: rev.sourceVerified,
                orthographyVerified: rev.orthographyVerified,
              };
              const isPending = rev.status === 'PENDING';
              const isBusy = decidingReviewId === rev.id;

              return (
                <div
                  key={rev.id}
                  className="p-6 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 space-y-4 shadow-subtle"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-mono font-bold">
                        {rev.entityType}
                      </span>
                      <span className="font-mono font-bold text-stone-900 dark:text-stone-100">
                        {rev.reference}
                      </span>
                      <span className="text-stone-500">• {rev.title}</span>
                      <span className="text-amber-600 font-medium">({rev.language})</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-stone-500">
                        Submitted by <strong>{rev.submittedByName}</strong>
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          rev.status === 'APPROVED'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : rev.status === 'REJECTED'
                            ? 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300'
                            : rev.status === 'CHANGES_REQUESTED'
                            ? 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {rev.status}
                      </span>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-800/40 text-sm text-stone-800 dark:text-stone-200 leading-relaxed space-y-2">
                    <p>{rev.submittedText}</p>
                    {rev.transliteration && (
                      <p className="text-xs italic text-stone-500">{rev.transliteration}</p>
                    )}
                    {rev.rawSourceText && rev.rawSourceText !== rev.submittedText && (
                      <div className="p-2.5 rounded-lg bg-white dark:bg-stone-900 border border-stone-200/70 dark:border-stone-700 text-xs">
                        <span className="font-bold text-stone-500 block mb-0.5">Raw Sanskrit Comparison:</span>
                        <span className="font-sanskrit whitespace-pre-line">{rev.rawSourceText}</span>
                      </div>
                    )}
                    {rev.submissionNotes && rev.submissionNotes !== rev.submittedText && (
                      <p className="text-xs text-stone-500 pt-1">
                        Notes: {rev.submissionNotes}
                      </p>
                    )}
                  </div>

                  <div className="text-xs text-stone-500 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Attribution / Translator: <strong>{rev.translator}</strong>
                      {rev.sourceAttribution ? ` • ${rev.sourceAttribution}` : ''}
                    </span>
                    <span>{rev.verificationSummary}</span>
                  </div>

                  {isPending ? (
                    <div className="space-y-3 pt-3 border-t border-stone-100 dark:border-stone-800">
                      <div className="flex flex-wrap items-center gap-5 text-xs text-stone-700 dark:text-stone-300">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={verification.sourceVerified}
                            onChange={(e) =>
                              setVerificationDrafts((prev) => ({
                                ...prev,
                                [rev.id]: { ...verification, sourceVerified: e.target.checked },
                              }))
                            }
                            className="rounded border-stone-300 text-amber-600 focus:ring-amber-500"
                          />
                          <span>Source Edition Verified</span>
                        </label>
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={verification.orthographyVerified}
                            onChange={(e) =>
                              setVerificationDrafts((prev) => ({
                                ...prev,
                                [rev.id]: { ...verification, orthographyVerified: e.target.checked },
                              }))
                            }
                            className="rounded border-stone-300 text-amber-600 focus:ring-amber-500"
                          />
                          <span>Sanskrit / Vernacular Orthography Verified</span>
                        </label>
                      </div>

                      <div>
                        <label
                          htmlFor={`review-comments-${rev.id}`}
                          className="flex items-center gap-1.5 text-[11px] font-semibold text-stone-600 dark:text-stone-400 mb-1"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>Reviewer Comments (required when rejecting or requesting changes)</span>
                        </label>
                        <textarea
                          id={`review-comments-${rev.id}`}
                          rows={2}
                          value={commentDrafts[rev.id] || ''}
                          onChange={(e) =>
                            setCommentDrafts((prev) => ({ ...prev, [rev.id]: e.target.value }))
                          }
                          maxLength={2000}
                          placeholder="Document scholarly verification details, edition alignment, or required corrections..."
                          className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          onClick={() => handleDecision(rev, 'REJECTED')}
                          disabled={isBusy}
                          className="px-4 py-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                        <button
                          onClick={() => handleDecision(rev, 'CHANGES_REQUESTED')}
                          disabled={isBusy}
                          className="px-4 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Request Changes</span>
                        </button>
                        <button
                          onClick={() => handleDecision(rev, 'APPROVED')}
                          disabled={isBusy}
                          className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                          <span>Approve &amp; Publish</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="pt-2 border-t border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between text-xs text-stone-500">
                      <span>
                        Reviewed by <strong>{rev.reviewerName || 'Editorial Team'}</strong>
                      </span>
                      {rev.decidedAt && (
                        <span>Decided {new Date(rev.decidedAt).toLocaleString()}</span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Reader Book Suggestions Inbox */}
      <div className="space-y-4 pt-6 border-t border-stone-200 dark:border-stone-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
              <BookPlus className="w-5 h-5 text-amber-600" />
              <span>Reader Book Suggestions ({suggestionCounts.total || suggestions.length})</span>
            </h2>
            <p className="text-xs text-stone-500">
              Review scripture and book requests submitted by readers across the Library and Contact pages.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {BOOK_SUGGESTION_STATUSES.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setSuggestionFilter(st)}
                className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                  suggestionFilter === st
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white dark:bg-[#1A1816] text-stone-600 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-amber-500'
                }`}
              >
                {st.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        {suggestions.length === 0 ? (
          <div className="p-6 rounded-xl bg-stone-50 dark:bg-stone-800/30 border border-stone-200/60 dark:border-stone-800 text-xs text-stone-500">
            No reader book suggestions match this filter yet.
          </div>
        ) : (
          <div className="space-y-3">
            {suggestions.map((sug) => {
              const isBusySug = updatingSuggestionId === sug.id;
              return (
                <div
                  key={sug.id}
                  className="p-5 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 shadow-card space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-serif text-base font-bold text-stone-900 dark:text-stone-100">
                          {sug.bookTitle}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-[11px] font-semibold">
                          {sug.category}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 font-mono text-[11px]">
                          Lang: {sug.preferredLanguage}
                        </span>
                      </div>
                      <p className="text-stone-500">
                        Requested by <strong>{sug.submitterName}</strong>
                        {sug.submitterEmail ? ` (${sug.submitterEmail})` : ''}
                        {sug.authorOrTradition ? ` • Author/Tradition: ${sug.authorOrTradition}` : ''}
                      </p>
                    </div>

                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-200">
                      {sug.status}
                    </span>
                  </div>

                  {sug.reason && (
                    <p className="p-3 rounded-xl bg-[#FAF6F0] dark:bg-[#141211] text-stone-700 dark:text-stone-300">
                      {sug.reason}
                    </p>
                  )}

                  {sug.sourceLinkOrEdition && (
                    <p className="text-[11px] text-stone-500 font-mono">
                      Edition / Reference: {sug.sourceLinkOrEdition}
                    </p>
                  )}

                  {canViewFullAudit && (
                    <div className="pt-2 border-t border-stone-100 dark:border-stone-800 space-y-2">
                      <input
                        type="text"
                        value={
                          suggestionNoteDrafts[sug.id] !== undefined
                            ? suggestionNoteDrafts[sug.id]
                            : sug.adminNotes
                        }
                        onChange={(e) =>
                          setSuggestionNoteDrafts((prev) => ({
                            ...prev,
                            [sug.id]: e.target.value,
                          }))
                        }
                        placeholder="Admin notes (optional)..."
                        className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-1.5 text-xs"
                      />
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={isBusySug}
                          onClick={() => handleSuggestionStatusUpdate(sug, 'UNDER_REVIEW')}
                          className="px-3 py-1 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 font-semibold disabled:opacity-50"
                        >
                          Under Review
                        </button>
                        <button
                          type="button"
                          disabled={isBusySug}
                          onClick={() => handleSuggestionStatusUpdate(sug, 'PLANNED')}
                          className="px-3 py-1 rounded-lg border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 font-semibold disabled:opacity-50"
                        >
                          Mark Planned
                        </button>
                        <button
                          type="button"
                          disabled={isBusySug}
                          onClick={() => handleSuggestionStatusUpdate(sug, 'ADDED')}
                          className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50"
                        >
                          Mark Added
                        </button>
                        <button
                          type="button"
                          disabled={isBusySug}
                          onClick={() => handleSuggestionStatusUpdate(sug, 'DECLINED')}
                          className="px-3 py-1 rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 font-semibold disabled:opacity-50"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Audit Logs Trail */}
      <div className="space-y-4 pt-6 border-t border-stone-200 dark:border-stone-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif text-xl font-bold text-stone-900 dark:text-stone-100">
            Immutable Editorial Audit Trail
          </h2>
          <span className="text-xs text-stone-500">
            {canViewFullAudit ? 'Full System Audit History' : 'Editorial Review Audit History'}
          </span>
        </div>

        {auditLogs.length === 0 ? (
          <div className="p-6 rounded-xl bg-stone-50 dark:bg-stone-800/30 border border-stone-200/60 dark:border-stone-800 text-xs text-stone-500">
            No audit events recorded yet.
          </div>
        ) : (
          <div className="space-y-2 text-xs">
            {auditLogs.map((log) => (
              <div
                key={log.id}
                className="p-4 rounded-xl bg-stone-50 dark:bg-stone-800/30 border border-stone-200/60 dark:border-stone-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <div>
                    <span className="font-mono font-bold text-amber-700 dark:text-amber-400 mr-2">
                      {log.action}
                    </span>
                    <span className="text-stone-700 dark:text-stone-300">
                      {log.entity} by {log.user}
                    </span>
                  </div>
                  {log.comments && (
                    <p className="text-[11px] text-stone-500">
                      Comment: {log.comments}
                    </p>
                  )}
                </div>
                <span className="text-stone-400 shrink-0">
                  {log.createdAt ? new Date(log.createdAt).toLocaleString() : ''}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
