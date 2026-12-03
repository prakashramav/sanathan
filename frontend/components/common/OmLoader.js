import React from 'react';

const SIZE_CLASSES = {
  sm: {
    container: 'py-8',
    stage: 'w-12 h-12',
    core: 'w-8 h-8',
    glyph: 'text-lg',
    text: 'text-xs',
  },
  md: {
    container: 'py-14',
    stage: 'w-16 h-16',
    core: 'w-11 h-11',
    glyph: 'text-2xl',
    text: 'text-xs',
  },
  lg: {
    container: 'py-20',
    stage: 'w-20 h-20',
    core: 'w-14 h-14',
    glyph: 'text-3xl',
    text: 'text-sm',
  },
};

export default function OmLoader({
  message = 'Loading sacred details...',
  size = 'md',
  className = '',
}) {
  if (size === 'inline') {
    return (
      <span
        role="status"
        aria-live="polite"
        className={`inline-flex items-center gap-2 ${className}`.trim()}
      >
        <span className="relative inline-flex w-6 h-6 items-center justify-center shrink-0">
          <span
            aria-hidden="true"
            className="om-loader-aura absolute inset-0 rounded-full bg-amber-400/35 dark:bg-amber-500/25 blur-[2px]"
          />
          <span
            aria-hidden="true"
            className="om-loader-ring absolute inset-0 rounded-full border border-dashed border-amber-500/80 dark:border-amber-400/70"
          />
          <span
            aria-hidden="true"
            className="om-loader-symbol font-sanskrit text-xs font-bold text-amber-700 dark:text-amber-300 leading-none"
          >
            ॐ
          </span>
        </span>
        {message && (
          <span className="text-xs text-stone-600 dark:text-stone-400 font-medium">
            {message}
          </span>
        )}
      </span>
    );
  }

  const dims = SIZE_CLASSES[size] || SIZE_CLASSES.md;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center text-center space-y-4 ${dims.container} ${className}`.trim()}
    >
      <div className={`relative flex items-center justify-center ${dims.stage}`}>
        <div
          aria-hidden="true"
          className="om-loader-aura absolute inset-0 rounded-full bg-gradient-to-tr from-amber-400/35 via-orange-400/25 to-amber-300/35 dark:from-amber-500/25 dark:via-orange-500/20 dark:to-amber-400/25 blur-md"
        />
        <div
          aria-hidden="true"
          className="om-loader-ring absolute inset-0 rounded-full border-2 border-dashed border-amber-500/70 dark:border-amber-400/60"
        />
        <div
          aria-hidden="true"
          className="om-loader-ring-inner absolute inset-1.5 rounded-full border border-dotted border-orange-500/70 dark:border-orange-400/60"
        />
        <div
          className={`relative ${dims.core} rounded-full bg-gradient-to-br from-amber-500 via-amber-600 to-orange-600 flex items-center justify-center text-white shadow-md`}
        >
          <span aria-hidden="true" className={`om-loader-symbol font-sanskrit font-bold leading-none ${dims.glyph}`}>
            ॐ
          </span>
        </div>
      </div>

      {message && (
        <p className={`${dims.text} font-medium text-stone-600 dark:text-stone-400`}>
          {message}
        </p>
      )}
    </div>
  );
}
