'use client';

import React from 'react';
import { useReader } from '@/context/ReaderContext';
import { Type, Columns, Rows, Check, SlidersHorizontal } from 'lucide-react';

export default function TypographyControls() {
  const {
    selectedLanguages,
    toggleLanguage,
    scriptMode,
    setScriptMode,
    viewMode,
    setViewMode,
    fontSize,
    updateFontSize,
    showTransliteration,
    setShowTransliteration,
  } = useReader();

  return (
    <div className="bg-[#FAF6F0] dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 rounded-2xl p-4 shadow-sm mb-6 transition-all">
      <div className="flex flex-wrap items-center justify-between gap-4">
        
        {/* Languages Selection Pill Group */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-semibold text-stone-500 uppercase tracking-wider mr-1">
            Translations:
          </span>
          <button
            onClick={() => toggleLanguage('en')}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors flex items-center gap-1.5 ${
              selectedLanguages.includes('en')
                ? 'bg-amber-600 text-white border-amber-600'
                : 'bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-300 dark:border-stone-700'
            }`}
          >
            {selectedLanguages.includes('en') && <Check className="w-3.5 h-3.5" />}
            English
          </button>
          <button
            onClick={() => toggleLanguage('te')}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors flex items-center gap-1.5 ${
              selectedLanguages.includes('te')
                ? 'bg-amber-600 text-white border-amber-600'
                : 'bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-300 dark:border-stone-700'
            }`}
          >
            {selectedLanguages.includes('te') && <Check className="w-3.5 h-3.5" />}
            <span className="font-telugu">తెలుగు</span> (Telugu)
          </button>
          <button
            onClick={() => toggleLanguage('hi')}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors flex items-center gap-1.5 ${
              selectedLanguages.includes('hi')
                ? 'bg-amber-600 text-white border-amber-600'
                : 'bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-300 dark:border-stone-700'
            }`}
          >
            {selectedLanguages.includes('hi') && <Check className="w-3.5 h-3.5" />}
            <span className="font-hindi">हिन्दी</span> (Hindi)
          </button>
          <button
            onClick={() => toggleLanguage('sa')}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors flex items-center gap-1.5 ${
              selectedLanguages.includes('sa')
                ? 'bg-amber-600 text-white border-amber-600'
                : 'bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-300 dark:border-stone-700'
            }`}
          >
            {selectedLanguages.includes('sa') && <Check className="w-3.5 h-3.5" />}
            <span className="font-sanskrit">संस्कृत अन्वय</span>
          </button>
        </div>

        {/* View Mode & Script Toggles */}
        <div className="flex items-center gap-3">
          
          {/* IAST Transliteration toggle */}
          <button
            onClick={() => setShowTransliteration(!showTransliteration)}
            className={`px-2.5 py-1 text-xs rounded-lg border font-medium transition-colors ${
              showTransliteration
                ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-200 border-amber-300 dark:border-amber-700'
                : 'bg-stone-100 dark:bg-stone-800 text-stone-500 border-stone-200 dark:border-stone-700'
            }`}
          >
            IAST Rom.
          </button>

          {/* Primary Script Selection */}
          <select
            value={scriptMode}
            onChange={(e) => setScriptMode(e.target.value)}
            className="text-xs bg-white dark:bg-stone-800 border border-stone-300 dark:border-stone-700 rounded-lg px-2.5 py-1 text-stone-800 dark:text-stone-200 focus:outline-none"
          >
            <option value="devanagari">Devanagari (देवनागरी)</option>
            <option value="telugu">Telugu Script (తెలుగు లిపి)</option>
            <option value="iast">Romanized IAST Only</option>
          </select>

          {/* View Mode (Side-by-Side vs Stacked) */}
          <div className="hidden sm:flex items-center bg-stone-200 dark:bg-stone-800 rounded-lg p-0.5">
            <button
              onClick={() => setViewMode('stacked')}
              className={`p-1.5 rounded-md text-xs transition-colors ${
                viewMode === 'stacked'
                  ? 'bg-white dark:bg-stone-700 text-stone-900 dark:text-stone-100 shadow-xs'
                  : 'text-stone-500 hover:text-stone-800'
              }`}
              title="Stacked Reading View"
            >
              <Rows className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode('side-by-side')}
              className={`p-1.5 rounded-md text-xs transition-colors ${
                viewMode === 'side-by-side'
                  ? 'bg-white dark:bg-stone-700 text-stone-900 dark:text-stone-100 shadow-xs'
                  : 'text-stone-500 hover:text-stone-800'
              }`}
              title="Side-by-Side Comparison View"
            >
              <Columns className="w-4 h-4" />
            </button>
          </div>

          {/* Font Scaling Controls */}
          <div className="flex items-center gap-1 bg-stone-200 dark:bg-stone-800 rounded-lg p-0.5">
            <button
              onClick={() => updateFontSize(-1)}
              className="px-2 py-1 text-xs font-bold text-stone-700 dark:text-stone-300 hover:bg-white dark:hover:bg-stone-700 rounded transition-colors"
              title="Decrease Font Size"
            >
              A-
            </button>
            <span className="text-[11px] font-mono px-1.5 text-stone-600 dark:text-stone-400">
              {fontSize}px
            </span>
            <button
              onClick={() => updateFontSize(1)}
              className="px-2 py-1 text-xs font-bold text-stone-700 dark:text-stone-300 hover:bg-white dark:hover:bg-stone-700 rounded transition-colors"
              title="Increase Font Size"
            >
              A+
            </button>
          </div>

        </div>

      </div>
    </div>
  );
}
