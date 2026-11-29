'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { BookOpen, Layers, ShieldCheck, ChevronRight, AlertCircle } from 'lucide-react';
import { api, extractApiError } from '@/services/api';
import { getEpicUnitLabels } from '@/utils/scriptureLabels';

export default function ScriptureDetailPage({ params }) {
  const { slug } = params;

  const [scripture, setScripture] = useState(null);
  const [sections, setSections] = useState([]);
  const [selectedSectionNum, setSelectedSectionNum] = useState('all');
  const [chapters, setChapters] = useState([]);
  const [editions, setEditions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center text-xs text-stone-500 animate-pulse">
        Loading authentic scripture details...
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
  const sectionById = new Map(sections.map((s) => [s._id, s]));
  const visibleChapters =
    sections.length > 0 && selectedSectionNum !== 'all'
      ? chapters.filter((ch) => String(ch.sectionNumber ?? sectionById.get(ch.sectionId)?.sectionNumber) === selectedSectionNum)
      : chapters;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-12">
      <nav className="flex items-center space-x-2 text-xs text-stone-500">
        <Link href="/" className="hover:text-amber-600">Home</Link>
        <span>/</span>
        <Link href="/scriptures" className="hover:text-amber-600">Scriptures</Link>
        <span>/</span>
        <span className="text-stone-800 dark:text-stone-200 font-medium">{scripture.title}</span>
      </nav>

      <div className="bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 rounded-3xl p-8 sm:p-12 shadow-card space-y-6">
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
            </div>
          </div>

          <div className="shrink-0">
            <Link
              href={`/scriptures/${scripture.slug}/chapter/${firstChapterNum}`}
              className="px-8 py-3.5 rounded-full bg-amber-600 hover:bg-amber-700 text-white font-semibold text-sm shadow-md transition-all flex items-center gap-2"
            >
              <BookOpen className="w-4 h-4" />
              <span>Start Reading ({sections.length > 0 ? `${topLabels.unitSingular} ${firstLocalNum}` : `Chapter ${firstChapterNum}`})</span>
            </Link>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-amber-50/60 dark:bg-[#141211] border border-amber-200/70 dark:border-amber-900/50 flex items-start gap-3 text-xs text-amber-900 dark:text-amber-300">
          <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <p>
            <strong>Scholarly Attribution:</strong>{' '}
            {primaryEdition
              ? `${primaryEdition.name} — Published by ${primaryEdition.publisher}${primaryEdition.publicationYear ? ` (${primaryEdition.publicationYear})` : ''} • License: ${primaryEdition.spdxLicenseId || primaryEdition.license} • Status: ${primaryEdition.verificationStatus || 'VERIFIED'}.`
              : 'Verified critical edition metadata pending attachment.'}
          </p>
        </div>
      </div>

      <div className="space-y-6">
        <div className="flex items-center justify-between border-b border-stone-200 dark:border-stone-800 pb-4">
          <h2 className="font-serif text-2xl font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
            <Layers className="w-5 h-5 text-amber-600" />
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
            return (
            <Link
              key={ch._id}
              href={`/scriptures/${scripture.slug}/chapter/${ch.chapterNumber}`}
              className="p-5 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 hover:border-amber-400 transition-all flex items-center justify-between shadow-subtle hover:shadow-card group"
            >
              <div className="space-y-1.5 max-w-3xl">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="w-8 h-8 rounded-full bg-amber-100 dark:bg-stone-800 text-amber-800 dark:text-amber-400 font-bold text-xs flex items-center justify-center">
                    {badgeNum}
                  </span>
                  {sec && (
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
                      {sec.title}
                    </span>
                  )}
                  <h3 className="font-serif text-lg font-bold text-stone-900 dark:text-stone-100 group-hover:text-amber-600 transition-colors">
                    {ch.title}
                  </h3>
                  <span className="font-sanskrit text-amber-700 dark:text-amber-400 text-sm hidden sm:inline-block">
                    {ch.sanskritTitle}
                  </span>
                </div>
                <p className="text-xs text-stone-500 dark:text-stone-400 pl-11">
                  {ch.summary}
                </p>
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
