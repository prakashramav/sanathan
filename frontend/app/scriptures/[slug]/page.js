'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { BookOpen, Layers, ShieldCheck, ChevronRight, AlertCircle, CheckCircle2, Clock } from 'lucide-react';
import { api, extractApiError } from '@/services/api';
import { getEpicUnitLabels } from '@/utils/scriptureLabels';
import { useOptionalReader } from '@/context/ReaderContext';
import { buildResumeUrl, loadLocalReadState } from '@/utils/readingProgress';
import OmLoader from '@/components/common/OmLoader';

const SUMMARY_TARGET_LANGUAGE = 'en';

function detectSummarySourceLang(text) {
  if (!text || typeof text !== 'string') return 'en';
  if (/[\u0900-\u097F]/.test(text)) return 'sa';
  if (/[\u0C00-\u0C7F]/.test(text)) return 'te';
  return 'en';
}

export default function ScriptureDetailPage({ params }) {
  const { slug } = params;
  const reader = useOptionalReader();
  const cacheAiTranslationsBatch = reader?.cacheAiTranslationsBatch;

  const hydratedRef = useRef('');
  const summaryMapRef = useRef({});
  const inFlightSummaryRef = useRef(new Set());
  const observerRef = useRef(null);

  const [scripture, setScripture] = useState(null);
  const [sections, setSections] = useState([]);
  const [selectedSectionNum, setSelectedSectionNum] = useState('all');
  const [chapters, setChapters] = useState([]);
  const [editions, setEditions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [fallbackChaptersRead, setFallbackChaptersRead] = useState([]);
  const [fallbackCheckpoint, setFallbackCheckpoint] = useState(null);
  const [localSummaryMap, setLocalSummaryMap] = useState({});
  const [visibleBatchIds, setVisibleBatchIds] = useState([]);
  const [summaryQueueSeq, setSummaryQueueSeq] = useState(0);
  const [translatingSummaryIds, setTranslatingSummaryIds] = useState(() => new Set());

  const mergedSummaryMap = { ...localSummaryMap, ...(reader?.aiTranslations || {}) };
  summaryMapRef.current = mergedSummaryMap;

  useEffect(() => {
    if (!reader) {
      const local = loadLocalReadState(null);
      setFallbackChaptersRead(local.chaptersBySlug?.[slug] || []);
      setFallbackCheckpoint(local.checkpointsBySlug?.[slug] || null);
    }
  }, [reader, slug]);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    const res = await api.get(`/scriptures/${slug}`);
    if (res.success && res.data?.scripture) {
      const loadedSections = Array.isArray(res.data.sections) ? res.data.sections : [];
      const loadedChapters = Array.isArray(res.data.chapters) ? res.data.chapters : [];
      setScripture(res.data.scripture);
      setSections(loadedSections);
      setChapters(loadedChapters);
      setEditions(Array.isArray(res.data.editions) ? res.data.editions : []);
      if (loadedSections.length > 0 && loadedChapters.length > 60) {
        setSelectedSectionNum(String(loadedSections[0].sectionNumber));
      } else {
        setSelectedSectionNum('all');
      }
    } else {
      setError(extractApiError(res, 'Unable to load scripture details from backend.'));
    }
    setLoading(false);
  }, [slug]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    const authUser = reader?.authUser;
    const hydrateFn = reader?.hydrateServerReadState;
    if (!authUser || !hydrateFn || chapters.length === 0) return;

    const key = `${authUser._id || authUser.id || authUser.email}:${slug}`;
    if (hydratedRef.current === key) return;
    hydratedRef.current = key;

    let cancelled = false;
    api.get('/user/progress').then((progRes) => {
      if (!cancelled && progRes?.success && Array.isArray(progRes.data?.progress)) {
        hydrateFn(progRes.data.progress, slug, chapters);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [reader?.authUser, reader?.hydrateServerReadState, slug, chapters]);

  const sectionById = new Map(sections.map((s) => [s._id, s]));
  const visibleChapters =
    sections.length > 0 && selectedSectionNum !== 'all'
      ? chapters.filter((ch) => String(ch.sectionNumber ?? sectionById.get(ch.sectionId)?.sectionNumber) === selectedSectionNum)
      : chapters;

  // Observe chapter cards entering the viewport so non-English summaries translate to English progressively
  useEffect(() => {
    if (loading || !reader?.authUser || visibleChapters.length === 0) {
      setVisibleBatchIds([]);
      return undefined;
    }

    const initialIds = visibleChapters
      .slice(0, 24)
      .filter((ch) => ch._id && ch.summary && detectSummarySourceLang(ch.summary) !== SUMMARY_TARGET_LANGUAGE)
      .map((ch) => ch._id);
    if (initialIds.length > 0) {
      setVisibleBatchIds(initialIds);
    } else {
      setVisibleBatchIds([]);
    }

    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }

    const obs = new IntersectionObserver(
      (entries) => {
        const newlyVisible = [];
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const chId = entry.target.getAttribute('data-summary-ch-id');
            if (chId) newlyVisible.push(chId);
          }
        }
        if (newlyVisible.length > 0) {
          setVisibleBatchIds((prev) => {
            const set = new Set(prev);
            let changed = false;
            for (const id of newlyVisible) {
              if (!set.has(id)) {
                set.add(id);
                changed = true;
              }
            }
            return changed ? Array.from(set) : prev;
          });
        }
      },
      { rootMargin: '320px 0px' }
    );
    observerRef.current = obs;

    const nodes = document.querySelectorAll('[data-summary-ch-id]');
    nodes.forEach((el) => obs.observe(el));

    return () => {
      obs.disconnect();
      observerRef.current = null;
    };
  }, [loading, reader?.authUser, slug, selectedSectionNum, chapters.length]);

  // Batch-translate visible non-English chapter summaries strictly to English
  useEffect(() => {
    if (loading || !reader?.authUser || visibleBatchIds.length === 0) {
      return undefined;
    }

    const visibleSet = new Set(visibleBatchIds);
    const cache = summaryMapRef.current || {};
    const pending = visibleChapters.filter((ch) => {
      if (!ch?._id || !visibleSet.has(ch._id) || !ch.summary || !ch.summary.trim()) return false;
      if (detectSummarySourceLang(ch.summary) === SUMMARY_TARGET_LANGUAGE) return false;
      const cacheKey = `chapter-summary:${ch._id}:${SUMMARY_TARGET_LANGUAGE}`;
      if (cache[cacheKey]?.translatedText) return false;
      if (inFlightSummaryRef.current.has(`${ch._id}:${SUMMARY_TARGET_LANGUAGE}`)) return false;
      return true;
    });

    if (pending.length === 0) return undefined;

    let cancelled = false;
    const timerId = setTimeout(async () => {
      if (cancelled) return;
      const queue = pending.slice(0, 24);
      const activeKeys = queue.map((ch) => `${ch._id}:${SUMMARY_TARGET_LANGUAGE}`);
      activeKeys.forEach((k) => inFlightSummaryRef.current.add(k));
      setTranslatingSummaryIds((prev) => {
        const next = new Set(prev);
        queue.forEach((ch) => next.add(ch._id));
        return next;
      });

      try {
        const res = await api.post(
          '/ai/translate-batch',
          {
            targetLanguage: SUMMARY_TARGET_LANGUAGE,
            forceAi: false,
            mode: 'summary',
            items: queue.map((ch) => {
              const srcLang = detectSummarySourceLang(ch.summary);
              return {
                passageId: `chapter-summary:${ch._id}`,
                displayReference: ch.title || `Chapter ${ch.chapterNumber}`,
                sanskritText: srcLang === 'sa' ? ch.summary : undefined,
                sourceText: ch.summary,
                sourceLanguage: srcLang,
              };
            }),
          },
          { timeoutMs: 45000 }
        );

        if (!cancelled && res?.success && Array.isArray(res.data)) {
          if (cacheAiTranslationsBatch) {
            cacheAiTranslationsBatch(SUMMARY_TARGET_LANGUAGE, res.data);
          } else {
            const updates = {};
            for (const item of res.data) {
              const idKey = item?.passageId;
              if (idKey && item?.translatedText) {
                updates[`${idKey}:${SUMMARY_TARGET_LANGUAGE}`] = item;
              }
            }
            if (Object.keys(updates).length > 0) {
              setLocalSummaryMap((prev) => ({ ...prev, ...updates }));
            }
          }
          if (pending.length > queue.length) {
            setSummaryQueueSeq((n) => n + 1);
          }
        }
      } catch (err) {
        if (!cancelled) {
          console.warn('Chapter summary translation notice:', err);
        }
      } finally {
        activeKeys.forEach((k) => inFlightSummaryRef.current.delete(k));
        if (!cancelled) {
          setTranslatingSummaryIds((prev) => {
            const next = new Set(prev);
            queue.forEach((ch) => next.delete(ch._id));
            return next;
          });
        }
      }
    }, 80);

    return () => {
      cancelled = true;
      clearTimeout(timerId);
    };
  }, [loading, reader?.authUser, visibleBatchIds, visibleChapters.length, summaryQueueSeq, cacheAiTranslationsBatch]);

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <OmLoader size="lg" message="Loading authentic scripture details..." />
      </div>
    );
  }

  if (error || !scripture) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 space-y-4">
        <div className="p-6 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-800 dark:text-red-200 space-y-3">
          <div className="flex items-center gap-2 font-semibold">
            <AlertCircle className="w-4 h-4" />
            <span>{error || 'Scripture not found.'}</span>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={loadDetail} className="px-4 py-2 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-700">
              Retry
            </button>
            <Link href="/scriptures" className="underline">
              Back to Scripture Library
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const primaryEdition = editions[0];
  const topLabels = getEpicUnitLabels(sections[0]?.sectionType, scripture.slug);
  const firstChapterNum = chapters[0]?.chapterNumber || 1;
  const firstLocalNum = chapters[0]?.localChapterNumber || firstChapterNum;
  const completedChapterNums = new Set(
    reader ? reader.readState?.chaptersBySlug?.[slug] || [] : fallbackChaptersRead
  );
  const activeCheckpoint = reader?.getReadingCheckpoint
    ? reader.getReadingCheckpoint(slug)
    : fallbackCheckpoint;
  const checkpointChapter = activeCheckpoint
    ? chapters.find((ch) => Number(ch.chapterNumber) === Number(activeCheckpoint.chapterNumber))
    : null;
  const checkpointSection = checkpointChapter?.sectionId
    ? sectionById.get(checkpointChapter.sectionId)
    : checkpointChapter
    ? sections.find((s) => s.sectionNumber === checkpointChapter.sectionNumber)
    : null;
  const cpLabels = getEpicUnitLabels(
    checkpointSection?.sectionType || sections[0]?.sectionType,
    scripture.slug
  );
  const cpDisplayUnitNum =
    activeCheckpoint?.localChapterNumber ||
    checkpointChapter?.localChapterNumber ||
    activeCheckpoint?.chapterNumber ||
    firstChapterNum;
  const resumeHref = activeCheckpoint
    ? buildResumeUrl(scripture.slug, activeCheckpoint.chapterNumber, activeCheckpoint.passageNumber)
    : buildResumeUrl(scripture.slug, firstChapterNum, 0);

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8 sm:space-y-12">
      <nav className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-500">
        <Link href="/" className="hover:text-amber-600">Home</Link>
        <span>/</span>
        <Link href="/scriptures" className="hover:text-amber-600">Scriptures</Link>
        <span>/</span>
        <span className="text-stone-800 dark:text-stone-200 font-medium">{scripture.title}</span>
      </nav>

      <div className="bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 rounded-3xl p-5 sm:p-8 lg:p-12 shadow-card space-y-6">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
          <div className="space-y-4 max-w-3xl">
            <span className="text-xs font-bold text-amber-700 dark:text-amber-400 uppercase tracking-widest bg-amber-50 dark:bg-amber-950/60 px-3 py-1 rounded-full border border-amber-200 dark:border-amber-800">
              {scripture.categoryId?.name || 'Sacred Scripture'}
            </span>

            <div>
              <h1 className="font-serif text-3xl sm:text-5xl font-bold text-stone-900 dark:text-stone-100">
                {scripture.title}
              </h1>
              <p className="font-sanskrit text-2xl text-amber-700 dark:text-amber-400 mt-2">
                {scripture.sanskritTitle}
              </p>
              <p className="font-serif italic text-sm text-stone-500 mt-1">
                {scripture.transliteratedTitle}
              </p>
            </div>

            <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
              {scripture.description}
            </p>

            <div className="flex flex-wrap items-center gap-6 text-xs text-stone-500 pt-2">
              <span>Author: <strong>{scripture.traditionalAuthor}</strong></span>
              <span>Period: <strong>{scripture.estimatedPeriod}</strong></span>
              <span>Total {topLabels.unitPlural}: <strong>{scripture.totalChapters}</strong></span>
              <span>Passages: <strong>{scripture.totalPassages}</strong></span>
              {completedChapterNums.size > 0 && (
                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{completedChapterNums.size} / {chapters.length || scripture.totalChapters} {topLabels.unitPlural} Read</span>
                </span>
              )}
            </div>
          </div>

          <div className="w-full md:w-auto shrink-0 flex flex-col items-stretch md:items-end gap-2">
            {activeCheckpoint ? (
              <>
                <Link
                  href={resumeHref}
                  className="w-full md:w-auto px-6 sm:px-8 py-3.5 rounded-full bg-amber-600 hover:bg-amber-700 text-white font-semibold text-sm shadow-md transition-all flex items-center justify-center gap-2"
                >
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>
                    Continue Reading ({cpLabels.unitShort} {cpDisplayUnitNum}
                    {activeCheckpoint.passageNumber > 0 ? ` • Verse ${activeCheckpoint.passageNumber}` : ''})
                  </span>
                </Link>
                {(activeCheckpoint.chapterNumber !== firstChapterNum || activeCheckpoint.passageNumber > 1) && (
                  <Link
                    href={`/scriptures/${scripture.slug}/chapter/${firstChapterNum}`}
                    className="text-xs font-medium text-stone-500 hover:text-amber-600 transition-colors text-center md:text-right"
                  >
                    Or start from {topLabels.unitSingular} {firstLocalNum}
                  </Link>
                )}
              </>
            ) : (
              <Link
                href={`/scriptures/${scripture.slug}/chapter/${firstChapterNum}`}
                className="w-full md:w-auto px-6 sm:px-8 py-3.5 rounded-full bg-amber-600 hover:bg-amber-700 text-white font-semibold text-sm shadow-md transition-all flex items-center justify-center gap-2"
              >
                <BookOpen className="w-4 h-4" />
                <span>Start Reading ({sections.length > 0 ? `${topLabels.unitSingular} ${firstLocalNum}` : `Chapter ${firstChapterNum}`})</span>
              </Link>
            )}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-amber-50/60 dark:bg-[#141211] border border-amber-200/70 dark:border-amber-900/50 flex items-start gap-3 text-xs text-amber-900 dark:text-amber-300">
          <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <p>
            <strong>Traditional Attribution:</strong>{' '}
            {scripture.traditionalAuthor || 'Classical Rishi & Sacred Tradition'}
            {primaryEdition
              ? ` • Canonical Text (${primaryEdition.spdxLicenseId || 'CC-PD-Mark'}) • Status: ${primaryEdition.verificationStatus || 'VERIFIED'}.`
              : ' • Verified Canonical Text.'}
          </p>
        </div>
      </div>

      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-stone-200 dark:border-stone-800 pb-4">
          <h2 className="font-serif text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
            <Layers className="w-5 h-5 text-amber-600 shrink-0" />
            <span>{sections.length > 0 ? `${topLabels.sectionPlural} & ${topLabels.unitPlural}` : 'Chapters & Sections'}</span>
          </h2>
          <span className="text-xs text-stone-500 font-medium">
            {sections.length > 0 ? `${sections.length} ${topLabels.sectionPlural} • ` : ''}{chapters.length} Indexed {topLabels.unitPlural}
          </span>
        </div>

        {sections.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {chapters.length <= 120 && (
              <button
                onClick={() => setSelectedSectionNum('all')}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  selectedSectionNum === 'all'
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white dark:bg-[#1A1816] text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-800'
                }`}
              >
                All {topLabels.sectionPlural}
              </button>
            )}
            {sections.map((sec) => (
              <button
                key={sec._id}
                onClick={() => setSelectedSectionNum(String(sec.sectionNumber))}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  selectedSectionNum === String(sec.sectionNumber)
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white dark:bg-[#1A1816] text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-800 hover:border-amber-500'
                }`}
              >
                {sec.sectionNumber}. {sec.title}
              </button>
            ))}
          </div>
        )}

        <div className="space-y-4">
          {visibleChapters.map((ch) => {
            const sec = ch.sectionId
              ? sectionById.get(ch.sectionId)
              : sections.find((s) => s.sectionNumber === ch.sectionNumber);
            const chapterLabels = getEpicUnitLabels(sec?.sectionType || sections[0]?.sectionType, scripture.slug);
            const badgeNum = ch.localChapterNumber || ch.chapterNumber;
            const isChapterDone = completedChapterNums.has(Number(ch.chapterNumber));
            const isLastReadChapter =
              Boolean(activeCheckpoint) && Number(ch.chapterNumber) === Number(activeCheckpoint.chapterNumber);
            const chapterHref = isLastReadChapter
              ? buildResumeUrl(scripture.slug, ch.chapterNumber, activeCheckpoint.passageNumber)
              : `/scriptures/${scripture.slug}/chapter/${ch.chapterNumber}`;
            const rawSummary = ch.summary || '';
            const srcLang = detectSummarySourceLang(rawSummary);
            const localizedSummaryEntry =
              rawSummary && srcLang !== SUMMARY_TARGET_LANGUAGE
                ? mergedSummaryMap[`chapter-summary:${ch._id}:${SUMMARY_TARGET_LANGUAGE}`]
                : null;
            const isTranslatingSummary = translatingSummaryIds.has(ch._id);
            const displaySummary = localizedSummaryEntry?.translatedText
              ? localizedSummaryEntry.translatedText
              : isTranslatingSummary
              ? 'Translating summary to English...'
              : rawSummary;
            return (
            <Link
              key={ch._id}
              data-summary-ch-id={ch._id}
              href={chapterHref}
              className={`p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#1A1816] border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 shadow-subtle hover:shadow-card group ${
                isLastReadChapter
                  ? 'border-amber-400 dark:border-amber-600 ring-1 ring-amber-400/40'
                  : isChapterDone
                  ? 'border-emerald-300/80 dark:border-emerald-800/70 hover:border-emerald-500'
                  : 'border-stone-200 dark:border-stone-800 hover:border-amber-400'
              }`}
            >
              <div className="space-y-1.5 max-w-3xl">
                <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
                  <span
                    className={`w-8 h-8 rounded-full font-bold text-xs flex items-center justify-center shrink-0 ${
                      isChapterDone
                        ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-100 dark:bg-stone-800 text-amber-800 dark:text-amber-400'
                    }`}
                  >
                    {badgeNum}
                  </span>
                  {sec && (
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
                      {sec.title}
                    </span>
                  )}
                  <h3 className="font-serif text-base sm:text-lg font-bold text-stone-900 dark:text-stone-100 group-hover:text-amber-600 transition-colors">
                    {ch.title}
                  </h3>
                  {ch.sanskritTitle && (
                    <span className="font-sanskrit text-amber-700 dark:text-amber-400 text-sm hidden sm:inline-block">
                      {ch.sanskritTitle}
                    </span>
                  )}
                  {isLastReadChapter && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[11px] font-semibold">
                      <Clock className="w-3 h-3" />
                      <span>
                        Continue Here{activeCheckpoint.passageNumber > 0 ? ` • Verse ${activeCheckpoint.passageNumber}` : ''}
                      </span>
                    </span>
                  )}
                  {isChapterDone && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Completed</span>
                    </span>
                  )}
                </div>
                {displaySummary && (
                  <p className="text-xs text-stone-500 dark:text-stone-400 sm:pl-11 leading-relaxed">
                    {displaySummary}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-3 text-xs font-semibold text-amber-600 shrink-0">
                <span>
                  {sections.length > 0
                    ? chapterLabels.readAction || 'Read Chapter'
                    : `${ch.passageCount} Verses`}
                </span>
                <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </div>
            </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
