import React from 'react';
import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';

export default function AttributionPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-10 text-stone-800 dark:text-stone-200 text-xs leading-relaxed">
      
      <div className="space-y-3">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-200 text-xs font-bold uppercase tracking-wider">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Attribution & Licensing Standards</span>
        </div>
        <h1 className="font-serif text-3xl sm:text-4xl font-bold text-stone-900 dark:text-stone-100">
          Copyright & Content Attribution Policy
        </h1>
        <p className="text-stone-500">
          Documenting the origins, editions, and authorized scholarly permissions of every passage.
        </p>
      </div>

      <div className="p-6 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 space-y-4">
        <h2 className="font-serif text-lg font-bold text-amber-700 dark:text-amber-400">
          1. Classical Rishi Heritage & Public Domain Texts
        </h2>
        <p>
          Original Sanskrit canonical scriptures (Vedas, Upanishads, Itihasas, Puranas, Agamas, Darshanas, and Smritis) belong to the eternal spiritual heritage of humanity and exist in the global public domain. Each book is attributed primarily to its traditional Maharshi, Rishi, or classical Acharya lineage.
        </p>
        <p>
          Open-licensed Sanskrit, Telugu, and Hindi critical transcriptions contributed via Wikimedia / Wikisource projects are preserved under the Creative Commons Attribution-ShareAlike 4.0 (<code>CC-BY-SA-4.0</code>) license alongside pre-1929 public-domain (<code>CC-PD-Mark</code> / <code>CC0-1.0</code>) translations.
        </p>
      </div>

      <div className="p-6 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 space-y-4">
        <h2 className="font-serif text-lg font-bold text-amber-700 dark:text-amber-400">
          2. Copyright & Open-License Standards
        </h2>
        <p>
          All copyrighted commercial editions and modern institutional presses are strictly excluded from SANATANA DHARMA. Passages display traditional Maharshi / Rishi / Acharya authorship while preserving open-license compliance metadata:
        </p>
        <ul className="list-disc pl-5 space-y-1 text-stone-600 dark:text-stone-400">
          <li><strong>Public Domain (`CC-PD-Mark` / `CC0-1.0`):</strong> Pre-1929 and classical public-domain texts and historical translations free of copyright restrictions.</li>
          <li><strong>Open License (`CC-BY-SA-4.0`):</strong> Community-proofread Sanskrit, Telugu, and Hindi editions from <code>sa.wikisource.org</code>, <code>te.wikisource.org</code>, and <code>hi.wikisource.org</code>, redistributed with required <code>CC-BY-SA-4.0</code> license compliance.</li>
        </ul>
      </div>

      <div className="p-6 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 space-y-4">
        <h2 className="font-serif text-lg font-bold text-amber-700 dark:text-amber-400">
          3. Scholar & Academic Contributions
        </h2>
        <p>
          If you are an author, academic publisher, or copyright holder with queries regarding textual citations or licensed translations on SANATANA DHARMA, please contact our editorial board at <a href="mailto:editorial@sanatana-dharma.org" className="text-amber-600 underline">editorial@sanatana-dharma.org</a>.
        </p>
      </div>

    </div>
  );
}
