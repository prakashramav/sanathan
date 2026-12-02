'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { Sparkles, ShieldCheck, BookOpen, AlertCircle, Volume2, Languages, Loader2 } from 'lucide-react';
import { api, extractApiError } from '@/services/api';
import { useReader } from '@/context/ReaderContext';
import {
  SCRIPT_OPTIONS,
  INDIAN_LANGUAGE_OPTIONS,
  convertSanskritToScript,
} from '@/utils/indicScriptConverter';

export default function DailyShlokaPage() {
  const {
    scriptMode,
    setScriptMode,
    aiTargetLanguage,
    setAiTargetLanguage,
    setCurrentAudio,
  } = useReader();
  const [shloka, setShloka] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [aiTrans, setAiTrans] = useState(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const lastDailyAutoKeyRef = useRef('');
  const aiLang = aiTargetLanguage || 'te';

  const loadDaily = useCallback(async () => {
    setLoading(true);
    setError('');
    const res = await api.get('/passages/daily/shloka');
    if (res.success && res.data?.shloka) {
      setShloka(res.data.shloka);
    } else if (!res.success) {
      setError(extractApiError(res, 'Failed to retrieve daily shloka from the backend.'));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadDaily();
  }, [loadDaily]);

  const handleTranslateDaily = useCallback(
    async (targetCode) => {
      if (!shloka) return null;
      const langToUse = targetCode || aiLang;
      setAiLoading(true);
      setAiError('');
      const enMeaning = (shloka.translations || []).find((t) => t.language === 'en')?.translatedText;
      const res = await api.post(
        '/ai/translate-passage',
        {
          passageId: shloka._id,
          reference: shloka.displayReference,
          displayReference: shloka.displayReference,
          targetLanguage: langToUse,
          sanskritText: shloka.sanskritText,
          sourceText: langToUse !== 'en' ? enMeaning : undefined,
          sourceLanguage: langToUse !== 'en' && enMeaning ? 'en' : undefined,
          forceAi: true,
        },
        { timeoutMs: 60000 }
      );
      setAiLoading(false);
      if (res.success && res.data?.translatedText) {
        setAiTrans(res.data);
        return res.data;
      }
      setAiError(extractApiError(res, 'Could not generate AI translation right now.'));
      return null;
    },
    [aiLang, shloka]
  );

  useEffect(() => {
    if (!shloka || !aiLang) return;
    const autoKey = `${shloka._id}:${aiLang}`;
    if (lastDailyAutoKeyRef.current === autoKey) return;
    lastDailyAutoKeyRef.current = autoKey;
    setAiTrans(null);
    handleTranslateDaily(aiLang);
  }, [shloka, aiLang, handleTranslateDaily]);

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center text-xs text-stone-500 animate-pulse">
        Loading daily authentic shloka...
      </div>
    );
  }

  if (error || !shloka) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16">
        <div className="p-6 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-800 dark:text-red-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error || 'No published daily shloka available yet.'}</span>
          </div>
          <button onClick={loadDaily} className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-700">
            Retry
          </button>
        </div>
      </div>
    );
  }

  const scriptureSlug = shloka.scriptureId?.slug || 'bhagavad-gita';
  const chapterNum = shloka.chapterId?.chapterNumber || 2;
  const convertedSanskrit = convertSanskritToScript(
    shloka.sanskritText,
    scriptMode,
    shloka.teluguScript,
    shloka.transliteration
  );

  const handleListenBoth = async () => {
    let meaning = aiTrans;
    if (!meaning) {
      meaning = await handleTranslateDaily(aiLang);
    }
    const fallbackMeaning = (shloka.translations || [])[0];
    const segments = [
      {
        text: shloka.sanskritText || shloka.transliteration,
        lang: 'sa',
        label: 'Shloka Recitation (Sanskrit)',
        audioUrl: shloka.audio?.audioUrl || null,
      },
    ];
    if (meaning?.translatedText) {
      segments.push({
        text: meaning.translatedText,
        lang: meaning.language,
        label: `Meaning (${meaning.languageName})`,
      });
      if (meaning.explanation) {
        segments.push({
          text: meaning.explanation,
          lang: meaning.language,
          label: `Simple Explanation (${meaning.languageName})`,
        });
      }
    } else if (fallbackMeaning?.translatedText) {
      segments.push({
        text: fallbackMeaning.translatedText,
        lang: fallbackMeaning.language,
        label: `Translation (${fallbackMeaning.language.toUpperCase()})`,
      });
    }
    setCurrentAudio({
      passageId: shloka._id,
      reference: shloka.displayReference,
      segments,
    });
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-10">
      <div className="text-center space-y-3">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-100 dark:bg-amber-950/70 border border-amber-300 dark:border-amber-700/60 text-amber-900 dark:text-amber-200 text-xs font-bold tracking-wider uppercase">
          <Sparkles className="w-4 h-4 text-amber-600" />
          <span>Authentic Daily Contemplation</span>
        </div>
        <h1 className="font-serif text-3xl sm:text-5xl font-bold text-stone-900 dark:text-stone-100">
          Daily Sacred Shloka
        </h1>
        <p className="text-xs text-stone-500 font-mono">
          {shloka.displayReference} — {shloka.scriptureId?.title}, Chapter {chapterNum} ({shloka.chapterId?.title})
        </p>
      </div>

      <div className="bg-white dark:bg-[#1A1816] rounded-3xl border border-stone-200 dark:border-stone-800 p-8 sm:p-12 shadow-card space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="daily-script-select" className="text-xs font-semibold text-stone-500">
              Script:
            </label>
            <select
              id="daily-script-select"
              value={scriptMode}
              onChange={(e) => setScriptMode(e.target.value)}
              className="text-xs bg-stone-50 dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-lg px-2.5 py-1.5 text-stone-800 dark:text-stone-200"
            >
              {SCRIPT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label} ({opt.nativeName})
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={handleListenBoth}
            disabled={aiLoading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition-colors"
          >
            {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Volume2 className="w-4 h-4" />}
            <span>Speak Shloka + Meaning</span>
          </button>
        </div>

        <div className="text-center space-y-4 py-4 px-4 bg-[#FAF6F0] dark:bg-[#141211] rounded-2xl border border-stone-200/80 dark:border-stone-800">
          <p className="font-sanskrit text-2xl sm:text-3xl text-stone-900 dark:text-stone-50 leading-relaxed font-semibold whitespace-pre-line">
            {convertedSanskrit}
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-900/40 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-300">
              <Languages className="w-4 h-4" />
              <span>AI Translation in Any Indian Language</span>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={aiLang}
                onChange={(e) => {
                  const next = e.target.value;
                  setAiTargetLanguage(next);
                  setAiTrans(null);
                  lastDailyAutoKeyRef.current = `${shloka._id}:${next}`;
                  handleTranslateDaily(next);
                }}
                aria-label="Choose Indian language for daily shloka translation"
                className="text-xs bg-white dark:bg-stone-900 border border-amber-300 dark:border-amber-800 rounded-lg px-2.5 py-1 text-stone-800 dark:text-stone-200"
              >
                {INDIAN_LANGUAGE_OPTIONS.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name} ({l.nativeName})
                  </option>
                ))}
              </select>
              <button
                onClick={() => handleTranslateDaily(aiLang)}
                disabled={aiLoading}
                className="px-3 py-1 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 disabled:opacity-60"
              >
                {aiLoading ? 'Translating...' : 'Translate'}
              </button>
            </div>
          </div>
          {aiError && <p className="text-xs text-red-700 dark:text-red-300">{aiError}</p>}
          {aiTrans?.translatedText && (
            <div className="space-y-2">
              <p className="text-sm font-medium text-stone-900 dark:text-stone-100 leading-relaxed">
                {aiTrans.translatedText}
              </p>
              {aiTrans.explanation && (
                <p className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed p-3 rounded-xl bg-white/80 dark:bg-stone-900/60 border border-amber-200/60 dark:border-amber-900/40">
                  {aiTrans.explanation}
                </p>
              )}
              <button
                onClick={() => {
                  const segs = [
                    {
                      text: aiTrans.translatedText,
                      lang: aiTrans.language,
                      label: `Meaning (${aiTrans.languageName})`,
                    },
                  ];
                  if (aiTrans.explanation) {
                    segs.push({
                      text: aiTrans.explanation,
                      lang: aiTrans.language,
                      label: `Simple Explanation (${aiTrans.languageName})`,
                    });
                  }
                  setCurrentAudio({
                    passageId: shloka._id,
                    reference: shloka.displayReference,
                    segments: segs,
                  });
                }}
                className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline"
              >
                <Volume2 className="w-3.5 h-3.5" /> Speak {aiTrans.languageName} Meaning &amp; Explanation
              </button>
            </div>
          )}
        </div>

        {shloka.editionId && (
          <div className="flex justify-end">
            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400">
              <ShieldCheck className="w-3.5 h-3.5" />
              Canonical Text ({shloka.editionId.spdxLicenseId || 'Public Domain'})
            </span>
          </div>
        )}

        {shloka.commentaries && shloka.commentaries.length > 0 && (
          <div className="p-6 rounded-2xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/50 dark:border-amber-900/40 space-y-2">
            <h3 className="font-semibold text-sm text-amber-900 dark:text-amber-300">
              Traditional Commentary: {shloka.commentaries[0].author} ({shloka.commentaries[0].workTitle})
            </h3>
            <p className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed">
              {shloka.commentaries[0].commentaryText}
            </p>
          </div>
        )}

        <div className="pt-4 text-center">
          <Link
            href={`/scriptures/${scriptureSlug}/chapter/${chapterNum}#verse-${shloka.passageNumber || 1}`}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-stone-900 dark:bg-white text-white dark:text-stone-900 text-xs font-semibold hover:bg-stone-800 transition-colors"
          >
            <BookOpen className="w-4 h-4 text-amber-500" />
            <span>Read Chapter {chapterNum} in Reader</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
