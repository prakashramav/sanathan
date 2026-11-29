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
          1. Public Domain Sanskrit Heritage
        </h2>
        <p>
          Original Sanskrit canonical scriptures (such as the Vedas, Upanishads, Mahabharata, Ramayana, and Puranas) exist in the global public domain as the eternal spiritual heritage of humanity.
        </p>
        <p>
          Our digital editions utilize critical recensions prepared by scholarly institutions, such as the <em>Bhandarkar Oriental Research Institute (BORI)</em>, <em>Nirnaya Sagar Press</em>, and the <em>Baroda Oriental Institute</em>, under fair public-interest scholarly preservation practices.
        </p>
      </div>

      <div className="p-6 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 space-y-4">
        <h2 className="font-serif text-lg font-bold text-amber-700 dark:text-amber-400">
          2. Translation Attribution
        </h2>
        <p>
          Every translated verse in Telugu, Hindi, English, or Sanskrit carries explicit attribution noting the translator or translation committee, source publication, and historical release date.
        </p>
        <ul className="list-disc pl-5 space-y-1 text-stone-600 dark:text-stone-400">
          <li><strong>English:</strong> Dr. S. Radhakrishnan (George Allen & Unwin), Swami Swarupananda (Advaita Ashrama), F. Max Müller (Clarendon Press, Sacred Books of the East).</li>
          <li><strong>Telugu:</strong> Gitapress Gorakhpur Editorial Board, Ramakrishna Math Pandita Sabha.</li>
          <li><strong>Hindi:</strong> Swami Ramsukhdas (Sadhaka Sanjeevani, Gitapress), Swami Dayananda Saraswati.</li>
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
