'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { 
  ChevronLeft, 
  ChevronRight, 
  ArrowLeft,
  ShieldCheck,
  AlertCircle
} from 'lucide-react';
import TypographyControls from '@/components/reader/TypographyControls';
import VerseCard from '@/components/reader/VerseCard';
import { api, extractApiError } from '@/services/api';
import { getEpicUnitLabels } from '@/utils/scriptureLabels';

export default function ChapterReaderPage({ params }) {
  const { slug, chapterNum } = params;
  const currentChapterNum = parseInt(chapterNum || '1', 10);

  const [scripture, setScripture] = useState(null);
  const [sections, setSections] = useState([]);
  const [chapters, setChapters] = useState([]);
  const [currentChapter, setCurrentChapter] = useState(null);
  const [passages, setPassages] = useState([]);
  const [editions, setEditions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center text-xs text-stone-500 animate-pulse">
        Loading verified chapter passages...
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

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200 dark:border-stone-800 pb-4">
        <Link
          href={`/scriptures/${scripture.slug}`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 hover:text-amber-600 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to {scripture.title} Overview (All {scripture.totalChapters} {topLabels.unitPlural})</span>
        </Link>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-stone-400 font-medium">
            {currentLabels.unitSingular}:
          </span>
          <select
            value={currentChapter?.chapterNumber || currentChapterNum}
            onChange={(e) => {
              window.location.href = `/scriptures/${scripture.slug}/chapter/${e.target.value}`;
            }}
            className="bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-lg px-2.5 py-1 text-xs font-semibold text-stone-800 dark:text-stone-200 focus:outline-none focus:ring-1 focus:ring-amber-500"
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
          {primaryEdition && (
            <>
              <span>•</span>
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                <ShieldCheck className="w-3.5 h-3.5" />
                {primaryEdition.name} ({primaryEdition.spdxLicenseId || 'CC-PD-Mark'})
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

      <div className="pt-8 border-t border-stone-200 dark:border-stone-800 flex items-center justify-between">
        {prevChapter ? (
          <Link
            href={`/scriptures/${scripture.slug}/chapter/${prevChapter.chapterNumber}`}
            className="px-5 py-2.5 rounded-full bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-200 text-xs font-semibold flex items-center gap-1.5 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Previous {prevLabels.unitSingular} ({prevLabels.unitShort} {prevChapter.localChapterNumber || prevChapter.chapterNumber})</span>
          </Link>
        ) : (
          <div className="text-xs text-stone-400 font-medium italic">
            Beginning of {scripture.title}
          </div>
        )}

        {nextChapter ? (
          <Link
            href={`/scriptures/${scripture.slug}/chapter/${nextChapter.chapterNumber}`}
            className="px-6 py-2.5 rounded-full bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors"
          >
            <span>Next {nextLabels.unitSingular} ({nextLabels.unitShort} {nextChapter.localChapterNumber || nextChapter.chapterNumber})</span>
            <ChevronRight className="w-4 h-4" />
          </Link>
        ) : (
          <div className="text-xs text-amber-700 dark:text-amber-400 font-semibold">
            ✓ Final Available {currentLabels.unitSingular} Completed
          </div>
        )}
      </div>
    </div>
  );
}
