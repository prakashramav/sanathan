'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Search, ChevronRight, AlertCircle, BookOpen, RefreshCw } from 'lucide-react';
import { api, extractApiError } from '@/services/api';
import { useOptionalReader } from '@/context/ReaderContext';
import { convertSanskritToScript } from '@/utils/indicScriptConverter';
import OmLoader from '@/components/common/OmLoader';

const SEARCH_EXAMPLE_TERMS = ['Ramayana', 'Bhagavad Gita', 'BG 2.47', 'Karma', 'Dharma'];
const SEARCH_LANGUAGE_FILTERS = [
  { code: '', label: 'All Languages' },
  { code: 'sa', label: 'Sanskrit' },
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'Hindi' },
  { code: 'te', label: 'Telugu' },
];

function SearchContent() {
  const searchParams = useSearchParams();
  const reader = useOptionalReader();
  const scriptMode = reader?.scriptMode || 'devanagari';
  const urlQuery = searchParams.get('q') || '';
  const urlLang = searchParams.get('lang') || '';

  const [query, setQuery] = useState(urlQuery);
  const [langFilter, setLangFilter] = useState(urlLang);
  const [retryNonce, setRetryNonce] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [results, setResults] = useState({
    scriptures: [],
    chapters: [],
    passages: [],
  });

  useEffect(() => {
    setQuery(urlQuery);
  }, [urlQuery]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults((prev) =>
        prev.scriptures.length || prev.chapters.length || prev.passages.length
          ? { scriptures: [], chapters: [], passages: [] }
          : prev
      );
      setError((prev) => (prev ? '' : prev));
      setLoading((prev) => (prev ? false : prev));
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError('');

      const params = new URLSearchParams({ q: trimmed });
      if (langFilter) params.set('lang', langFilter);

      const apiRes = await api.get(
        `/search?${params.toString()}`,
        { signal: controller.signal, timeoutMs: 25000 }
      );
      if (apiRes.success && apiRes.data) {
        const translationPassages = (apiRes.data.translations || [])
          .filter((t) => t.passageId)
          .map((t) => ({
            ...t.passageId,
            translations: [t],
          }));

        const mergedPassagesMap = new Map();
        [...(apiRes.data.passages || []), ...translationPassages].forEach((p) => {
          if (p && p._id && !mergedPassagesMap.has(p._id)) {
            mergedPassagesMap.set(p._id, p);
          }
        });

        setResults({
          scriptures: apiRes.data.scriptures || [],
          chapters: apiRes.data.chapters || [],
          passages: Array.from(mergedPassagesMap.values()),
        });
      } else if (apiRes.error?.code !== 'REQUEST_ABORTED') {
        setError(extractApiError(apiRes, 'Search failed.'));
        setResults({ scriptures: [], chapters: [], passages: [] });
      }
      setLoading(false);
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, langFilter, retryNonce]);

  return (
    <div className="space-y-8 sm:space-y-10">
      <div className="space-y-4">
        <h1 className="font-serif text-3xl sm:text-4xl font-bold text-stone-900 dark:text-stone-100">
          Multilingual Scripture Search
        </h1>
        <p className="text-xs sm:text-sm text-stone-500">
          Search across sacred books, chapters, verse references, Sanskrit Devanagari, IAST, Telugu, Hindi, and English texts.
        </p>

        <div className="relative max-w-3xl">
          <input
            type="text"
            placeholder="Search a book (e.g., Ramayana), verse reference (BG 2.47), Sanskrit, IAST, or keyword..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full pl-11 pr-4 py-3.5 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-300 dark:border-stone-700 text-stone-900 dark:text-stone-100 placeholder-stone-400 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
          <Search className="w-5 h-5 text-stone-400 absolute left-3.5 top-3.5" />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {SEARCH_LANGUAGE_FILTERS.map((item) => (
            <button
              key={item.code || 'all'}
              type="button"
              onClick={() => setLangFilter(item.code)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                langFilter === item.code
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-amber-50 dark:hover:bg-amber-950/40'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-800 dark:text-red-200 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setRetryNonce((n) => n + 1)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      <div className="space-y-10">
        {results.scriptures.length > 0 && (
          <div className="space-y-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-400">
              Matching Books & Scriptures ({results.scriptures.length})
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {results.scriptures.map((s) => (
                <Link
                  key={s._id || s.slug}
                  href={`/scriptures/${s.slug}`}
                  className="p-5 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 hover:border-amber-400 flex items-start justify-between gap-3 transition-all group shadow-sm"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-amber-600 shrink-0" />
                      <h3 className="font-serif font-bold text-stone-900 dark:text-stone-100 group-hover:text-amber-600 transition-colors truncate">
                        {s.title}
                      </h3>
                    </div>
                    {s.sanskritTitle && (
                      <p className="font-sanskrit text-amber-700 dark:text-amber-400 text-xs truncate">
                        {s.sanskritTitle}
                        {s.transliteratedTitle && s.transliteratedTitle !== s.title ? ` • ${s.transliteratedTitle}` : ''}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-stone-500">
                      {s.traditionalAuthor && <span>{s.traditionalAuthor}</span>}
                      {Number(s.totalChapters) > 0 && (
                        <span className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 font-medium">
                          {s.totalChapters} {s.totalChapters === 1 ? 'Chapter' : 'Chapters'}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400 shrink-0 mt-1">
                    Open Book
                    <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                  </span>
                </Link>
              ))}
            </div>
          </div>
        )}

        {results.chapters.length > 0 && (
          <div className="space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-400">
              Matching Chapters ({results.chapters.length})
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {results.chapters.map((c) => {
                const cSlug = c.scriptureId?.slug;
                if (!cSlug) return null;
                return (
                  <Link
                    key={c._id}
                    href={`/scriptures/${cSlug}/chapter/${c.chapterNumber}`}
                    className="p-4 rounded-xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 hover:border-amber-400 transition-colors group"
                  >
                    <p className="text-[11px] font-mono text-amber-700 dark:text-amber-400 truncate">
                      {c.scriptureId.title} • Chapter {c.chapterNumber}
                    </p>
                    <p className="font-serif font-semibold text-sm text-stone-900 dark:text-stone-100 group-hover:text-amber-600 truncate mt-0.5">
                      {c.title}
                    </p>
                  </Link>
                );
              })}
            </div>
          </div>
        )}

        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-400">
              {loading ? 'Searching authentic texts...' : `Matching Verses (${results.passages.length})`}
            </h2>
          </div>

          {!query.trim() ? (
            <div className="p-6 sm:p-8 text-center bg-stone-50 dark:bg-stone-800/40 rounded-2xl border border-stone-200 dark:border-stone-800 text-xs text-stone-500 space-y-4">
              <p>
                Enter a book title (e.g., <strong>Ramayana</strong>), verse reference (<strong>BG 2.47</strong>), or philosophical keyword above.
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                {SEARCH_EXAMPLE_TERMS.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onClick={() => setQuery(term)}
                    className="px-3 py-1 rounded-full bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:border-amber-500 hover:text-amber-700 transition-colors font-medium"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          ) : loading && results.passages.length === 0 && results.scriptures.length === 0 ? (
            <OmLoader size="md" message="Searching authentic texts..." />
          ) : results.passages.length > 0 ? (
            <div className="space-y-4">
              {results.passages.map((p, idx) => {
                const scripSlug = p.scriptureSlug || p.scriptureId?.slug || 'bhagavad-gita';
                const scripTitle = p.scriptureId?.title;
                const chapNum = p.chapterNumber || p.chapterId?.chapterNumber || 1;
                const pNum = p.passageNumber || 1;
                const displayedText = convertSanskritToScript(
                  p.sanskritText,
                  scriptMode,
                  p.teluguScript,
                  p.transliteration
                );
                return (
                  <div
                    key={p._id || p.displayReference || idx}
                    className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950 px-2.5 py-0.5 rounded">
                          {p.displayReference}
                        </span>
                        {scripTitle && (
                          <span className="text-stone-500 dark:text-stone-400 font-medium">
                            {scripTitle}
                          </span>
                        )}
                      </div>
                      <Link
                        href={`/scriptures/${scripSlug}/chapter/${chapNum}#verse-${pNum}`}
                        className="text-stone-500 hover:text-amber-600 flex items-center gap-1 font-medium"
                      >
                        <span>Read in Context</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>

                    <p className="font-sanskrit text-base sm:text-lg font-medium text-stone-900 dark:text-stone-100 whitespace-pre-line">
                      {displayedText}
                    </p>

                    {scriptMode !== 'iast' && p.transliteration && (
                      <p className="font-serif italic text-xs text-stone-500 whitespace-pre-line">
                        {p.transliteration}
                      </p>
                    )}

                    {p.translations && p.translations.length > 0 && (
                      <div className="pt-2 text-xs text-stone-700 dark:text-stone-300 space-y-1">
                        {p.translations.map((t, i) => (
                          <p key={i}>
                            <strong className="text-amber-700 dark:text-amber-400">[{t.language?.toUpperCase()}]:</strong> {t.translatedText}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : results.scriptures.length === 0 && results.chapters.length === 0 ? (
            <div className="p-8 text-center bg-stone-50 dark:bg-stone-800/40 rounded-2xl border border-stone-200 dark:border-stone-800 text-xs text-stone-500">
              No matching books or verses found for &ldquo;{query}&rdquo;. Try another book title, reference (e.g., BG 2.47), or Sanskrit/English term.
            </div>
          ) : (
            <div className="p-6 text-center bg-stone-50 dark:bg-stone-800/40 rounded-2xl border border-stone-200 dark:border-stone-800 text-xs text-stone-500">
              Open one of the matching books or chapters above to explore its complete verses.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function SearchPage() {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
      <Suspense fallback={<OmLoader size="md" message="Loading multilingual search interface..." />}>
        <SearchContent />
      </Suspense>
    </div>
  );
}
