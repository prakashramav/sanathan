import React from 'react';
import Link from 'next/link';

export default function FAQPage() {
  const faqs = [
    {
      q: 'Where does the scripture text on SANATANA DHARMA come from?',
      a: 'All scripture text is transcribed, verified, and indexed from documented public-domain critical editions and authorized research sources, including the Bhandarkar Oriental Research Institute (BORI) Mahabharata, Nirnaya Sagar Press editions, and classical Anandashrama Sanskrit series. We never use AI to fabricate verses or invent commentaries.',
    },
    {
      q: 'Which languages are supported for scripture translations?',
      a: 'We currently support four primary languages: Sanskrit (Anvaya and classical commentaries), Telugu (Devotional and scholarly commentaries), Hindi (Sadhaka Sanjeevani and classical bhashyas), and English (Academic and literal translations). Additional Indian languages are in progress.',
    },
    {
      q: 'Can I listen to audio recitations?',
      a: 'Yes! Authenticated audio recordings of verses and chapters by traditional pandits honoring Vedic svara accents and classical Sanskrit meters (Anushtup, Trishtubh, Gayatri) are integrated directly inside the reader.',
    },
    {
      q: 'Is SANATANA DHARMA free to use?',
      a: 'Yes, the core scripture library is 100% free and open for personal, educational, and spiritual study. We offer an optional Pro membership for users who wish to unlock advanced audio libraries, curated study plans, and support digital manuscript preservation.',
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
