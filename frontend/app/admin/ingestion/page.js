'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  UploadCloud,
  ShieldAlert,
  ShieldCheck,
  FileText,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Loader2,
  RefreshCw,
  Send,
  RotateCcw,
  ArrowLeft,
  Lock,
  LogIn,
  ChevronLeft,
  ChevronRight,
  Database,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { api, extractApiError } from '@/services/api';
import {
  canViewIngestion,
  canOperateIngestion,
  canApproveIngestion,
  parseTargetChaptersInput,
  getSourceGateBadge,
  getBatchStatusTone,
  isBatchPollingRequired,
} from '@/utils/ingestionHelpers';

const FILE_FORMAT_OPTIONS = [
  { value: 'JSON', label: 'Structured JSON (.json)' },
  { value: 'TXT', label: 'Plain Text Sanskrit (.txt)' },
  { value: 'TEI_XML', label: 'TEI-XML Critical Apparatus (.xml / .tei)' },
  { value: 'XML', label: 'Generic Scripture XML (.xml)' },
  { value: 'PDF_TEXT', label: 'Text-Based PDF (.pdf)' },
  { value: 'PDF_OCR', label: 'Scanned PDF — OCR Assisted (.pdf)' },
];

const BATCH_STATUS_BADGE_CLASSES = {
  emerald: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  amber: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  blue: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300',
  red: 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300',
  stone: 'bg-stone-200 text-stone-800 dark:bg-stone-800 dark:text-stone-300',
};

