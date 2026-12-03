'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Search, ChevronRight, Sparkles, ShieldCheck, AlertCircle } from 'lucide-react';
import { api, extractApiError } from '@/services/api';
import OmLoader from '@/components/common/OmLoader';

function SearchContent() {
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get('q') || '';
  const [query, setQuery] = useState(initialQuery);
  const [searchMode, setSearchMode] = useState('lexical'); // 'lexical' | 'semantic'
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [results, setResults] = useState({
    scriptures: [],
    passages: [],
  });

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults({ scriptures: [], passages: [] });
      setError('');
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError('');

      if (searchMode === 'semantic' && trimmed.length >= 2) {
        const aiRes = await api.get(
          `/ai/semantic-search?q=${encodeURIComponent(trimmed)}&limit=8`,
          { signal: controller.signal }
        );
        if (aiRes.success && Array.isArray(aiRes.data?.results)) {
          setResults({
            scriptures: [],
            passages: aiRes.data.results.map((r) => ({ ...r.passage, _score: r.score })),
          });
        } else if (aiRes.error?.code !== 'REQUEST_ABORTED') {
          setError(extractApiError(aiRes, 'Semantic search could not be completed.'));
          setResults({ scriptures: [], passages: [] });
        }
        setLoading(false);
        return;
      }

      const apiRes = await api.get(
        `/search?q=${encodeURIComponent(trimmed)}`,
        { signal: controller.signal }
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
          passages: Array.from(mergedPassagesMap.values()),
        });
      } else if (apiRes.error?.code !== 'REQUEST_ABORTED') {
        setError(extractApiError(apiRes, 'Search failed.'));
        setResults({ scriptures: [], passages: [] });
      }
      setLoading(false);
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, searchMode]);

  return (
    <div className="space-y-10">
      <div className="space-y-4">
        <h1 className="font-serif text-3xl sm:text-4xl font-bold text-stone-900 dark:text-stone-100">
          Multilingual Scripture Search
        </h1>
        <p className="text-xs text-stone-500">
          Search across Sanskrit Devanagari, Romanized IAST, Telugu, Hindi, and English — or switch to Semantic Concept Search.
        </p>

        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center max-w-3xl">
          <div className="relative flex-1">
            <input
              type="text"
              placeholder={
                searchMode === 'semantic'
                  ? 'Ask a concept (e.g., selfless duty, immortality of Atman, Vidya vs Avidya)...'
                  : 'Type verse reference, Sanskrit, IAST, Telugu, Hindi, or English keyword...'
              }
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full pl-11 pr-4 py-3.5 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-300 dark:border-stone-700 text-stone-900 dark:text-stone-100 placeholder-stone-400 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            <Search className="w-5 h-5 text-stone-400 absolute left-3.5 top-3.5" />
          </div>

          <div className="grid grid-cols-2 sm:flex items-center bg-stone-100 dark:bg-stone-800 p-1 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-semibold shrink-0 w-full sm:w-auto">
            <button
              onClick={() => setSearchMode('lexical')}
              className={`px-3.5 py-2.5 sm:py-2 rounded-lg transition-colors text-center ${
                searchMode === 'lexical'
                  ? 'bg-white dark:bg-[#1A1816] text-stone-900 dark:text-stone-100 shadow-xs'
                  : 'text-stone-500'
              }`}
            >
              Exact & Keyword
            </button>
            <button
              onClick={() => setSearchMode('semantic')}
              className={`px-3.5 py-2.5 sm:py-2 rounded-lg transition-colors flex items-center justify-center gap-1.5 ${
                searchMode === 'semantic'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-stone-500 hover:text-amber-600'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI Semantic</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-800 dark:text-red-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="space-y-10">
        {results.scriptures.length > 0 && (
          <div className="space-y-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-400">
              Matching Scriptures ({results.scriptures.length})
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {results.scriptures.map((s) => (
                <Link
                  key={s._id}
                  href={`/scriptures/${s.slug}`}
                  className="p-5 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 hover:border-amber-400 flex items-center justify-between transition-all group"
                >
                  <div>
                    <h3 className="font-serif font-bold text-stone-900 dark:text-stone-100 group-hover:text-amber-600 transition-colors">
                      {s.title}
                    </h3>
                    <p className="font-sanskrit text-amber-700 dark:text-amber-400 text-xs">
                      {s.sanskritTitle}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-stone-400 group-hover:text-amber-600 group-hover:translate-x-1 transition-all" />
                </Link>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-stone-400">
              {loading ? 'Searching authentic texts...' : `Matching Verses (${results.passages.length})`}
            </h2>
            {searchMode === 'semantic' && (
              <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" /> LlamaIndex + Qdrant Vector Retrieval
              </span>
            )}
          </div>

          {!query.trim() ? (
            <div className="p-8 text-center bg-stone-50 dark:bg-stone-800/40 rounded-2xl border border-stone-200 dark:border-stone-800 text-xs text-stone-500">
              Enter a verse reference (e.g., <strong>BG 2.47</strong>, <strong>Isha Up. 1</strong>), Sanskrit word, or philosophical concept above to search.
            </div>
          ) : loading && results.passages.length === 0 ? (
            <OmLoader size="md" message="Searching authentic texts..." />
          ) : results.passages.length > 0 ? (
            <div className="space-y-4">
              {results.passages.map((p, idx) => {
                const scripSlug = p.scriptureSlug || p.scriptureId?.slug || 'bhagavad-gita';
                const chapNum = p.chapterNumber || p.chapterId?.chapterNumber || 1;
                const pNum = p.passageNumber || 1;
                return (
                  <div
                    key={p._id || p.displayReference || idx}
                    className="p-6 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 space-y-3"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950 px-2.5 py-0.5 rounded">
                          {p.displayReference}
                        </span>
                        {p._score && (
                          <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400">
                            Relevance: {Math.min(100, Math.round(p._score * 100))}%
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

                    <p className="font-sanskrit text-lg font-medium text-stone-900 dark:text-stone-100 whitespace-pre-line">
                      {p.sanskritText}
                    </p>

                    <p className="font-serif italic text-xs text-stone-500 whitespace-pre-line">
                      {p.transliteration}
                    </p>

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
          ) : (
            <div className="p-8 text-center bg-stone-50 dark:bg-stone-800/40 rounded-2xl border border-stone-200 dark:border-stone-800 text-xs text-stone-500">
              No matching verified verses found for &ldquo;{query}&rdquo;. Try another Sanskrit, Telugu, Hindi, or English philosophical term.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function SearchPage() {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <Suspense fallback={<OmLoader size="md" message="Loading multilingual search interface..." />}>
        <SearchContent />
      </Suspense>
    </div>
  );
}
