'use client';

import React from 'react';
import { BookPlus } from 'lucide-react';
import SuggestBookForm from '@/components/scriptures/SuggestBookForm';

export default function ContactPage() {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-10">
      <div className="text-center space-y-3">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 text-xs font-semibold">
          <BookPlus className="w-3.5 h-3.5" />
          <span>Reader Requests &amp; Editorial Submissions</span>
        </div>
        <h1 className="font-serif text-3xl sm:text-5xl font-bold text-stone-900 dark:text-stone-100">
          Suggest a Book &amp; Contact Research
        </h1>
        <p className="text-xs text-stone-500 max-w-xl mx-auto">
          Suggest missing Sanskrit scriptures, regional translations, or verified manuscript editions directly to the Admin &amp; Editorial team.
        </p>
      </div>

      <SuggestBookForm />
    </div>
  );
}
