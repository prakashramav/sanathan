'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { 
  ChevronLeft, 
  ChevronRight, 
  ArrowLeft,
  ShieldCheck,
  AlertCircle,
  CheckCircle2
} from 'lucide-react';
import TypographyControls from '@/components/reader/TypographyControls';
import VerseCard from '@/components/reader/VerseCard';
import { useOptionalReader } from '@/context/ReaderContext';
import { api, extractApiError } from '@/services/api';
import { getEpicUnitLabels } from '@/utils/scriptureLabels';
import { tryLoadStaticTranslations } from '@/utils/staticCorpus';
import { prewarmChapterChants, splitSanskritChantChunks, warmTtsSegment } from '@/utils/ttsAudioCache';
import { applyPassageReadChange, loadLocalReadState, saveLocalReadState } from '@/utils/readingProgress';
import OmLoader from '@/components/common/OmLoader';

export default function ChapterReaderPage({ params }) {
  const { slug, chapterNum } = params;
  const currentChapterNum = parseInt(chapterNum || '1', 10);
  const reader = useOptionalReader();
  const activeAiLang = reader?.aiTargetLanguage || '';
  const cacheAiTranslationsBatch = reader?.cacheAiTranslationsBatch;
  const setBatchTranslatingLang = reader?.setBatchTranslatingLang;
  const aiTranslationsRef = useRef(reader?.aiTranslations || {});
  aiTranslationsRef.current = reader?.aiTranslations || {};
  const lastPrefetchKeyRef = useRef('');

  const [scripture, setScripture] = useState(null);
  const [sections, setSections] = useState([]);
  const [chapters, setChapters] = useState([]);
  const [currentChapter, setCurrentChapter] = useState(null);
  const [passages, setPassages] = useState([]);
  const [editions, setEditions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [fallbackReadState, setFallbackReadState] = useState({ passages: [], chaptersBySlug: {} });
  const hydratedProgressSlugRef = useRef('');

  useEffect(() => {
    if (!reader) {
      setFallbackReadState(loadLocalReadState(null));
    }
  }, [reader]);

  const loadLiveChapter = useCallback(async () => {
    setLoading(true);
    setError('');
    // Fetch light scripture metadata + chapter list first so large epics (Ramayana/Mahabharata) never transfer 100k verses at once
    const res = await api.get(`/scriptures/${slug}`);
    if (res.success && res.data?.scripture && Array.isArray(res.data.chapters)) {
      setScripture(res.data.scripture);
      setSections(Array.isArray(res.data.sections) ? res.data.sections : []);
      setChapters(res.data.chapters);
      setEditions(Array.isArray(res.data.editions) ? res.data.editions : []);

      const matchedCh =
        res.data.chapters.find((c) => c.chapterNumber === currentChapterNum) ||
        res.data.chapters[0];

      if (matchedCh) {
        setCurrentChapter(matchedCh);
        if (Array.isArray(matchedCh.passages)) {
          setPassages(matchedCh.passages);
        } else {
          const passRes = await api.get(`/passages/chapter/${matchedCh._id}`);
          if (passRes.success && Array.isArray(passRes.data?.passages)) {
            setPassages(passRes.data.passages);
          } else {
            setPassages([]);
          }
        }
      } else {
        setPassages([]);
      }
    } else {
      setError(extractApiError(res, 'Failed to load chapter content from the backend API.'));
    }
    setLoading(false);
  }, [slug, currentChapterNum]);

  useEffect(() => {
    loadLiveChapter();
  }, [loadLiveChapter]);

  // Pre-warm chapter Sanskrit opening chunks in idle GPU worker + preload top chunk into browser RAM
  useEffect(() => {
    if (loading || !reader?.authUser || !Array.isArray(passages) || passages.length === 0) return undefined;
    prewarmChapterChants(passages, `${slug}:${currentChapterNum}`);
    const first = passages[0];
    const firstText = first?.sanskritText || first?.transliteration;
    if (firstText && !first?.audio?.audioUrl) {
      const openingChunk = splitSanskritChantChunks(firstText)[0];
      if (openingChunk) {
        warmTtsSegment({ text: openingChunk, lang: 'sa' });
      }
    }
    return undefined;
  }, [loading, reader?.authUser, passages, slug, currentChapterNum]);

  // Hydrate server reading progress when an authenticated reader opens a scripture
  useEffect(() => {
    const authUser = reader?.authUser;
    const hydrateFn = reader?.hydrateServerReadState;
    if (!authUser || !hydrateFn || chapters.length === 0) return;

    const hydrationKey = `${authUser._id || authUser.id || authUser.email}:${slug}`;
    if (hydratedProgressSlugRef.current === hydrationKey) return;
    hydratedProgressSlugRef.current = hydrationKey;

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

  // Bulk-translate chapter shlokas in fast chunks whenever a target language is active
  useEffect(() => {
    if (
      loading ||
      !activeAiLang ||
      !Array.isArray(passages) ||
      passages.length === 0 ||
      !cacheAiTranslationsBatch
    ) {
      return undefined;
    }

    const firstId = passages[0]?._id || passages[0]?.displayReference || '';
    const batchKey = `${slug}:${currentChapterNum}:${activeAiLang}:${passages.length}:${firstId}`;
    if (lastPrefetchKeyRef.current === batchKey) return undefined;

    const currentCache = aiTranslationsRef.current || {};
    const uncached = passages.filter((p) => {
      const k = p._id || p.displayReference;
      return k && !currentCache[`${k}:${activeAiLang}`];
    });
    if (uncached.length === 0) {
      lastPrefetchKeyRef.current = batchKey;
      return undefined;
    }

    let cancelled = false;
    setBatchTranslatingLang?.(activeAiLang);

    const buildPayloadItems = (slice) =>
      slice.map((p) => {
        const existingEn = (p.translations || []).find((t) => t.language === 'en')?.translatedText;
        const existingHi = (p.translations || []).find((t) => t.language === 'hi')?.translatedText;
        return {
          passageId: p._id,
          reference: p.displayReference,
          displayReference: p.displayReference,
          sanskritText: p.sanskritText,
          sourceText: activeAiLang !== 'en' ? existingEn || existingHi : existingHi,
          sourceLanguage: activeAiLang !== 'en' ? (existingEn ? 'en' : 'hi') : 'hi',
        };
      });

    const runBatchSlice = async (slice) => {
      const payload = { targetLanguage: activeAiLang, forceAi: true, items: buildPayloadItems(slice) };
      let res = await api.post('/ai/translate-batch', payload, { timeoutMs: 45000 });
      if (!cancelled && !res.success && (res.status === 503 || res.status === 429)) {
        await new Promise((r) => setTimeout(r, 1500));
        if (!cancelled) {
          res = await api.post('/ai/translate-batch', payload, { timeoutMs: 45000 });
        }
      }
      return res;
    };

    // Defer 0ms so React 18 StrictMode's simulated unmount cancels Setup 1 cleanly before dispatching HTTP calls
    const timerId = setTimeout(async () => {
      if (cancelled) return;
      try {
        let remaining = uncached;
        const staticItems = await tryLoadStaticTranslations(slug, currentChapterNum, activeAiLang);
        if (!cancelled && Array.isArray(staticItems) && staticItems.length > 0) {
          cacheAiTranslationsBatch(activeAiLang, staticItems);
          const covered = new Set(
            staticItems.map((it) => it?.passageId || it?.displayReference).filter(Boolean)
          );
          remaining = uncached.filter((p) => !covered.has(p._id) && !covered.has(p.displayReference));
        }
        if (cancelled) return;
        if (remaining.length === 0) {
          lastPrefetchKeyRef.current = batchKey;
          return;
        }

        // Prioritize first 6 above-the-fold verses so meanings render in ~1.5-2.5s
        const firstSlice = remaining.slice(0, 6);
        const firstRes = await runBatchSlice(firstSlice);
        const firstOk = Boolean(firstRes.success && Array.isArray(firstRes.data) && firstRes.data.length > 0);
        if (!cancelled && firstOk) {
          cacheAiTranslationsBatch(activeAiLang, firstRes.data);
        }

        let allOk = firstOk;
        for (let idx = 6; idx < remaining.length && !cancelled; idx += 12) {
          const chunk = remaining.slice(idx, idx + 12);
          const chunkRes = await runBatchSlice(chunk);
          if (!cancelled && chunkRes.success && Array.isArray(chunkRes.data) && chunkRes.data.length > 0) {
            cacheAiTranslationsBatch(activeAiLang, chunkRes.data);
          } else {
            allOk = false;
          }
        }

        if (!cancelled && allOk) {
          lastPrefetchKeyRef.current = batchKey;
        }
      } catch (err) {
        if (!cancelled) {
          console.warn('Chapter batch translation prefetch notice:', err);
        }
      } finally {
        if (!cancelled) {
          setBatchTranslatingLang?.('');
        }
      }
    }, 0);

    return () => {
      cancelled = true;
      clearTimeout(timerId);
      setBatchTranslatingLang?.('');
    };
  }, [loading, activeAiLang, passages, slug, currentChapterNum, cacheAiTranslationsBatch, setBatchTranslatingLang]);

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <OmLoader size="lg" message="Loading verified chapter passages..." />
      </div>
    );
  }

  if (error || !scripture) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 space-y-4">
        <div className="p-6 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-800 dark:text-red-200 space-y-3">
          <div className="flex items-center gap-2 font-semibold">
            <AlertCircle className="w-4 h-4" />
            <span>{error || 'Unable to load chapter.'}</span>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={loadLiveChapter} className="px-4 py-2 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-700">
              Retry
            </button>
            <Link href="/scriptures" className="underline">
              Back to Scriptures
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const currentIdx = chapters.findIndex((c) => c.chapterNumber === (currentChapter?.chapterNumber || currentChapterNum));
  const prevChapter = currentIdx > 0 ? chapters[currentIdx - 1] : null;
  const nextChapter = currentIdx >= 0 && currentIdx < chapters.length - 1 ? chapters[currentIdx + 1] : null;
  const primaryEdition = editions[0];
  const sectionById = new Map(sections.map((s) => [s._id, s]));
  const currentSection = currentChapter?.sectionId ? sectionById.get(currentChapter.sectionId) : null;
  const topLabels = getEpicUnitLabels(sections[0]?.sectionType, scripture.slug);
  const currentLabels = getEpicUnitLabels(currentSection?.sectionType || sections[0]?.sectionType, scripture.slug);
  const prevLabels = prevChapter
    ? getEpicUnitLabels(sectionById.get(prevChapter.sectionId)?.sectionType || sections[0]?.sectionType, scripture.slug)
    : currentLabels;
  const nextLabels = nextChapter
    ? getEpicUnitLabels(sectionById.get(nextChapter.sectionId)?.sectionType || sections[0]?.sectionType, scripture.slug)
    : currentLabels;

  const activePassagesReadSet = new Set(
    reader?.readState?.passages ?? fallbackReadState.passages ?? []
  );
  const readInChapterCount = passages.reduce(
    (acc, p) => (activePassagesReadSet.has(String(p._id)) ? acc + 1 : acc),
    0
  );
  const isChapterFlagged = reader?.isChapterRead
    ? reader.isChapterRead(slug, currentChapter?.chapterNumber || currentChapterNum)
    : (fallbackReadState.chaptersBySlug?.[slug] || []).includes(Number(currentChapter?.chapterNumber || currentChapterNum));
  const isCurrentChapterRead =
    isChapterFlagged || (passages.length > 0 && readInChapterCount === passages.length);

  const applyReadUpdate = (passageIds, options) => {
    if (reader?.setPassagesReadState) {
      reader.setPassagesReadState(passageIds, options);
    } else {
      setFallbackReadState((prev) => {
        const next = applyPassageReadChange(prev, passageIds, options);
        saveLocalReadState(null, next);
        return next;
      });
    }
  };

  const handleToggleVerseRead = async (passage, nextRead) => {
    if (!passage?._id) return;
    const pid = String(passage._id);
    const updatedSet = new Set(activePassagesReadSet);
    if (nextRead) {
      updatedSet.add(pid);
    } else {
      updatedSet.delete(pid);
    }
    const allInChapterNowRead =
      passages.length > 0 && passages.every((p) => updatedSet.has(String(p._id)));

    const chNumber = currentChapter?.chapterNumber || currentChapterNum;
    applyReadUpdate([pid], {
      slug,
      chapterNumber: chNumber,
      markChapter: nextRead ? allInChapterNowRead : false,
      completed: nextRead,
    });

    if (reader?.authUser && scripture?._id && currentChapter?._id) {
      await api.post('/user/progress', {
        scriptureId: scripture._id,
        chapterId: currentChapter._id,
        passageId: pid,
        completed: nextRead,
        markChapterComplete: nextRead ? allInChapterNowRead : false,
      });
    }
  };

  const handleToggleChapterRead = async () => {
    const targetCompleted = !isCurrentChapterRead;
    const chNumber = currentChapter?.chapterNumber || currentChapterNum;
    const chapterPassageIds = passages.map((p) => String(p._id)).filter(Boolean);

    applyReadUpdate(chapterPassageIds, {
      slug,
      chapterNumber: chNumber,
      markChapter: targetCompleted,
      completed: targetCompleted,
    });

    if (reader?.authUser && scripture?._id && currentChapter?._id) {
      if (chapterPassageIds.length === 0) {
        await api.post('/user/progress', {
          scriptureId: scripture._id,
          chapterId: currentChapter._id,
          completed: targetCompleted,
          markChapterComplete: targetCompleted,
        });
        return;
      }

      for (let idx = 0; idx < chapterPassageIds.length; idx += 500) {
        const chunk = chapterPassageIds.slice(idx, idx + 500);
        await api.post('/user/progress', {
          scriptureId: scripture._id,
          chapterId: currentChapter._id,
          passageId: chunk[chunk.length - 1],
          passageIds: chunk,
          completed: targetCompleted,
          markChapterComplete: targetCompleted,
        });
      }
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 sm:pb-12 space-y-6 sm:space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200 dark:border-stone-800 pb-4">
        <Link
          href={`/scriptures/${scripture.slug}`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 hover:text-amber-600 transition-colors"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Back to {scripture.title} Overview (All {scripture.totalChapters} {topLabels.unitPlural})</span>
        </Link>

        <div className="flex items-center gap-2 text-xs w-full sm:w-auto min-w-0">
          <span className="text-stone-400 font-medium shrink-0">
            {currentLabels.unitSingular}:
          </span>
          <select
            value={currentChapter?.chapterNumber || currentChapterNum}
            onChange={(e) => {
              window.location.href = `/scriptures/${scripture.slug}/chapter/${e.target.value}`;
            }}
            className="w-full sm:w-auto sm:max-w-xs md:max-w-sm truncate bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-stone-800 dark:text-stone-200 focus:outline-none focus:ring-1 focus:ring-amber-500"
          >
            {chapters.map((ch) => {
              const sec = ch.sectionId ? sectionById.get(ch.sectionId) : null;
              const prefix = sec ? `${sec.title} • ` : '';
              const chLabels = getEpicUnitLabels(sec?.sectionType || sections[0]?.sectionType, scripture.slug);
              const countSuffix =
                sections.length > 0
                  ? ''
                  : ` (${ch.passages?.length ?? ch.passageCount} Verses)`;
              return (
                <option key={ch._id} value={ch.chapterNumber}>
                  {prefix}{chLabels.unitShort} {ch.localChapterNumber || ch.chapterNumber}: {ch.title}{countSuffix}
                  {(reader?.isChapterRead ? reader.isChapterRead(slug, ch.chapterNumber) : (fallbackReadState.chaptersBySlug?.[slug] || []).includes(Number(ch.chapterNumber)))
                    ? ' ✓'
                    : ''}
                </option>
              );
            })}
          </select>
        </div>
      </div>

      <div className="text-center space-y-3 py-4">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300 text-xs font-bold tracking-widest uppercase">
          <span>{scripture.title}</span>
          {currentSection && (
            <>
              <span>•</span>
              <span>{currentSection.title}</span>
            </>
          )}
          <span>•</span>
          <span>
            {currentLabels.unitSingular}{' '}
            {currentChapter?.localChapterNumber || currentChapter?.chapterNumber || currentChapterNum}
          </span>
        </div>
        <h1 className="font-serif text-3xl sm:text-4xl font-bold text-stone-900 dark:text-stone-100">
          {currentChapter?.title}
        </h1>
        <p className="font-sanskrit text-2xl text-amber-700 dark:text-amber-400">
          {currentChapter?.sanskritTitle}
        </p>
        <p className="text-xs text-stone-500 max-w-xl mx-auto leading-relaxed italic">
          {currentChapter?.summary}
        </p>

        <div className="pt-2 flex flex-wrap items-center justify-center gap-2 text-xs text-stone-400 font-mono">
          <span>{passages.length} verified verses loaded</span>
          {passages.length > 0 && (
            <>
              <span>•</span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-sans font-semibold ${
                  isCurrentChapterRead
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                    : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {readInChapterCount}/{passages.length} verses read
              </span>
            </>
          )}
          {primaryEdition && (
            <>
              <span>•</span>
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                <ShieldCheck className="w-3.5 h-3.5" />
                {scripture.traditionalAuthor ? `${scripture.traditionalAuthor} • ` : ''}Canonical Text ({primaryEdition.spdxLicenseId || 'CC-PD-Mark'})
              </span>
            </>
          )}
        </div>
      </div>

      <TypographyControls />

      <div className="space-y-6">
        {passages.length > 0 ? (
          passages.map((p) => (
            <VerseCard
              key={p._id}
              passage={p}
              chapterTitle={currentChapter?.title}
              scriptureTitle={scripture.title}
              chapterManagedBatch={Boolean(activeAiLang)}
              isRead={activePassagesReadSet.has(String(p._id))}
              onToggleRead={handleToggleVerseRead}
            />
          ))
        ) : (
          <div className="p-8 text-center bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 rounded-2xl text-xs text-stone-500 space-y-2">
            <p className="font-semibold text-stone-700 dark:text-stone-300">
              Chapter {currentChapterNum} passages have not yet been digitized into this archive.
            </p>
            <p>Only verified public-domain recensions are published to ensure textual authenticity.</p>
          </div>
        )}
      </div>

      <div className="pt-8 border-t border-stone-200 dark:border-stone-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        {prevChapter ? (
          <Link
            href={`/scriptures/${scripture.slug}/chapter/${prevChapter.chapterNumber}`}
            className="px-5 py-2.5 rounded-full bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Previous {prevLabels.unitSingular} ({prevLabels.unitShort} {prevChapter.localChapterNumber || prevChapter.chapterNumber})</span>
          </Link>
        ) : (
          <div className="text-xs text-stone-400 font-medium italic text-center sm:text-left">
            Beginning of {scripture.title}
          </div>
        )}

        <button
          type="button"
          onClick={handleToggleChapterRead}
          aria-pressed={isCurrentChapterRead}
          className={`px-5 py-2.5 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors border ${
            isCurrentChapterRead
              ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600 shadow-sm'
              : 'bg-white dark:bg-[#1A1816] hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800'
          }`}
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>
            {isCurrentChapterRead
              ? `${currentLabels.unitSingular} Completed`
              : `Mark ${currentLabels.unitSingular} as Read`}
          </span>
        </button>

        {nextChapter ? (
          <Link
            href={`/scriptures/${scripture.slug}/chapter/${nextChapter.chapterNumber}`}
            className="px-6 py-2.5 rounded-full bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm transition-colors"
          >
            <span>Next {nextLabels.unitSingular} ({nextLabels.unitShort} {nextChapter.localChapterNumber || nextChapter.chapterNumber})</span>
            <ChevronRight className="w-4 h-4" />
          </Link>
        ) : (
          <div className="text-xs text-amber-700 dark:text-amber-400 font-semibold text-center sm:text-right">
            ✓ Final Available {currentLabels.unitSingular} Completed
          </div>
        )}
      </div>
    </div>
  );
}
