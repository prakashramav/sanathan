import React from 'react';
import Link from 'next/link';
import { ShieldCheck, BookOpen, Award, CheckCircle } from 'lucide-react';

export default function AboutPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-12">
      
      {/* Title */}
      <div className="text-center space-y-3">
        <h1 className="font-serif text-3xl sm:text-5xl font-bold text-stone-900 dark:text-stone-100">
          About SANATANA DHARMA
        </h1>
        <p className="text-base text-stone-600 dark:text-stone-400">
          Preserving Sacred Heritage Through Digital Integrity and Scholarly Devotion
        </p>
      </div>

      {/* Mission */}
      <div className="bg-white dark:bg-[#1A1816] rounded-3xl border border-stone-200 dark:border-stone-800 p-8 sm:p-12 shadow-card space-y-6">
        <h2 className="font-serif text-2xl font-bold text-amber-700 dark:text-amber-400">
          Our Vision & Mission
        </h2>
        <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
          SANATANA DHARMA was founded to establish a trustworthy, peer-reviewed global home for studying, reading, and preserving original Indian scriptures. We bridge ancient palm-leaf manuscripts and classical critical editions with the modern digital age, making the eternal wisdom of the Rishis accessible to learners across the globe.
        </p>
        <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
          Our core commitment is to linguistic authenticity: pairing original Sanskrit text (in Devanagari and Romanized IAST) with peer-reviewed translations in <strong>Sanskrit</strong>, <strong>Telugu</strong>, <strong>Hindi</strong>, and <strong>English</strong>.
        </p>
      </div>

      {/* Editorial Principles */}
      <div className="space-y-6">
        <h2 className="font-serif text-2xl font-bold text-stone-900 dark:text-stone-100">
          Editorial & Authenticity Principles
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="p-6 rounded-2xl bg-[#FAF6F0] dark:bg-[#151413] border border-stone-200 dark:border-stone-800 space-y-2">
            <h3 className="font-bold text-base text-stone-900 dark:text-stone-100 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-amber-600" />
              <span>Public Domain & Open Texts Only</span>
            </h3>
            <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
              Every verse is sourced strictly from verified pre-1929 public-domain heritage and CC-BY-SA-4.0 open repositories, honoring the traditional Maharshis, Rishis, and Acharyas.
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-[#FAF6F0] dark:bg-[#151413] border border-stone-200 dark:border-stone-800 space-y-2">
            <h3 className="font-bold text-base text-stone-900 dark:text-stone-100 flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-amber-600" />
              <span>Copyright-Free Preservation</span>
            </h3>
            <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
              We strictly exclude copyrighted modern publisher editions and honor classical Rishis, Acharyas, and open-license standards without commercial press claims.
            </p>
          </div>
        </div>
      </div>

      {/* Sanskrit Invocation */}
      <div className="p-8 rounded-3xl bg-amber-50/60 dark:bg-[#141211] border border-amber-200 dark:border-amber-900/60 text-center space-y-3">
        <p className="font-sanskrit text-2xl text-stone-900 dark:text-stone-100 font-semibold">
          ॐ असतो मा सद्गमय । तमसो मा ज्योतिर्गमय । मृत्योर्माऽमृतं गमय ॥
        </p>
        <p className="font-serif italic text-xs text-stone-500">
          &ldquo;Lead us from the unreal to the real, from darkness to light, from mortality to immortality.&rdquo;
        </p>
        <p className="text-[11px] text-amber-700 dark:text-amber-400 font-mono">
          — Brihadaranyaka Upanishad 1.3.28
        </p>
      </div>

    </div>
  );
}