export default function AdminIngestionPage() {
  const { user, loading: authLoading } = useAuth();
  const canView = canViewIngestion(user);
  const canEdit = canOperateIngestion(user);
  const canApprove = canApproveIngestion(user);

  const [sources, setSources] = useState([]);
  const [batches, setBatches] = useState([]);
  const [scriptures, setScriptures] = useState([]);
  const [selectedBatch, setSelectedBatch] = useState(null);
  const [previewData, setPreviewData] = useState({ passages: [], page: 1, limit: 10, totalStaged: 0 });
  const [validationDetails, setValidationDetails] = useState(null);

  // Batch Creation + Edition Form State
  const [selectedSourceId, setSelectedSourceId] = useState('');
  const [selectedScriptureId, setSelectedScriptureId] = useState('');
  const [batchLabel, setBatchLabel] = useState('BG-Ch01-Controlled-Pilot');
  const [chapterPreset, setChapterPreset] = useState('pilot_ch1');
  const [customChaptersCsv, setCustomChaptersCsv] = useState('1');
  const [numberingConvention, setNumberingConvention] = useState('700');
  const [fileFormat, setFileFormat] = useState('JSON');
  const [editionName, setEditionName] = useState('Bhagavad Gita — Traditional Canonical Edition');
  const [editionEditor, setEditionEditor] = useState('Traditional Public Domain Edition');
  const [editionPublisher, setEditionPublisher] = useState('Traditional Public Domain Heritage');
  const [editionYear, setEditionYear] = useState('1909');

  // Upload & Workflow Controls State
  const [uploadFileObj, setUploadFileObj] = useState(null);
  const [reviewNote, setReviewNote] = useState('');
  const [rollbackReason, setRollbackReason] = useState('');
  const [ocrTextOverride, setOcrTextOverride] = useState('');
  const [approveComments, setApproveComments] = useState('');
  const [confirmApproveBatch, setConfirmApproveBatch] = useState(false);

  // Loading & UI Feedback State
  const [loadingInit, setLoadingInit] = useState(false);
  const [busyAction, setBusyAction] = useState('');
  const [banner, setBanner] = useState(null);

  const selectedSource = sources.find((s) => s._id === selectedSourceId) || null;
  const sourceBadge = getSourceGateBadge(selectedSource);

  const loadWorkspaceData = useCallback(async () => {
    if (!canView) return;
    setLoadingInit(true);
    const [srcRes, batchRes, scrRes] = await Promise.all([
      api.get('/admin/sources'),
      api.get('/admin/ingestion/batches'),
      api.get('/scriptures?limit=500'),
    ]);

    if (srcRes.success && Array.isArray(srcRes.data?.sources)) {
      setSources(srcRes.data.sources);
      if (!selectedSourceId) {
        const firstApproved = srcRes.data.sources.find((s) => s.ingestionAllowed);
        if (firstApproved) setSelectedSourceId(firstApproved._id);
      }
    }

    if (batchRes.success && Array.isArray(batchRes.data?.batches)) {
      setBatches(batchRes.data.batches);
    }

    if (scrRes.success && Array.isArray(scrRes.data?.scriptures)) {
      setScriptures(scrRes.data.scriptures);
      if (!selectedScriptureId) {
        const gita = scrRes.data.scriptures.find((s) => s.slug === 'bhagavad-gita');
        if (gita) setSelectedScriptureId(gita._id);
        else if (scrRes.data.scriptures[0]) setSelectedScriptureId(scrRes.data.scriptures[0]._id);
      }
    }
    setLoadingInit(false);
  }, [canView, selectedSourceId, selectedScriptureId]);

  const loadBatchDetails = useCallback(async (batchId, page = 1) => {
    if (!batchId || !canView) return;
    const [batchRes, prevRes] = await Promise.all([
      api.get(`/admin/ingestion/${batchId}`),
      api.get(`/admin/ingestion/${batchId}/preview?page=${page}&limit=10`),
    ]);

    if (batchRes.success && batchRes.data?.batch) {
      setSelectedBatch(batchRes.data.batch);
      if (batchRes.data.batch.validationReport?.chapterBreakdown) {
        setValidationDetails(batchRes.data.batch.validationReport.chapterBreakdown);
      }
    }
    if (prevRes.success && prevRes.data) {
      setPreviewData(prevRes.data);
    }
  }, [canView]);

  useEffect(() => {
    if (!authLoading && canView) {
      loadWorkspaceData();
    }
  }, [authLoading, canView, loadWorkspaceData]);

  // Poll live status while worker is executing
  useEffect(() => {
    if (!selectedBatch || !isBatchPollingRequired(selectedBatch.status)) return;
    const timer = setInterval(() => {
      loadBatchDetails(selectedBatch._id, previewData.page || 1);
    }, 2000);
    return () => clearInterval(timer);
  }, [selectedBatch, previewData.page, loadBatchDetails]);

  const handleCreateBatch = async (e) => {
    e.preventDefault();
    if (!canEdit || !sourceBadge.allowed) return;

    const targetChapters = parseTargetChaptersInput(chapterPreset, customChaptersCsv);
    if (targetChapters.length === 0) {
      setBanner({ type: 'error', message: 'Select at least one valid chapter (1–18).' });
      return;
    }

    setBusyAction('create');
    setBanner(null);

    const payload = {
      sourceId: selectedSourceId,
      scriptureId: selectedScriptureId,
      batchLabel: batchLabel.trim(),
      targetChapters,
      numberingConvention,
      fileFormat,
      editionMetadata: {
        name: editionName.trim(),
        editor: editionEditor.trim(),
        publisher: editionPublisher.trim(),
        publicationYear: editionYear ? Number(editionYear) : undefined,
      },
    };

    const res = await api.post('/admin/ingestion/batches', payload);
    if (res.success && res.data?.batch) {
      setBanner({ type: 'success', message: `Batch "${res.data.batch.batchLabel}" created cleanly.` });
      await loadWorkspaceData();
      await loadBatchDetails(res.data.batch._id, 1);
    } else {
      setBanner({ type: 'error', message: extractApiError(res, 'Could not create ingestion batch.') });
    }
    setBusyAction('');
  };

  const handleUploadFile = async () => {
    if (!selectedBatch || !uploadFileObj || !canEdit) return;
    setBusyAction('upload');
    setBanner(null);

    const formData = new FormData();
    formData.append('sourceFile', uploadFileObj);

    const res = await api.post(`/admin/ingestion/${selectedBatch._id}/upload`, formData, { timeoutMs: 60000 });
    if (res.success) {
      setBanner({
        type: 'success',
        message: `Uploaded & hashed cleanly (SHA-256: ${res.data?.fileSha256?.slice(0, 16)}...).`,
      });
      setUploadFileObj(null);
      await loadBatchDetails(selectedBatch._id);
      await loadWorkspaceData();
    } else {
      setBanner({ type: 'error', message: extractApiError(res, 'File upload failed security/format checks.') });
    }
    setBusyAction('');
  };

  const handleExtract = async (isRetry = false) => {
    if (!selectedBatch || !canEdit) return;
    setBusyAction('extract');
    setBanner(null);

    const payload = {
      isRetry,
      ...(ocrTextOverride.trim() ? { ocrTextOverride: ocrTextOverride.trim() } : {}),
    };

    const res = await api.post(`/admin/ingestion/${selectedBatch._id}/extract`, payload);
    if (res.success) {
      setBanner({ type: 'success', message: 'Extraction worker launched. Watching progress...' });
      await loadBatchDetails(selectedBatch._id);
    } else {
      setBanner({ type: 'error', message: extractApiError(res, 'Could not start extraction.') });
    }
    setBusyAction('');
  };

  const handleValidate = async () => {
    if (!selectedBatch || !canEdit) return;
    setBusyAction('validate');
    setBanner(null);

    const res = await api.post(`/admin/ingestion/${selectedBatch._id}/validate`, {});
    if (res.success) {
      setValidationDetails(res.data?.chapterReport || null);
      setBanner({ type: 'success', message: 'Canonical validation & coverage report completed.' });
      await loadBatchDetails(selectedBatch._id);
    } else {
      setBanner({ type: 'error', message: extractApiError(res, 'Validation failed.') });
    }
    setBusyAction('');
  };

  const handleSubmitReview = async () => {
    if (!selectedBatch || !canEdit) return;
    setBusyAction('submit');
    setBanner(null);

    const res = await api.post(`/admin/ingestion/${selectedBatch._id}/submit-review`, {
      reviewNote: reviewNote.trim(),
    });
    if (res.success) {
      setBanner({
        type: 'success',
        message: `${res.data?.passagesSubmitted || 0} passage(s) transitioned to IN_REVIEW in the Admin CMS queue.`,
      });
      setReviewNote('');
      await loadBatchDetails(selectedBatch._id);
      await loadWorkspaceData();
    } else {
      setBanner({ type: 'error', message: extractApiError(res, 'Could not submit batch to editorial review.') });
    }
    setBusyAction('');
  };

  const handleRollback = async () => {
    if (!selectedBatch || !canEdit) return;
    if (rollbackReason.trim().length < 5) {
      setBanner({ type: 'error', message: 'Enter a rollback reason (min 5 characters) before rolling back unpublished drafts.' });
      return;
    }

    setBusyAction('rollback');
    setBanner(null);

    const res = await api.post(`/admin/ingestion/${selectedBatch._id}/rollback`, {
      reason: rollbackReason.trim(),
      confirmBatchId: selectedBatch._id,
    });
    if (res.success) {
      setBanner({
        type: 'success',
        message: `Rolled back ${res.data?.passagesDeleted || 0} draft passages & ${res.data?.translationsDeleted || 0} draft translations. Published records preserved.`,
      });
      setRollbackReason('');
      await loadBatchDetails(selectedBatch._id);
      await loadWorkspaceData();
    } else {
      setBanner({ type: 'error', message: extractApiError(res, 'Rollback failed.') });
    }
    setBusyAction('');
  };

  const handleApproveBatch = async () => {
    if (!selectedBatch || !canApprove) return;
    if (!confirmApproveBatch) {
      setBanner({ type: 'error', message: 'Check the editorial confirmation box before approving & publishing.' });
      return;
    }
    if (approveComments.trim().length < 5) {
      setBanner({ type: 'error', message: 'Enter an editorial review comment (min 5 characters) before approving.' });
      return;
    }

    setBusyAction('approve');
    setBanner(null);

    const res = await api.post(
      `/admin/ingestion/${selectedBatch._id}/approve-batch`,
      {
        confirmApprove: true,
        reviewComments: approveComments.trim(),
        orthographyVerified: true,
        sourceVerified: true,
        consolidateGitaPrimaryEdition: true,
      },
      { timeoutMs: 60000 }
    );
    if (res.success) {
      setBanner({
        type: 'success',
        message: `Approved & published ${res.data?.passagesPublished || 0} passages and ${res.data?.translationsPublished || 0} translations cleanly.`,
      });
      setApproveComments('');
      setConfirmApproveBatch(false);
      await loadBatchDetails(selectedBatch._id);
      await loadWorkspaceData();
    } else {
      setBanner({ type: 'error', message: extractApiError(res, 'Batch approval failed.') });
    }
    setBusyAction('');
  };

  if (authLoading) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-20 flex flex-col items-center justify-center text-stone-500 space-y-3">
        <Loader2 className="w-8 h-8 animate-spin text-amber-600" />
        <p className="text-sm font-medium">Verifying ingestion permissions...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16">
        <div className="bg-white dark:bg-[#1A1816] rounded-3xl border border-stone-200 dark:border-stone-800 p-10 text-center space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 flex items-center justify-center mx-auto">
            <LogIn className="w-6 h-6" />
          </div>
          <h1 className="font-serif text-2xl font-bold">Authentication Required</h1>
          <p className="text-sm text-stone-600 dark:text-stone-400">
            Sign in with an authorized editor, reviewer, or administrator account to access scripture ingestion.
          </p>
          <Link
            href="/auth/login"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700"
          >
            <LogIn className="w-4 h-4" />
            <span>Sign In</span>
          </Link>
        </div>
      </div>
    );
  }

  if (!canView) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16">
        <div className="bg-white dark:bg-[#1A1816] rounded-3xl border border-red-200 dark:border-red-900/60 p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-700 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="font-serif text-2xl font-bold">Ingestion Permission Required</h1>
          <p className="text-sm text-stone-600 dark:text-stone-400">
            Role <span className="font-mono font-semibold">{user.role}</span> cannot access the data ingestion pipeline. Editor, Admin, or Reviewer role required.
          </p>
          <Link href="/dashboard" className="inline-flex px-5 py-2 rounded-xl bg-stone-900 text-white text-xs font-semibold">
            Return to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const report = selectedBatch?.validationReport || null;
  const chapterBreakdown = validationDetails || report?.chapterBreakdown || null;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-200 dark:border-stone-800 pb-6">
        <div>
          <Link href="/admin" className="inline-flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400 hover:underline mb-2">
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Editorial CMS</span>
          </Link>
          <h1 className="font-serif text-3xl font-bold text-stone-900 dark:text-stone-100">
            Scripture Data Ingestion &amp; Canonical Pipeline
          </h1>
          <p className="text-xs text-stone-500 mt-1">
            Staged automated extraction → Sanskrit orthography &amp; BG.CC.VVV verification → Human editorial review (never auto-published).
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-full bg-stone-100 dark:bg-stone-800 font-mono">
            {user.role} ({canEdit ? 'Editor Read/Write' : 'Reviewer Read-Only'})
          </span>
          <button
            onClick={loadWorkspaceData}
            disabled={loadingInit}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:border-amber-600"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingInit ? 'animate-spin' : ''}`} />
            <span>Reload</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          role="status"
          className={`rounded-2xl border p-4 text-xs flex items-center justify-between gap-3 ${
            banner.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-800 dark:bg-red-950/30 dark:border-red-900/60 dark:text-red-300'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/30 dark:border-emerald-900/60 dark:text-emerald-300'
          }`}
        >
          <span>{banner.message}</span>
          <button onClick={() => setBanner(null)} className="text-xs font-bold px-2">
            ✕
          </button>
        </div>
      )}

      {/* Quick Sign-Off Queue for Pending Review Batches */}
      {canApprove && batches.some((b) => b.status === 'REVIEW_SUBMITTED') && (
        <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Batches Awaiting Editorial Sign-Off (Step D)</span>
            </span>
            <span className="text-[11px] text-emerald-800 dark:text-emerald-300">
              Open a batch below to inspect staged verses and publish to the reader
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {batches
              .filter((b) => b.status === 'REVIEW_SUBMITTED')
              .map((b) => (
                <button
                  key={b._id}
                  onClick={() => loadBatchDetails(b._id, 1)}
                  className={`px-3 py-1.5 rounded-xl border font-semibold transition-colors ${
                    selectedBatch?._id === b._id
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white dark:bg-stone-900 text-emerald-900 dark:text-emerald-200 border-emerald-300 dark:border-emerald-700 hover:bg-emerald-100'
                  }`}
                >
                  {b.batchLabel} ({b.stagedPassageCount ?? b.stagedPassageIds?.length ?? 0}v / {b.stagedTranslationCount ?? b.stagedTranslationIds?.length ?? 0}t)
                </button>
              ))}
          </div>
        </div>
      )}

      {/* Section 1: Source Registry Gate + New Batch Creator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 p-6 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
            <ShieldCheck className="w-4 h-4" />
            <span>1. Source Registry &amp; License Gate</span>
          </div>

          <div className="space-y-2">
            <label htmlFor="source-select" className="block text-xs font-semibold">
              Select Upstream Source
            </label>
            <select
              id="source-select"
              value={selectedSourceId}
              onChange={(e) => setSelectedSourceId(e.target.value)}
              className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs"
            >
              <option value="">-- Choose a registered source --</option>
              {sources.map((src) => (
                <option key={src._id} value={src._id}>
                  [{src.verificationStatus}] {src.sourceKey} — {src.sourceTitle.slice(0, 55)}
                </option>
              ))}
            </select>
          </div>

          {selectedSource && (
            <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-900/60 border border-stone-200/70 dark:border-stone-800 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-bold text-stone-800 dark:text-stone-200">{selectedSource.sourceKey}</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                    sourceBadge.tone === 'approved'
                      ? 'bg-emerald-100 text-emerald-800'
                      : sourceBadge.tone === 'warning'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-red-100 text-red-800'
                  }`}
                >
                  {sourceBadge.label}
                </span>
              </div>
              <p className="text-stone-600 dark:text-stone-400">{selectedSource.license}</p>
              <div className="grid grid-cols-2 gap-1 text-[11px] text-stone-500 pt-1">
                <span>SPDX: <strong>{selectedSource.spdxLicenseId || 'NONE'}</strong></span>
                <span>Commercial: <strong>{selectedSource.commercialUseAllowed ? 'Allowed' : 'Prohibited'}</strong></span>
                <span>Attribution: <strong>{selectedSource.attributionRequired ? 'Required' : 'Optional'}</strong></span>
                <span>Share-Alike: <strong>{selectedSource.shareAlikeRequired ? 'Yes (Copyleft)' : 'No'}</strong></span>
              </div>
              {selectedSource.restrictionNotes && (
                <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-[11px] text-amber-900 dark:text-amber-300 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{selectedSource.restrictionNotes}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Create Batch & Edition Metadata */}
        <form
          onSubmit={handleCreateBatch}
          className="lg:col-span-7 p-6 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
              <Database className="w-4 h-4" />
              <span>2. Create Ingestion Batch &amp; Edition Metadata</span>
            </div>
            {!canEdit && <span className="text-[11px] text-stone-500">Read-Only Mode (Editor+ required)</span>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold mb-1">Scripture</label>
              <select
                value={selectedScriptureId}
                onChange={(e) => setSelectedScriptureId(e.target.value)}
                disabled={!canEdit}
                className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2"
              >
                {scriptures.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.title} ({s.slug})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Batch Label</label>
              <input
                type="text"
                value={batchLabel}
                onChange={(e) => setBatchLabel(e.target.value)}
                disabled={!canEdit}
                className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2"
                required
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">Chapter Scope</label>
              <select
                value={chapterPreset}
                onChange={(e) => setChapterPreset(e.target.value)}
                disabled={!canEdit}
                className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2"
              >
                <option value="pilot_ch1">Controlled Pilot — Chapter 1 (47 verses)</option>
                <option value="ch13_check">Chapter 13 Convention Test (34 / 35)</option>
                <option value="all_18">Full Corpus — Chapters 1–18 (700 verses)</option>
                <option value="custom">Custom Chapter Numbers (CSV)</option>
              </select>
            </div>

            {chapterPreset === 'custom' ? (
              <div>
                <label className="block font-semibold mb-1">Custom Chapters (e.g. 1,2,3)</label>
                <input
                  type="text"
                  value={customChaptersCsv}
                  onChange={(e) => setCustomChaptersCsv(e.target.value)}
                  disabled={!canEdit}
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2"
                />
              </div>
            ) : (
              <div>
                <label className="block font-semibold mb-1">Verse Numbering Convention</label>
                <select
                  value={numberingConvention}
                  onChange={(e) => setNumberingConvention(e.target.value)}
                  disabled={!canEdit}
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2"
                >
                  <option value="700">700 Canonical (Adi Shankaracharya Tradition — Ch.13 = 34)</option>
                  <option value="701">701 Alternative (Ch.13 includes BG.13.000 = 35)</option>
                </select>
              </div>
            )}

            <div>
              <label className="block font-semibold mb-1">Source File Format</label>
              <select
                value={fileFormat}
                onChange={(e) => setFileFormat(e.target.value)}
                disabled={!canEdit}
                className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2"
              >
                {FILE_FORMAT_OPTIONS.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Target Edition Name</label>
              <input
                type="text"
                value={editionName}
                onChange={(e) => setEditionName(e.target.value)}
                disabled={!canEdit}
                className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2"
                required
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">Editor / Translator</label>
              <input
                type="text"
                value={editionEditor}
                onChange={(e) => setEditionEditor(e.target.value)}
                disabled={!canEdit}
                className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold mb-1">Publisher</label>
                <input
                  type="text"
                  value={editionPublisher}
                  onChange={(e) => setEditionPublisher(e.target.value)}
                  disabled={!canEdit}
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Pub Year</label>
                <input
                  type="number"
                  value={editionYear}
                  onChange={(e) => setEditionYear(e.target.value)}
                  disabled={!canEdit}
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            {!sourceBadge.allowed ? (
              <span className="text-xs text-red-600 font-medium">
                Select an APPROVED source to unlock batch creation.
              </span>
            ) : (
              <span className="text-xs text-emerald-700 dark:text-emerald-400">
                License Gate Passed: Ready to create batch.
              </span>
            )}
            <button
              type="submit"
              disabled={!canEdit || !sourceBadge.allowed || busyAction === 'create'}
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {busyAction === 'create' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UploadCloud className="w-3.5 h-3.5" />}
              <span>Create Staged Batch</span>
            </button>
          </div>
        </form>
      </div>

      {/* Section 2: Active Batch Operations, Processing Progress, Validation Reports & Preview */}
      {selectedBatch && (
        <div className="p-6 rounded-2xl bg-white dark:bg-[#1A1816] border border-amber-300/70 dark:border-amber-900/50 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200 dark:border-stone-800 pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-stone-100 dark:bg-stone-800">
                  {selectedBatch.batchCode}
                </span>
                <span className="font-serif text-xl font-bold">{selectedBatch.batchLabel}</span>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${BATCH_STATUS_BADGE_CLASSES[getBatchStatusTone(selectedBatch.status)] || BATCH_STATUS_BADGE_CLASSES.stone}`}>
                  {selectedBatch.status}
                </span>
              </div>
              <p className="text-xs text-stone-500 mt-1">
                Chapters: [{(selectedBatch.targetChapters || []).join(', ')}] • Convention: {selectedBatch.numberingConvention}-verse • Format: {selectedBatch.fileFormat}
                {selectedBatch.fileSha256 && ` • SHA-256: ${selectedBatch.fileSha256.slice(0, 16)}...`}
              </p>
            </div>
            <button
              onClick={() => loadBatchDetails(selectedBatch._id, previewData.page || 1)}
              className="text-xs px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh Batch</span>
            </button>
          </div>

          {/* Pipeline Action Bar */}
          {canEdit && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              {/* Upload */}
              <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-stone-800 space-y-2">
                <p className="font-bold">Step A: Upload Source File (max 25MB)</p>
                <input
                  type="file"
                  accept=".json,.txt,.xml,.tei,.pdf"
                  onChange={(e) => setUploadFileObj(e.target.files?.[0] || null)}
                  className="block w-full text-[11px]"
                />
                <button
                  onClick={handleUploadFile}
                  disabled={!uploadFileObj || busyAction === 'upload' || !['CREATED', 'UPLOADED', 'FAILED'].includes(selectedBatch.status)}
                  className="w-full py-1.5 rounded-lg bg-stone-900 dark:bg-stone-800 text-white font-semibold disabled:opacity-50"
                >
                  {busyAction === 'upload' ? 'Uploading...' : 'Verify & Upload to Quarantine'}
                </button>
              </div>

              {/* Extract / Validate */}
              <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-stone-800 space-y-2">
                <p className="font-bold">Step B: Extract &amp; Canonical Validation</p>
                {selectedBatch.fileFormat === 'PDF_OCR' && (
                  <textarea
                    rows={2}
                    placeholder="Optional pre-verified OCR text override..."
                    value={ocrTextOverride}
                    onChange={(e) => setOcrTextOverride(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 dark:border-stone-700 p-1.5 text-[11px]"
                  />
                )}
                <div className="flex gap-2">
                  <button
                    onClick={() => handleExtract(selectedBatch.status === 'FAILED')}
                    disabled={busyAction === 'extract' || !['UPLOADED', 'FAILED'].includes(selectedBatch.status)}
                    className="flex-1 py-1.5 rounded-lg bg-amber-600 text-white font-semibold disabled:opacity-50"
                  >
                    {selectedBatch.status === 'FAILED' ? 'Retry Extract' : 'Run Extraction'}
                  </button>
                  <button
                    onClick={handleValidate}
                    disabled={busyAction === 'validate' || !['EXTRACTED', 'VALIDATED'].includes(selectedBatch.status)}
                    className="flex-1 py-1.5 rounded-lg border border-amber-600 text-amber-700 dark:text-amber-300 font-semibold disabled:opacity-50"
                  >
                    Validate 700/701
                  </button>
                </div>
              </div>

              {/* Submit to Review / Rollback */}
              <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-stone-800 space-y-2">
                <p className="font-bold">Step C: Submit Review or Safe Rollback</p>
                <input
                  type="text"
                  placeholder="Editorial review note / rollback reason..."
                  value={reviewNote || rollbackReason}
                  onChange={(e) => {
                    setReviewNote(e.target.value);
                    setRollbackReason(e.target.value);
                  }}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-2 py-1.5 text-[11px]"
                />
                <div className="flex gap-2">
                  <button
                    onClick={handleSubmitReview}
                    disabled={busyAction === 'submit' || selectedBatch.status !== 'VALIDATED'}
                    className="flex-1 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Submit Review</span>
                  </button>
                  <button
                    onClick={handleRollback}
                    disabled={busyAction === 'rollback' || selectedBatch.status === 'ROLLED_BACK'}
                    className="px-3 py-1.5 rounded-lg border border-red-300 text-red-700 hover:bg-red-50 font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Rollback</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Step D: Human Editorial Approval & Consolidated Publish (Reviewer/Admin Gate) */}
          {canApprove && selectedBatch.status === 'REVIEW_SUBMITTED' && (
            <div className="p-4 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Step D: Editorial Verification &amp; Publish Gate (Human Sign-Off)</span>
                </p>
                <span className="text-[11px] text-emerald-800 dark:text-emerald-300">
                  Snapshots ContentVersion &amp; consolidates verified Gita chapters into the primary Edition
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
                <input
                  type="text"
                  placeholder="Reviewer approval notes (e.g. Verified Wikisource Sanskrit + 1909 EN + 1911 TE)..."
                  value={approveComments}
                  onChange={(e) => setApproveComments(e.target.value)}
                  className="md:col-span-2 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs"
                />
                <button
                  onClick={handleApproveBatch}
                  disabled={busyAction === 'approve'}
                  className="py-2 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {busyAction === 'approve' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                  <span>Approve &amp; Publish Batch</span>
                </button>
              </div>
              <label className="flex items-center gap-2 text-[11px] text-stone-700 dark:text-stone-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmApproveBatch}
                  onChange={(e) => setConfirmApproveBatch(e.target.checked)}
                  className="rounded border-stone-400"
                />
                <span>I confirm I have inspected the extraction preview, orthography, and source licenses for this batch.</span>
              </label>
            </div>
          )}

          {/* Validation Metrics & Missing/Duplicate/Coverage Reports */}
          {report && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
              <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-stone-800 space-y-2">
                <div className="flex items-center justify-between font-bold">
                  <span>Chapter Count Validation</span>
                  {report.chapterCountsOk ? (
                    <span className="text-emerald-600 inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> PASS</span>
                  ) : (
                    <span className="text-amber-600 inline-flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" /> INCOMPLETE</span>
                  )}
                </div>
                {chapterBreakdown && (
                  <div className="max-h-36 overflow-y-auto space-y-1 font-mono text-[11px]">
                    {Object.entries(chapterBreakdown).map(([ch, info]) => (
                      <div key={ch} className="flex justify-between">
                        <span>{info.canonicalChapterCode || `Ch.${ch}`}</span>
                        <span className={info.complete ? 'text-emerald-700' : 'text-amber-700'}>
                          {info.present}/{info.expected}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-stone-800 space-y-2">
                <span className="font-bold block">Missing &amp; Duplicate Report</span>
                <p className="text-[11px] text-stone-600 dark:text-stone-400">
                  Missing canonical IDs: <strong>{report.missingVerses?.length || 0}</strong>
                </p>
                {report.missingVerses?.length > 0 && (
                  <p className="font-mono text-[11px] text-amber-700 max-h-14 overflow-y-auto">
                    {report.missingVerses.slice(0, 25).join(', ')}
                    {report.missingVerses.length > 25 ? ` ...(+${report.missingVerses.length - 25})` : ''}
                  </p>
                )}
                <p className="text-[11px] text-stone-600 dark:text-stone-400">
                  Duplicate IDs: <strong className={report.duplicateVerses?.length ? 'text-red-600' : ''}>{report.duplicateVerses?.length || 0}</strong>
                  {report.duplicateVerses?.length > 0 && ` (${report.duplicateVerses.join(', ')})`}
                </p>
                {report.alternateNumberingVerses?.length > 0 && (
                  <p className="text-[11px] text-amber-700 font-mono">
                    701 Alt Verses Preserved: {report.alternateNumberingVerses.join(', ')}
                  </p>
                )}
              </div>

              <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-stone-800 space-y-2">
                <span className="font-bold block">Multilingual &amp; Script Coverage</span>
                <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono">
                  {Object.entries(report.translationCoverage || {}).map(([lang, cov]) => (
                    <div key={lang} className="flex justify-between p-1.5 rounded bg-white dark:bg-stone-900 border border-stone-200/70 dark:border-stone-800">
                      <span className="uppercase">{lang}</span>
                      <span>{cov.count} ({cov.pct}%)</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Extraction Logs */}
          {selectedBatch.extractionLogs?.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-bold">Extraction &amp; Sanskrit Orthography Logs</p>
              <div className="max-h-36 overflow-y-auto rounded-xl bg-stone-950 text-stone-200 p-3 font-mono text-[11px] space-y-1">
                {selectedBatch.extractionLogs.slice(-40).map((entry, i) => (
                  <div key={i} className={entry.level === 'ERROR' ? 'text-red-400' : entry.level === 'WARN' ? 'text-amber-300' : 'text-stone-300'}>
                    [{entry.level}] {entry.message}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Extraction Preview (Side-by-Side Comparison) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold">
                Extraction Preview ({previewData.totalStaged || 0} staged verses)
              </p>
              <div className="flex items-center gap-2 text-xs">
                <button
                  disabled={(previewData.page || 1) <= 1}
                  onClick={() => loadBatchDetails(selectedBatch._id, (previewData.page || 1) - 1)}
                  className="p-1 rounded border border-stone-200 disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span>Page {previewData.page || 1}</span>
                <button
                  disabled={(previewData.passages?.length || 0) < (previewData.limit || 10)}
                  onClick={() => loadBatchDetails(selectedBatch._id, (previewData.page || 1) + 1)}
                  className="p-1 rounded border border-stone-200 disabled:opacity-40"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {previewData.passages?.length === 0 ? (
              <p className="text-xs text-stone-500 p-4 rounded-xl bg-stone-50 dark:bg-stone-900">
                No verses staged yet. Upload a file and run Extraction.
              </p>
            ) : (
              <div className="space-y-3">
                {previewData.passages.map((p) => (
                  <div key={p._id} className="p-4 rounded-xl bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-stone-800 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-amber-800 dark:text-amber-300">{p.canonicalVerseId}</span>
                        <span>({p.displayReference})</span>
                        {p.isAlternateNumberingVerse && (
                          <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                            701 ALT VERSE ({p.originalSourceVerseNumber})
                          </span>
                        )}
                        {p.isOcrDerived && (
                          <span className="px-2 py-0.5 rounded bg-red-100 text-red-800 text-[10px] font-bold">
                            OCR DERIVED (Verify Required)
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-stone-200 dark:bg-stone-800">
                        {p.status}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="p-2.5 rounded-lg bg-white dark:bg-stone-950 border border-stone-200/70 dark:border-stone-800">
                        <span className="text-[10px] uppercase font-bold text-stone-400 block mb-1">Normalized NFC Sanskrit &amp; IAST</span>
                        <p className="font-sanskrit text-sm whitespace-pre-line">{p.sanskritText}</p>
                        <p className="italic text-stone-500 whitespace-pre-line mt-1">{p.transliteration}</p>
                        {p.teluguScript && <p className="font-telugu text-stone-600 mt-1 whitespace-pre-line">{p.teluguScript}</p>}
                      </div>
                      <div className="p-2.5 rounded-lg bg-white dark:bg-stone-950 border border-stone-200/70 dark:border-stone-800 space-y-1">
                        <span className="text-[10px] uppercase font-bold text-stone-400 block">Immutable Raw Source &amp; Translations</span>
                        <p className="font-mono text-[11px] text-stone-600 whitespace-pre-line">{p.rawSourceText}</p>
                        {(p.translations || []).map((t) => (
                          <div key={t._id} className="pt-1 border-t border-stone-100 dark:border-stone-800 text-[11px]">
                            <strong className="uppercase">{t.language}:</strong> {t.translatedText}{' '}
                            <span className="text-stone-400">({t.translator})</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Section 3: Batch History */}
      <div className="p-6 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 space-y-4">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-stone-600 dark:text-stone-400">
          <FileText className="w-4 h-4 text-amber-600" />
          <span>Ingestion Batch History</span>
        </div>

        {batches.length === 0 ? (
          <p className="text-xs text-stone-500">No ingestion batches created yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-stone-200 dark:border-stone-800 text-stone-500">
                <tr>
                  <th className="py-2 pr-4">Batch</th>
                  <th className="py-2 pr-4">Source</th>
                  <th className="py-2 pr-4">Scope</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Staged</th>
                  <th className="py-2">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {batches.map((b) => (
                  <tr key={b._id} className="hover:bg-stone-50 dark:hover:bg-stone-900/40">
                    <td className="py-2.5 pr-4">
                      <div className="font-semibold">{b.batchLabel}</div>
                      <div className="font-mono text-[10px] text-stone-400">{b.batchCode}</div>
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-[11px]">{b.sourceId?.sourceKey || '—'}</td>
                    <td className="py-2.5 pr-4">
                      Ch {b.targetChapters?.length > 8 ? `${b.targetChapters[0]}–${b.targetChapters[b.targetChapters.length - 1]} (${b.targetChapters.length})` : `[${(b.targetChapters || []).join(',')}]`} ({b.numberingConvention})
                    </td>
                    <td className="py-2.5 pr-4 font-mono font-bold">{b.status}</td>
                    <td className="py-2.5 pr-4">{b.stagedPassageCount ?? b.stagedPassageIds?.length ?? 0}v / {b.stagedTranslationCount ?? b.stagedTranslationIds?.length ?? 0}t</td>
                    <td className="py-2.5">
                      <button
                        onClick={() => loadBatchDetails(b._id, 1)}
                        className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 font-semibold hover:bg-amber-100"
                      >
                        Open
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
