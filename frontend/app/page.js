'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { 
  BookOpen, 
  Sparkles, 
  ShieldCheck, 
  Search, 
  ChevronRight,
  Headphones,
  Languages,
  BookMarked,
  AlertCircle
} from 'lucide-react';
import { api, extractApiError } from '@/services/api';

export default function HomePage() {
  const [categories, setCategories] = useState([]);
  const [featuredScriptures, setFeaturedScriptures] = useState([]);
  const [dailyShloka, setDailyShloka] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadHomeData = useCallback(async () => {
    setLoading(true);
    setError('');
    const [catRes, scripRes, dailyRes] = await Promise.all([
      api.get('/categories'),
      api.get('/scriptures/featured'),
      api.get('/passages/daily/shloka'),
    ]);

    if (!catRes.success || !scripRes.success) {
      setError(extractApiError(!catRes.success ? catRes : scripRes, 'Unable to load scripture catalog from the backend API.'));
    }

    if (catRes.success && Array.isArray(catRes.data?.categories)) {
      setCategories(catRes.data.categories);
    }
    if (scripRes.success && Array.isArray(scripRes.data?.scriptures)) {
      setFeaturedScriptures(scripRes.data.scriptures);
    }
    if (dailyRes.success && dailyRes.data?.shloka) {
      setDailyShloka(dailyRes.data.shloka);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadHomeData();
  }, [loadHomeData]);

  return (
    <div className="space-y-24 pb-20">
      {/* HERO SECTION */}
      <section className="relative overflow-hidden pt-16 pb-24 md:pt-24 md:pb-32 bg-gradient-to-b from-[#FAF6F0] via-[#FDFBF7] to-[#FAF6F0] dark:from-[#151413] dark:via-[#121110] dark:to-[#151413] border-b border-stone-200 dark:border-stone-800">
        <div className="absolute inset-0 opacity-[0.03] dark:opacity-[0.05] pointer-events-none flex items-center justify-center">
          <div className="w-[800px] h-[800px] rounded-full border-[40px] border-amber-600 flex items-center justify-center">
            <div className="w-[500px] h-[500px] rounded-full border-[20px] border-amber-600 flex items-center justify-center">
              <span className="font-sanskrit text-[300px]">ॐ</span>
            </div>
          </div>
        </div>

        <div className="relative max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-8">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-100 dark:bg-amber-950/70 border border-amber-300 dark:border-amber-700/60 text-amber-900 dark:text-amber-200 text-xs sm:text-sm font-medium shadow-xs">
            <ShieldCheck className="w-4 h-4 text-amber-600" />
            <span>Authenticated Scholarly Sanskrit Scriptures & Multilingual Translations</span>
          </div>

          <div className="space-y-4">
            <h1 className="font-serif text-4xl sm:text-6xl md:text-7xl font-bold tracking-tight text-stone-900 dark:text-stone-50 leading-[1.15]">
              Discover the Wisdom.
              <span className="block text-transparent bg-clip-text bg-gradient-to-r from-amber-600 via-orange-600 to-amber-700">
                Preserve the Knowledge.
              </span>
            </h1>
            <p className="max-w-2xl mx-auto text-base sm:text-xl text-stone-600 dark:text-stone-300 leading-relaxed font-normal">
              A peer-reviewed digital sanctuary making original Sanskrit scriptures accessible through authentic translations in <span className="font-medium text-amber-700 dark:text-amber-400">Sanskrit</span>, <span className="font-medium text-amber-700 dark:text-amber-400">Telugu</span>, <span className="font-medium text-amber-700 dark:text-amber-400">Hindi</span>, and <span className="font-medium text-amber-700 dark:text-amber-400">English</span>.
            </p>
          </div>

          <div className="max-w-2xl mx-auto">
            <form action="/search" method="GET" className="relative shadow-sacred rounded-2xl">
              <input
                type="text"
                name="q"
                placeholder="Search by verse (e.g., 'BG 2.47'), Sanskrit (कर्मण्येवाधिकारस्ते), or concept..."
                className="w-full pl-12 pr-32 py-4 sm:py-5 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-300 dark:border-stone-700 text-stone-900 dark:text-stone-100 placeholder-stone-400 text-base focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <Search className="w-5 h-5 text-stone-400 absolute left-4 top-5 sm:top-5.5" />
              <button
                type="submit"
                className="absolute right-2.5 top-2.5 bottom-2.5 px-6 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-medium text-sm transition-all shadow-sm flex items-center gap-1.5"
              >
                <span>Search</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </form>
            <div className="mt-3 flex items-center justify-center gap-2 text-xs text-stone-500">
              <span>Popular searches:</span>
              <Link href="/search?q=BG%202.47" className="underline hover:text-amber-600">BG 2.47</Link>
              <span>•</span>
              <Link href="/search?q=Gayatri" className="underline hover:text-amber-600">Gayatri Mantra</Link>
              <span>•</span>
              <Link href="/search?q=Isha%20Upanishad" className="underline hover:text-amber-600">Isha Upanishad</Link>
              <span>•</span>
              <Link href="/search?q=Karma" className="underline hover:text-amber-600">Karma Yoga</Link>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-4 pt-4">
            <Link
              href="/scriptures/bhagavad-gita/chapter/2"
              className="px-8 py-3.5 rounded-full bg-stone-900 dark:bg-white text-white dark:text-stone-900 font-semibold text-sm hover:bg-stone-800 dark:hover:bg-stone-100 transition-all shadow-md flex items-center gap-2"
            >
              <BookOpen className="w-4 h-4 text-amber-500" />
              <span>Read Bhagavad Gita</span>
            </Link>
            <Link
              href="/scriptures"
              className="px-8 py-3.5 rounded-full bg-stone-200/80 dark:bg-stone-800 text-stone-800 dark:text-stone-200 font-semibold text-sm hover:bg-stone-300 dark:hover:bg-stone-700 transition-all flex items-center gap-2"
            >
              <span>Browse All Scriptures</span>
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      {error && (
        <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 flex items-center justify-between gap-4 text-xs text-red-800 dark:text-red-200">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
            <button onClick={loadHomeData} className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-700">
              Retry
            </button>
          </div>
        </section>
      )}

      {/* DAILY SHLOKA HIGHLIGHT */}
      <section className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-gradient-to-br from-amber-50 via-white to-amber-50/40 dark:from-[#181615] dark:via-[#1A1816] dark:to-[#181615] border border-amber-200 dark:border-amber-900/60 rounded-3xl p-6 sm:p-10 shadow-card">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 text-xs font-bold uppercase tracking-widest">
              <Sparkles className="w-4 h-4" />
              <span>Daily Authentic Shloka</span>
            </div>
            <Link
              href="/daily-shloka"
              className="text-xs font-semibold text-stone-500 hover:text-amber-600 flex items-center gap-1"
            >
              View Full Verse Breakdown <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-stone-500 animate-pulse">
              Loading daily authenticated shloka...
            </div>
          ) : dailyShloka ? (
            <div className="space-y-6">
              <div className="p-6 bg-white dark:bg-[#141211] rounded-2xl border border-stone-200/80 dark:border-stone-800 text-center space-y-3">
                <p className="font-sanskrit text-2xl sm:text-3xl text-stone-900 dark:text-stone-50 leading-relaxed font-semibold whitespace-pre-line">
                  {dailyShloka.sanskritText}
                </p>
                <p className="font-serif italic text-stone-600 dark:text-stone-400 text-sm sm:text-base whitespace-pre-line">
                  {dailyShloka.transliteration}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                {(dailyShloka.translations || []).map((t, i) => (
                  <div key={i} className="p-4 rounded-xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200/60 dark:border-stone-800 space-y-1">
                    <div className="text-[11px] font-bold text-amber-700 dark:text-amber-400 uppercase">
                      {t.language === 'en' && 'English Translation'}
                      {t.language === 'te' && 'తెలుగు అనువాదము'}
                      {t.language === 'hi' && 'हिन्दी भावार्थ'}
                    </div>
                    <p className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed">
                      {t.translatedText}
                    </p>
                    <p className="text-[10px] text-stone-400 pt-1 italic">
                      — {t.translator}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="p-6 text-center text-xs text-stone-500">
              No daily shloka is currently available.
            </div>
          )}
        </div>
      </section>

      {/* SCRIPTURE CATEGORIES EXPLORATION */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="text-center space-y-3 max-w-2xl mx-auto">
          <h2 className="font-serif text-3xl sm:text-4xl font-bold text-stone-900 dark:text-stone-100">
            Explore the Sacred Corpus
          </h2>
          <p className="text-sm text-stone-600 dark:text-stone-400">
            From the primordial Vedic hymns to philosophical Darshanas and ethical epics, explore authentic texts categorized by traditional classification.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {categories.map((cat) => (
            <Link
              key={cat._id}
              href={`/scriptures?category=${cat.slug}`}
              className="group p-6 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 hover:border-amber-400 dark:hover:border-amber-700 transition-all shadow-subtle hover:shadow-card flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-amber-700 dark:text-amber-400 font-sanskrit text-lg">
                    {cat.sanskritName}
                  </span>
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400">
                    {cat.traditionalClassification}
                  </span>
                </div>
                <h3 className="font-serif text-xl font-bold text-stone-900 dark:text-stone-100 group-hover:text-amber-600 transition-colors">
                  {cat.name}
                </h3>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  {cat.description}
                </p>
              </div>

              <div className="pt-6 flex items-center text-xs font-semibold text-amber-600 dark:text-amber-400 gap-1 group-hover:translate-x-1 transition-transform">
                <span>Explore Scriptures</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* FEATURED SCRIPTURES */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-stone-200 dark:border-stone-800 pb-5">
          <div>
            <h2 className="font-serif text-3xl font-bold text-stone-900 dark:text-stone-100">
              Featured Scriptures
            </h2>
            <p className="text-xs text-stone-500 mt-1">
              Complete Sanskrit original texts paired with attributed translations.
            </p>
          </div>
          <Link
            href="/scriptures"
            className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline flex items-center gap-1"
          >
            View all collections <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {featuredScriptures.map((scrip) => (
            <div
              key={scrip._id}
              className="bg-white dark:bg-[#1A1816] rounded-2xl border border-stone-200 dark:border-stone-800 overflow-hidden shadow-card flex flex-col justify-between group"
            >
              <div className="p-6 space-y-4">
                <div className="flex items-center justify-between text-xs text-amber-700 dark:text-amber-400 font-medium">
                  <span>{scrip.categoryId?.name}</span>
                  <span className="font-sanskrit text-sm">{scrip.sanskritTitle}</span>
                </div>

                <h3 className="font-serif text-2xl font-bold text-stone-900 dark:text-stone-100 group-hover:text-amber-600 transition-colors">
                  {scrip.title}
                </h3>
                <p className="text-xs italic text-stone-500 font-serif">
                  {scrip.transliteratedTitle}
                </p>

                <p className="text-xs text-stone-600 dark:text-stone-400 line-clamp-3 leading-relaxed">
                  {scrip.description}
                </p>

                <div className="pt-2 flex items-center gap-4 text-xs text-stone-500">
                  <span>Chapters: <strong>{scrip.totalChapters}</strong></span>
                  <span>Passages: <strong>{scrip.totalPassages}</strong></span>
                </div>
              </div>

              <div className="p-6 pt-0">
                <Link
                  href={`/scriptures/${scrip.slug}`}
                  className="w-full py-2.5 rounded-xl bg-amber-50 dark:bg-stone-800 text-amber-800 dark:text-amber-300 hover:bg-amber-600 hover:text-white transition-colors text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Read Scripture</span>
                </Link>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* CORE PILLARS & ETHICS */}
      <section className="bg-[#FAF6F0] dark:bg-[#151413] border-y border-stone-200 dark:border-stone-800 py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12 space-y-2">
            <h2 className="font-serif text-3xl font-bold text-stone-900 dark:text-stone-100">
              Why SANATANA DHARMA?
            </h2>
            <p className="text-xs text-stone-500">
              Preserving sacred heritage with scholarly precision and modern engineering.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            <div className="p-5 bg-white dark:bg-[#1C1A18] rounded-2xl border border-stone-200 dark:border-stone-800 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950 flex items-center justify-center text-amber-600">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h3 className="font-semibold text-base">Zero AI Hallucination</h3>
              <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                No generated verses or invented commentaries. All Sanskrit texts and translations cite authorized critical editions and verified scholars.
              </p>
            </div>

            <div className="p-5 bg-white dark:bg-[#1C1A18] rounded-2xl border border-stone-200 dark:border-stone-800 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950 flex items-center justify-center text-amber-600">
                <Languages className="w-5 h-5" />
              </div>
              <h3 className="font-semibold text-base">4-Language Translation</h3>
              <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                Simultaneous side-by-side or stacked reading across Sanskrit (Devanagari & IAST), Telugu script, Hindi, and English.
              </p>
            </div>

            <div className="p-5 bg-white dark:bg-[#1C1A18] rounded-2xl border border-stone-200 dark:border-stone-800 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950 flex items-center justify-center text-amber-600">
                <Headphones className="w-5 h-5" />
              </div>
              <h3 className="font-semibold text-base">Traditional Recitation</h3>
              <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                Authentic, high-fidelity audio chants honoring the Vedic svara accents and classical Sanskrit chhandas (meters).
              </p>
            </div>

            <div className="p-5 bg-white dark:bg-[#1C1A18] rounded-2xl border border-stone-200 dark:border-stone-800 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950 flex items-center justify-center text-amber-600">
                <BookMarked className="w-5 h-5" />
              </div>
              <h3 className="font-semibold text-base">Personal Study Hub</h3>
              <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                Bookmark sacred verses, write private reflective notes, track reading streaks, and follow structured daily reading plans.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* CTA SECTION */}
      <section className="max-w-4xl mx-auto px-4 text-center space-y-6">
        <h2 className="font-serif text-3xl sm:text-4xl font-bold text-stone-900 dark:text-stone-100">
          Begin Your Journey into Sacred Wisdom
        </h2>
        <p className="text-sm text-stone-600 dark:text-stone-400 max-w-xl mx-auto">
          Join thousands of learners, scholars, and spiritual seekers discovering the timeless insights of Sanatana Dharma.
        </p>
        <div className="pt-2 flex items-center justify-center gap-4">
          <Link
            href="/auth/register"
            className="px-8 py-3 rounded-full bg-amber-600 hover:bg-amber-700 text-white font-semibold text-sm shadow-md transition-all"
          >
            Create Free Account
          </Link>
          <Link
            href="/about"
            className="px-8 py-3 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-800 dark:text-stone-200 font-semibold text-sm hover:bg-stone-200 transition-all"
          >
            Learn Our Mission
          </Link>
        </div>
      </section>
    </div>
  );
}
