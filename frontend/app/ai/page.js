'use client';

import React from 'react';
import ScriptureAssistantDrawer from '@/components/ai/ScriptureAssistantDrawer';
import { ShieldCheck } from 'lucide-react';

export default function DharmaAiWorkspacePage() {
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="w-4 h-4" /> Verified Corpus RAG Workspace
          </span>
          <h1 className="font-serif text-3xl sm:text-4xl font-bold text-stone-900 dark:text-stone-100">
            Sanatana Dharma AI Study Sanctuary
          </h1>
          <p className="text-xs text-stone-500 mt-1">
            Multilingual RAG over Bhagavad Gita, Isha Upanishad, and Rigveda Samhita with strict separation of original Sanskrit, translations, and traditional commentaries.
          </p>
        </div>
      </div>

      <ScriptureAssistantDrawer isOpen={true} embedded={true} />
    </div>
  );
}
