import React from 'react';

export default function TermsPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-8 text-stone-800 dark:text-stone-200 text-xs leading-relaxed">
      <div className="space-y-2">
        <h1 className="font-serif text-3xl font-bold text-stone-900 dark:text-stone-100">
          Terms & Conditions
        </h1>
        <p className="text-stone-500">Effective Date: November 2026</p>
      </div>

      <div className="p-8 rounded-3xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 space-y-6">
        <section className="space-y-2">
          <h2 className="font-serif text-base font-bold text-amber-700 dark:text-amber-400">1. Acceptance of Terms</h2>
          <p>
            By accessing or using the SANATANA DHARMA platform, you agree to comply with and be bound by these Terms of Service.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-serif text-base font-bold text-amber-700 dark:text-amber-400">2. Sacred Content Respect & Integrity</h2>
          <p>
            Users agree not to scrape, alter, deface, or maliciously redistribute canonical Sanskrit texts or verified translations in a manner that misrepresents their historical recensions or academic attribution.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-serif text-base font-bold text-amber-700 dark:text-amber-400">3. Premium Subscriptions & Cancellations</h2>
          <p>
            Pro memberships are billed either monthly or annually. Users may cancel renewal at any time directly through their study dashboard with zero penalties.
          </p>
        </section>
      </div>
    </div>
  );
}
