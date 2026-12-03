'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { BookOpen, Search, ChevronRight, AlertCircle } from 'lucide-react';
import { api, extractApiError } from '@/services/api';
import OmLoader from '@/components/common/OmLoader';

export default function ScriptureLibraryPage() {
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchFilter, setSearchFilter] = useState('');
  const [categories, setCategories] = useState([]);
  const [allScriptures, setAllScriptures] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadLibrary = useCallback(async () => {
    setLoading(true);
    setError('');
    const [catRes, scripRes] = await Promise.all([
      api.get('/categories'),
      api.get('/scriptures?limit=500'),
    ]);

    if (!catRes.success || !scripRes.success) {
      setError(extractApiError(!scripRes.success ? scripRes : catRes, 'Failed to load scriptures from server.'));
    }

    if (catRes.success && Array.isArray(catRes.data?.categories)) {
      setCategories(catRes.data.categories);
    }
    if (scripRes.success && Array.isArray(scripRes.data?.scriptures)) {
      setAllScriptures(scripRes.data.scriptures);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadLibrary();
  }, [loadLibrary]);

  const filteredScriptures = allScriptures.filter((s) => {
    const matchesCat = selectedCategory === 'all' || s.categoryId?.slug === selectedCategory;
    const matchesSearch =
      s.title.toLowerCase().includes(searchFilter.toLowerCase()) ||
      s.transliteratedTitle.toLowerCase().includes(searchFilter.toLowerCase()) ||
      s.sanskritTitle.includes(searchFilter);
    return matchesCat && matchesSearch;
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      <div className="max-w-3xl space-y-3">
        <h1 className="font-serif text-3xl sm:text-4xl font-bold text-stone-900 dark:text-stone-100">
          Digital Scripture Library
        </h1>
        <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
          Explore the authentic canon of Sanatana Dharma. Every text is presented with its critical edition details, structural recension, and verified multilingual translations.
        </p>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 flex items-center justify-between gap-4 text-xs text-red-800 dark:text-red-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={loadLibrary} className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-700">
            Retry
          </button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 border-b border-stone-200 dark:border-stone-800 pb-6">
        <div className="flex items-center gap-2 overflow-x-auto pb-2 sm:pb-0 scrollbar-none">
          <button
            onClick={() => setSelectedCategory('all')}
            className={`px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
              selectedCategory === 'all'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200'
            }`}
          >
            All Scriptures
          </button>
          {categories.map((c) => (
            <button
              key={c._id}
              onClick={() => setSelectedCategory(c.slug)}
              className={`px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
                selectedCategory === c.slug
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-200'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64 md:w-72 shrink-0">
          <input
            type="text"
            placeholder="Filter by title..."
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            className="w-full pl-9 pr-3 py-2.5 text-xs rounded-full bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-stone-100 placeholder-stone-400 focus:outline-none focus:ring-1 focus:ring-amber-500"
          />
          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-3" />
        </div>
      </div>

      {loading ? (
        <OmLoader size="lg" message="Loading scripture archive..." />
      ) : filteredScriptures.length === 0 ? (
        <div className="p-10 text-center bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 rounded-2xl text-xs text-stone-500">
          No scriptures matched your selected category or filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {filteredScriptures.map((scrip) => (
            <div
              key={scrip._id}
              className="bg-white dark:bg-[#1A1816] rounded-2xl border border-stone-200 dark:border-stone-800 p-6 flex flex-col justify-between shadow-card hover:border-amber-400 transition-all group"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs text-amber-700 dark:text-amber-400">
                  <span className="font-semibold uppercase tracking-wider">{scrip.categoryId?.name}</span>
                  <span className="font-sanskrit text-base">{scrip.sanskritTitle}</span>
                </div>

                <div>
                  <h2 className="font-serif text-2xl font-bold text-stone-900 dark:text-stone-100 group-hover:text-amber-600 transition-colors">
                    {scrip.title}
                  </h2>
                  <p className="text-xs italic text-stone-500 font-serif mt-0.5">
                    {scrip.transliteratedTitle}
                  </p>
                </div>

                <p className="text-xs text-stone-600 dark:text-stone-400 line-clamp-3 leading-relaxed">
                  {scrip.description}
                </p>

                <div className="pt-2 border-t border-stone-100 dark:border-stone-800/80 flex items-center justify-between text-xs text-stone-500">
                  <span>Author: {scrip.traditionalAuthor}</span>
                  <span>{scrip.totalChapters} Chapters</span>
                </div>
              </div>

              <div className="pt-6">
                <Link
                  href={`/scriptures/${scrip.slug}`}
                  className="w-full py-2.5 rounded-xl bg-amber-50 dark:bg-stone-800/80 text-amber-800 dark:text-amber-300 hover:bg-amber-600 hover:text-white transition-colors text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <BookOpen className="w-4 h-4" />
                  <span>Open Scripture Details</span>
                  <ChevronRight className="w-3.5 h-3.5 ml-auto" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
