'use client';

import React from 'react';
import { useReader } from '@/context/ReaderContext';
import { Columns, Rows } from 'lucide-react';

export default function TypographyControls() {
  const {
    viewMode,
    setViewMode,
    fontSize,
    updateFontSize,
  } = useReader();

  return (
    <div className="bg-[#FAF6F0] dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 rounded-2xl p-3 sm:p-4 shadow-sm mb-6 transition-all">
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        {/* View & Font Scaling Controls */}
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full justify-between">

          {/* View Mode (Side-by-Side on Tablet md+ vs Stacked) */}
          <div className="hidden md:flex items-center bg-stone-200 dark:bg-stone-800 rounded-lg p-0.5">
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
