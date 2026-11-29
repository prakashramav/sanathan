import React from 'react';

export default function PrivacyPolicyPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-8 text-stone-800 dark:text-stone-200 text-xs leading-relaxed">
      <div className="space-y-2">
        <h1 className="font-serif text-3xl font-bold text-stone-900 dark:text-stone-100">
          Privacy Policy
        </h1>
        <p className="text-stone-500">Effective Date: November 2026</p>
      </div>

      <div className="p-8 rounded-3xl bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 space-y-6">
        <section className="space-y-2">
          <h2 className="font-serif text-base font-bold text-amber-700 dark:text-amber-400">1. Information We Collect</h2>
          <p>
            When registering on SANATANA DHARMA, we collect your name, email address, password hash, and reading preferences (font scaling, preferred translation languages). We never sell or monetize personal user study data.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-serif text-base font-bold text-amber-700 dark:text-amber-400">2. Personal Notes & Bookmarks Privacy</h2>
          <p>
            Your personal reflective study notes and private bookmarks are private by default. They are stored encrypted in our secure databases and are accessible exclusively to your authenticated user account.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-serif text-base font-bold text-amber-700 dark:text-amber-400">3. Cookies & Security</h2>
          <p>
            We use secure HttpOnly session cookies to maintain your login credentials. These cookies prevent cross-site scripting (XSS) access to authentication tokens.
          </p>
        </section>
      </div>
    </div>
  );
}
