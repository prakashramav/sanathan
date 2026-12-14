'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useReader } from '@/context/ReaderContext';
import { useAuth } from '@/context/AuthContext';
import { deriveAuthFlags } from '@/utils/authHelpers';
import { api, extractApiError } from '@/services/api';
import { splitSanskritChantChunks, warmTtsSegment } from '@/utils/ttsAudioCache';
import OmLoader from '@/components/common/OmLoader';
import {
  convertSanskritToScript,
  getScriptMeta,
  INDIAN_LANGUAGE_OPTIONS,
} from '@/utils/indicScriptConverter';
import {
  Bookmark,
  Volume2,
  BookOpen,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Languages,
  Loader2,
  CheckCircle2,
  Lock,
} from 'lucide-react';

// Shared chapter-level queue so scrolling translates visible shlokas automatically without bursting API limits
const MAX_CONCURRENT_TRANSLATIONS = 2;
const activeTranslationPromises = new Map();
const pendingTranslationQueue = [];
let activeTranslationWorkers = 0;

function drainTranslationQueue() {
  while (activeTranslationWorkers < MAX_CONCURRENT_TRANSLATIONS && pendingTranslationQueue.length > 0) {
    const nextJob = pendingTranslationQueue.shift();
    activeTranslationWorkers += 1;
    Promise.resolve()
      .then(nextJob.taskFn)
      .then(nextJob.resolve, nextJob.reject)
      .finally(() => {
        activeTranslationWorkers = Math.max(0, activeTranslationWorkers - 1);
        drainTranslationQueue();
      });
  }
}

function enqueuePassageTranslation(dedupeKey, taskFn) {
  if (activeTranslationPromises.has(dedupeKey)) {
    return activeTranslationPromises.get(dedupeKey);
  }
  const promise = new Promise((resolve, reject) => {
    pendingTranslationQueue.push({ taskFn, resolve, reject });
    drainTranslationQueue();
  }).finally(() => {
    activeTranslationPromises.delete(dedupeKey);
  });
  activeTranslationPromises.set(dedupeKey, promise);
  return promise;
}

