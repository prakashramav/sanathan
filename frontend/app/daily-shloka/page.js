'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { Sparkles, ShieldCheck, BookOpen, AlertCircle } from 'lucide-react';
import { api, extractApiError } from '@/services/api';

export default function DailyShlokaPage() {
  const [shloka, setShloka] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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
        <div className="text-center space-y-4 py-4 px-4 bg-[#FAF6F0] dark:bg-[#141211] rounded-2xl border border-stone-200/80 dark:border-stone-800">
          <p className="font-sanskrit text-2xl sm:text-3xl text-stone-900 dark:text-stone-50 leading-relaxed font-semibold whitespace-pre-line">
            {shloka.sanskritText}
          </p>
          <p className="font-serif italic text-base sm:text-lg text-stone-600 dark:text-stone-400 whitespace-pre-line">
            {shloka.transliteration}
          </p>
          {shloka.teluguScript && (
            <p className="font-telugu text-lg sm:text-xl text-amber-800 dark:text-amber-400 pt-1 whitespace-pre-line">
              {shloka.teluguScript}
            </p>
          )}
        </div>

        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-stone-400 uppercase tracking-wider">
              Verified Translations
            </h2>
            {shloka.editionId && (
              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400">
                <ShieldCheck className="w-3.5 h-3.5" />
                {shloka.editionId.name}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {(shloka.translations || []).map((t, i) => (
              <div
                key={i}
                className="p-5 rounded-2xl bg-stone-50 dark:bg-stone-800/40 border border-stone-200/60 dark:border-stone-800 space-y-2"
              >
                <div className="text-xs font-bold text-amber-700 dark:text-amber-400">
                  {t.language === 'en' && 'English Translation'}
                  {t.language === 'te' && 'తెలుగు అనువాదము'}
                  {t.language === 'hi' && 'हिन्दी भावार्थ'}
                  {t.language === 'sa' && 'संस्कृत व्याख्या'}
                </div>
                <p className={`text-sm text-stone-800 dark:text-stone-200 leading-relaxed ${
                  t.language === 'te' ? 'font-telugu' : t.language === 'hi' ? 'font-hindi' : 'font-sans'
                }`}>
                  {t.translatedText}
                </p>
                <p className="text-[11px] text-stone-400 italic pt-2 border-t border-stone-200/50 dark:border-stone-700/50">
                  {t.translator} • {t.attributionSource}
                </p>
              </div>
            ))}
          </div>
        </div>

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
