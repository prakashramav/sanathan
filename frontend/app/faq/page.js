import React from 'react';
import Link from 'next/link';

export default function FAQPage() {
  const faqs = [
    {
      q: 'Where does the scripture text on SANATANA DHARMA come from?',
      a: 'All scripture text is transcribed, verified, and indexed strictly from verified pre-1929 public-domain heritage and CC-BY-SA-4.0 open repositories, honoring traditional Maharshi and Rishi lineages. We never use AI to fabricate verses or invent commentaries.',
    },
    {
      q: 'Which languages are supported for scripture translations?',
      a: 'We currently support four primary languages: Sanskrit (Devanagari, IAST, Telugu script, and classical commentaries), Telugu (classical and pre-1929 public-domain translations), Hindi (pre-1929 public-domain and classical commentaries), and English (public-domain translations). Additional Indian languages are in progress.',
    },
    {
      q: 'Can I listen to Sanskrit shloka chanting?',
      a: 'Yes! Monthly Pro (₹299/month or $4.99 USD) and Annual Pro (₹2,499/year or $39.99 USD) members unlock unlimited Vāgdhenu meter-aware Sanskrit shloka chanting across scriptures. Free accounts focus on reading and do not include chanting.',
    },
    {
      q: 'Is SANATANA DHARMA free to use?',
      a: 'Yes! The Free plan (₹0) lets you read all 352 published scriptures across 10 Indian scripts with 3 AI shloka translations per day. Monthly Pro (₹299/month) and Annual Pro (₹2,499/year) unlock all books with unlimited high-accuracy AI translations across 21 languages plus Vāgdhenu Sanskrit shloka chanting.',
    },
    {
      q: 'How do I bookmark verses or save study notes?',
      a: 'Sign up for a free account. When reading any passage, click the bookmark icon or note icon on the verse card. Your notes and bookmarks sync directly to your personal study dashboard.',
    },
  ];

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-10">
      <div className="text-center space-y-3">
        <h1 className="font-serif text-3xl sm:text-5xl font-bold text-stone-900 dark:text-stone-100">
          Frequently Asked Questions
        </h1>
        <p className="text-xs text-stone-500">
          Common questions about our scriptures, translations, authenticity, and platform.
        </p>
      </div>

      <div className="space-y-6">
        {faqs.map((faq, idx) => (
          <div
            key={idx}
            className="p-6 rounded-2xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 space-y-2 shadow-subtle"
          >
            <h3 className="font-serif font-bold text-base text-stone-900 dark:text-stone-100">
              {faq.q}
            </h3>
            <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
              {faq.a}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