export default function VerseCard({
  passage,
  chapterTitle,
  scriptureTitle,
  chapterManagedBatch = false,
  isRead: controlledIsRead,
  onToggleRead = null,
  onEngageVerse = null,
  isResumedVerse = false,
}) {
  const reader = useReader();
  const {
    scriptMode,
    aiTargetLanguage,
    setAiTargetLanguage,
    aiTranslations,
    cacheAiTranslation,
    batchTranslatingLang,
    viewMode,
    fontSize,
    lineHeight,
    currentAudio,
    setCurrentAudio,
    isPassageRead,
    setPassagesReadState,
  } = reader;
  const auth = useAuth() || {};
  const user = auth?.user || reader?.authUser || null;
  const updateAiQuota = auth?.updateAiQuota || reader?.updateAiQuota;
  const isProUser = Boolean(auth?.isPremium ?? (reader?.isPremium || deriveAuthFlags(user).isPremium));
  const remainingDailyAi = !isProUser ? (user?.entitlement?.dailyAiRemaining ?? 3) : null;

  const [isBookmarked, setIsBookmarked] = useState(false);
  const [localFallbackRead, setLocalFallbackRead] = useState(false);
  const [showPadavibhaga, setShowPadavibhaga] = useState(false);
  const [showCommentaries, setShowCommentaries] = useState(false);
  const [aiTranslateLoading, setAiTranslateLoading] = useState(false);
  const [aiTranslateError, setAiTranslateError] = useState('');
  const [aiLimitReached, setAiLimitReached] = useState(false);
  const [chantUpgradeNotice, setChantUpgradeNotice] = useState(false);
  const [isNearViewport, setIsNearViewport] = useState(false);
  const cardRef = useRef(null);
  const lastAutoAttemptKeyRef = useRef('');

  const handleBookmark = async () => {
    if (!user) {
      alert('Please sign in to bookmark verses to your personal study dashboard.');
      return;
    }
    setIsBookmarked(!isBookmarked);
    onEngageVerse?.(passage);
    await api.post('/user/bookmarks', { passageId: passage._id, label: passage.displayReference });
  };

  const passageCacheKey = passage._id || passage.displayReference;
  const activeAiLang = aiTargetLanguage || '';
  const activeAiLangMeta = INDIAN_LANGUAGE_OPTIONS.find((l) => l.code === activeAiLang) || null;
  const cachedAiTranslation = activeAiLang ? aiTranslations[`${passageCacheKey}:${activeAiLang}`] : null;
  const isQuotaExhausted = !isProUser && !cachedAiTranslation && (aiLimitReached || remainingDailyAi <= 0);
  const isAiTranslating =
    aiTranslateLoading || (Boolean(activeAiLang) && batchTranslatingLang === activeAiLang && !cachedAiTranslation);

  const requestAiTranslation = useCallback(
    async (langCode, forceAi = true) => {
      if (!langCode) return null;
      const key = `${passageCacheKey}:${langCode}`;
      if (!forceAi && aiTranslations[key]) return aiTranslations[key];

      setAiTranslateLoading(true);
      setAiTranslateError('');
      try {
        const res = await enqueuePassageTranslation(key, () => {
          const existingEn = (passage.translations || []).find((t) => t.language === 'en')?.translatedText;
          const existingHi = (passage.translations || []).find((t) => t.language === 'hi')?.translatedText;
          return api.post(
            '/ai/translate-passage',
            {
              passageId: passage._id,
              chapterId: passage.chapterId || '',
              reference: passage.displayReference,
              displayReference: passage.displayReference,
              targetLanguage: langCode,
              sanskritText: passage.sanskritText,
              sourceText: langCode !== 'en' ? existingEn || existingHi : existingHi,
              sourceLanguage: langCode !== 'en' ? (existingEn ? 'en' : 'hi') : 'hi',
              forceAi,
            },
            { timeoutMs: 60000 }
          );
        });

        if (res.success && res.data?.translatedText) {
          if (res.data.quota) {
            updateAiQuota?.(res.data.quota);
          }
          setAiLimitReached(false);
          cacheAiTranslation(passageCacheKey, langCode, res.data);
          return res.data;
        }
        if (res.status === 403 || res.error?.code === 'AI_DAILY_LIMIT_REACHED') {
          if (res.error?.details?.quota) {
            updateAiQuota?.(res.error.details.quota);
          } else if (!isProUser) {
            updateAiQuota?.({ isPro: false, limit: 3, used: 3, remaining: 0 });
          }
          setAiLimitReached(true);
        }
        setAiTranslateError(extractApiError(res, 'AI translation service is currently unavailable.'));
        return null;
      } finally {
        setAiTranslateLoading(false);
      }
    },
    [aiTranslations, cacheAiTranslation, isProUser, passage._id, passage.displayReference, passage.sanskritText, passage.translations, passageCacheKey, updateAiQuota]
  );

  // Detect when shloka enters/nears viewport so preferred language auto-translates smoothly for Pro readers
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.IntersectionObserver === 'undefined') {
      return undefined;
    }
    const el = cardRef.current;
    if (!el) return undefined;
    const observer = new window.IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsNearViewport(true);
        }
      },
      { rootMargin: '250px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!isProUser || chapterManagedBatch || !isNearViewport || !activeAiLang || cachedAiTranslation || batchTranslatingLang === activeAiLang) return;
    const attemptKey = `${passageCacheKey}:${activeAiLang}`;
    if (lastAutoAttemptKeyRef.current === attemptKey) return;
    lastAutoAttemptKeyRef.current = attemptKey;
    requestAiTranslation(activeAiLang, true);
  }, [chapterManagedBatch, isNearViewport, activeAiLang, cachedAiTranslation, batchTranslatingLang, passageCacheKey, requestAiTranslation]);

  const buildSanskritSegments = useCallback(() => {
    const text = passage.sanskritText || passage.transliteration;
    if (!text && !passage.audio?.audioUrl) return [];
    if (passage.audio?.audioUrl) {
      return [
        {
          text,
          lang: 'sa',
          label: 'Shloka Recitation (Sanskrit)',
          audioUrl: passage.audio.audioUrl,
          reciter: passage.audio.reciter || null,
        },
      ];
    }
    const chunks = splitSanskritChantChunks(text);
    return chunks.map((chunk, idx) => ({
      text: chunk,
      lang: 'sa',
      label: chunks.length > 1 ? `Shloka Recitation (Part ${idx + 1}/${chunks.length})` : 'Shloka Recitation (Sanskrit)',
    }));
  }, [passage.sanskritText, passage.transliteration, passage.audio?.audioUrl, passage.audio?.reciter]);

  const warmSanskritSpeech = useCallback(() => {
    if (!user || !isProUser) return;
    const text = passage.sanskritText || passage.transliteration;
    if (text && !passage.audio?.audioUrl) {
      const firstChunk = splitSanskritChantChunks(text)[0];
      if (firstChunk) {
        warmTtsSegment({ text: firstChunk, lang: 'sa' });
      }
    }
  }, [user, isProUser, passage.sanskritText, passage.transliteration, passage.audio?.audioUrl]);

  const startSanskritChant = () => {
    if (!isProUser) {
      setChantUpgradeNotice(true);
      return;
    }
    setChantUpgradeNotice(false);
    const segments = buildSanskritSegments();
    if (segments.length === 0) return;
    onEngageVerse?.(passage);
    setCurrentAudio({
      passageId: passage._id,
      reference: passage.displayReference,
      reciter: passage.audio?.reciter || null,
      segments,
    });
  };

  const handlePlayBoth = () => {
    if (isAudioPlaying) {
      setCurrentAudio(null);
      return;
    }
    startSanskritChant();
  };

  const scriptMeta = getScriptMeta(scriptMode);
  const convertedScriptText = convertSanskritToScript(
    passage.sanskritText,
    scriptMode,
    passage.teluguScript,
    passage.transliteration
  );

  const isAudioPlaying = currentAudio?.passageId === passage._id;
  const wordList = passage.wordByWordMeaning || [];
  const commentaryList = passage.commentaries || [];

  const effectiveIsRead =
    controlledIsRead !== undefined
      ? Boolean(controlledIsRead)
      : isPassageRead
      ? isPassageRead(passage._id)
      : localFallbackRead;

  const handleToggleReadClick = () => {
    const nextRead = !effectiveIsRead;
    if (onToggleRead) {
      onToggleRead(passage, nextRead);
    } else if (setPassagesReadState) {
      setPassagesReadState([passage._id], { completed: nextRead });
    } else {
      setLocalFallbackRead(nextRead);
    }
  };

  return (
    <article
      ref={cardRef}
      id={`verse-${passage.passageNumber}`}
      data-passage-id={passage._id}
      data-passage-number={passage.passageNumber}
      className={`bg-white dark:bg-[#1A1816] border rounded-2xl p-4 sm:p-6 md:p-8 shadow-card mb-6 sm:mb-8 transition-all ${
        isResumedVerse
          ? 'ring-2 ring-amber-400/80 border-amber-400 bg-amber-50/30 dark:bg-amber-950/20'
          : effectiveIsRead
          ? 'border-emerald-300/80 dark:border-emerald-800/70'
          : 'border-stone-200 dark:border-stone-800 hover:border-amber-300 dark:hover:border-amber-900/50'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3.5 sm:pb-4 mb-5 sm:mb-6 border-b border-stone-100 dark:border-stone-800">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-bold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60 px-3 py-1 rounded-md border border-amber-200 dark:border-amber-800">
            {passage.displayReference || `Verse ${passage.passageNumber}`}
          </span>
          <span className="text-xs text-stone-500 font-medium">
            {passage.passageType || 'Shloka'}
          </span>
          {passage.meter && (
            <span className="hidden sm:inline-block text-[11px] text-stone-400 italic">
              Meter: {passage.meter}
            </span>
          )}
          <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-900/50">
            <ShieldCheck className="w-3 h-3" /> {passage.verificationStatus || 'VERIFIED'}
          </span>
        </div>

        <div className="flex items-center space-x-1.5 sm:space-x-2 text-stone-400 dark:text-stone-500 flex-wrap">
          <button
            type="button"
            onClick={handleToggleReadClick}
            aria-pressed={effectiveIsRead}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-colors ${
              effectiveIsRead
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-emerald-50 hover:text-emerald-700 dark:hover:bg-emerald-950/50 dark:hover:text-emerald-300'
            }`}
            title={effectiveIsRead ? 'Marked as Read (click to unmark)' : 'Mark verse as Read'}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{effectiveIsRead ? 'Read' : 'Mark Read'}</span>
          </button>

          <button
            onClick={handlePlayBoth}
            onMouseEnter={warmSanskritSpeech}
            onFocus={warmSanskritSpeech}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-colors ${
              !isProUser
                ? 'bg-stone-100 dark:bg-stone-800 text-stone-500 dark:text-stone-400 hover:bg-amber-50 hover:text-amber-700'
                : isAudioPlaying
                ? 'bg-amber-600 text-white'
                : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-600 hover:text-white'
            }`}
            title={isProUser ? 'Chant Sanskrit Shloka via Vāgdhenu' : 'Pro Feature: Upgrade to unlock Vāgdhenu shloka chanting'}
          >
            {isProUser ? <Volume2 className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{isProUser ? (isAudioPlaying ? 'Playing' : 'Listen') : 'Listen (Pro)'}</span>
          </button>

          <button
            onClick={handleBookmark}
            className={`p-2 rounded-lg transition-colors ${
              isBookmarked
                ? 'text-amber-600 bg-amber-50 dark:bg-amber-950'
                : 'hover:bg-stone-100 dark:hover:bg-stone-800 hover:text-amber-600'
            }`}
            title="Save Bookmark"
          >
            <Bookmark className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className={viewMode === 'side-by-side' ? 'grid grid-cols-1 md:grid-cols-2 gap-5 lg:gap-8' : 'space-y-5 sm:space-y-6'}>
        <div
          onMouseEnter={warmSanskritSpeech}
          onTouchStart={warmSanskritSpeech}
          className="bg-[#FAF6F0] dark:bg-[#141211] p-4 sm:p-6 rounded-xl border border-stone-200/70 dark:border-stone-800/70"
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="text-[10px] font-mono uppercase tracking-wider text-amber-800 dark:text-amber-400">
              {scriptMeta.label} • {scriptMeta.nativeName}
            </span>
            <button
              onClick={startSanskritChant}
              onMouseEnter={warmSanskritSpeech}
              onFocus={warmSanskritSpeech}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-semibold transition-colors ${
                isProUser
                  ? 'bg-white/80 dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:text-amber-600'
                  : 'bg-stone-100 dark:bg-stone-800 border-stone-200 dark:border-stone-700 text-stone-500 dark:text-stone-400 hover:border-amber-400 hover:text-amber-700'
              }`}
              title={isProUser ? 'Chant Sanskrit Shloka via Vāgdhenu' : 'Pro Feature: Upgrade to unlock Vāgdhenu shloka chanting'}
            >
              {isProUser ? <Volume2 className="w-3 h-3 text-amber-600" /> : <Lock className="w-3 h-3 text-amber-600" />}
              <span>{isProUser ? 'Speak Shloka' : 'Speak Shloka (Pro)'}</span>
            </button>
          </div>

          {chantUpgradeNotice && !isProUser && (
            <div className="mb-3 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-900 dark:text-amber-200">
              <span>Sanskrit shloka chanting is available exclusively for Pro members (₹299/mo or ₹2,499/yr).</span>
              <Link
                href="/pricing"
                className="px-2.5 py-1 rounded bg-amber-600 text-white font-semibold hover:bg-amber-700 transition-colors shrink-0"
              >
                Upgrade to Pro
              </Link>
            </div>
          )}

          <div
            className={`${
              scriptMode === 'devanagari'
                ? 'font-sanskrit text-stone-900 dark:text-stone-50 font-medium tracking-wide'
                : scriptMode === 'telugu'
                ? 'font-telugu text-stone-900 dark:text-stone-50 font-medium tracking-wide'
                : scriptMode === 'iast'
                ? 'font-serif italic text-stone-800 dark:text-stone-200'
                : 'font-sans text-stone-900 dark:text-stone-50 font-medium tracking-wide'
            } whitespace-pre-line`}
            style={{
              fontSize: scriptMode === 'iast' ? `${fontSize}px` : `${fontSize + 2}px`,
              lineHeight: scriptMode === 'iast' ? lineHeight : lineHeight + 0.25,
            }}
          >
            {convertedScriptText}
          </div>
        </div>

        <div className="space-y-4">
          {/* Unified All-Indian Language AI Translation & Explanation Card */}
          {(activeAiLang || cachedAiTranslation) ? (
            <div
              className="p-4 rounded-xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-300/70 dark:border-amber-800/60 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Languages className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                  <span className="text-[11px] font-bold uppercase tracking-wider text-amber-900 dark:text-amber-300">
                    {activeAiLangMeta
                      ? `${activeAiLangMeta.name} (${activeAiLangMeta.nativeName}) — ${
                          cachedAiTranslation?.isAiGenerated === false ? 'Corpus Translation' : 'AI Translation'
                        }`
                      : 'AI Indian Language Translation'}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  {activeAiLang && !cachedAiTranslation && (
                    isQuotaExhausted ? (
                      <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-300 text-[10px] font-semibold">
                        3/3 used
                      </span>
                    ) : (
                      <button
                        onClick={() => requestAiTranslation(activeAiLang, true)}
                        disabled={isAiTranslating}
                        className="px-2.5 py-1 rounded bg-amber-600 text-white text-[11px] font-semibold hover:bg-amber-700 disabled:opacity-60 flex items-center gap-1"
                      >
                        {isAiTranslating && <Loader2 className="w-3 h-3 animate-spin" />}
                        <span>
                          {isAiTranslating
                            ? 'Translating...'
                            : aiTranslateError
                            ? 'Retry'
                            : isProUser
                            ? 'Translate Now'
                            : `Translate Now (${remainingDailyAi}/3 left)`}
                        </span>
                      </button>
                    )
                  )}
                </div>
              </div>

              {isAiTranslating && !cachedAiTranslation && (
                <OmLoader
                  size="inline"
                  message={`Generating clear meaning & simple explanation in ${activeAiLangMeta?.name || 'selected language'}...`}
                />
              )}

              {isQuotaExhausted ? (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <p className="text-xs font-medium text-amber-900 dark:text-amber-200">
                    {aiTranslateError || 'Daily limit reached (3/3 used).'}
                  </p>
                  <Link
                    href="/pricing"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-[11px] font-semibold hover:bg-amber-700 transition-colors shrink-0"
                  >
                    <span>Upgrade to Pro</span>
                  </Link>
                </div>
              ) : (
                aiTranslateError && <p className="text-xs text-red-700 dark:text-red-300">{aiTranslateError}</p>
              )}

              {cachedAiTranslation?.translatedText && (() => {
                const transFontClass =
                  cachedAiTranslation.language === 'te'
                    ? 'font-telugu-ui'
                    : ['hi', 'mr', 'ne', 'mai', 'bho', 'kok', 'doi', 'sa'].includes(cachedAiTranslation.language)
                    ? 'font-hindi'
                    : '';
                return (
                <div className="space-y-2.5">
                  <div>
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-400 mb-0.5">
                      Clear Meaning
                    </span>
                    <p
                      className={`text-stone-900 dark:text-stone-100 leading-relaxed font-medium ${transFontClass}`}
                      style={{ fontSize: `${fontSize - 1}px`, lineHeight }}
                    >
                      {cachedAiTranslation.translatedText}
                    </p>
                  </div>
                  {cachedAiTranslation.explanation && (
                    <div className="p-3 rounded-lg bg-white/80 dark:bg-stone-900/60 border border-amber-200/70 dark:border-amber-900/50">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-0.5">
                        Simple Explanation
                      </span>
                      <p
                        className={`text-stone-700 dark:text-stone-300 leading-relaxed ${transFontClass}`}
                        style={{ fontSize: `${fontSize - 2}px`, lineHeight }}
                      >
                        {cachedAiTranslation.explanation}
                      </p>
                    </div>
                  )}
                </div>
                );
              })()}
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-stone-50/80 dark:bg-stone-800/30 border border-stone-200/70 dark:border-stone-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-stone-600 dark:text-stone-400">
                <Languages className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  {isQuotaExhausted
                    ? 'Daily limit reached (3/3 used).'
                    : 'Set your reading language in Dashboard Profile or click Translate Now for AI Clear Meaning & Simple Explanation.'}
                </span>
              </div>
              {isQuotaExhausted ? (
                <Link
                  href="/pricing"
                  className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition-colors"
                >
                  Upgrade to Pro
                </Link>
              ) : (
                <button
                  onClick={() => {
                    const langToUse = aiTargetLanguage || 'hi';
                    if (!aiTargetLanguage) setAiTargetLanguage(langToUse);
                    requestAiTranslation(langToUse, true);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition-colors"
                >
                  Translate Now
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Scholarly Extensions: Padavibhaga & Traditional Commentaries */}
      {(wordList.length > 0 || commentaryList.length > 0) && (
        <div className="mt-5 pt-4 border-t border-stone-100 dark:border-stone-800 flex flex-wrap gap-3">
          {wordList.length > 0 && (
            <button
              onClick={() => setShowPadavibhaga(!showPadavibhaga)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-100 dark:bg-stone-800 text-xs font-semibold text-stone-700 dark:text-stone-300 hover:text-amber-600 transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5 text-amber-600" />
              <span>Word-by-Word Meaning (Padavibhaga)</span>
              {showPadavibhaga ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
          {commentaryList.length > 0 && (
            <button
              onClick={() => setShowCommentaries(!showCommentaries)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-100 dark:bg-stone-800 text-xs font-semibold text-stone-700 dark:text-stone-300 hover:text-amber-600 transition-colors"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>Traditional Commentaries ({commentaryList.length})</span>
              {showCommentaries ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      )}

      {showPadavibhaga && wordList.length > 0 && (
        <div className="mt-4 p-4 rounded-xl bg-[#FAF6F0]/80 dark:bg-stone-900/50 border border-stone-200 dark:border-stone-800 overflow-x-auto">
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 mb-3">
            Authenticated Word-by-Word Sanskrit Analysis (Padavibhāga)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {wordList.map((w, idx) => (
              <div key={idx} className="p-2.5 rounded-lg bg-white dark:bg-[#1A1816] border border-stone-200/70 dark:border-stone-800 text-xs space-y-0.5">
                <div className="font-sanskrit font-bold text-stone-900 dark:text-stone-100">
                  {w.word} <span className="font-serif italic font-normal text-stone-500">({w.transliteration})</span>
                </div>
                <div className="text-stone-700 dark:text-stone-300">{w.englishMeaning}</div>
                {w.teluguMeaning && <div className="text-[11px] font-telugu text-amber-800 dark:text-amber-400">{w.teluguMeaning}</div>}
                {w.hindiMeaning && <div className="text-[11px] font-hindi text-stone-500">{w.hindiMeaning}</div>}
              </div>
            ))}
          </div>
        </div>
      )}

      {showCommentaries && commentaryList.length > 0 && (
        <div className="mt-4 space-y-3">
          {commentaryList.map((c, idx) => (
            <div key={idx} className="p-4 rounded-xl bg-amber-50/40 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-900/40 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-amber-900 dark:text-amber-300">
                  {c.author} — <span className="italic font-normal">{c.workTitle}</span>
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white dark:bg-stone-900 text-stone-500 border border-stone-200 dark:border-stone-700">
                    {c.tradition}
                  </span>
                </div>
              </div>
              <p className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed">
                {c.commentaryText}
              </p>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}
