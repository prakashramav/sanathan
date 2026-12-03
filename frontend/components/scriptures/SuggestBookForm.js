'use client';

import React, { useState } from 'react';
import { BookPlus, CheckCircle2, AlertCircle, Loader2, Send } from 'lucide-react';
import { api, extractApiError } from '@/services/api';
import { useOptionalReader } from '@/context/ReaderContext';
import { INDIAN_LANGUAGE_OPTIONS } from '@/utils/indicScriptConverter';

const CATEGORY_OPTIONS = [
  'Upanishad',
  'Itihasa / Epic',
  'Purana',
  'Darshana / Philosophy',
  'Stotra / Hymns',
  'Veda / Agama',
  'Dharma Shastra',
  'Sacred Scripture',
];

export default function SuggestBookForm({ onSubmitted = null, compact = false }) {
  const reader = useOptionalReader();
  const authUser = reader?.authUser || null;

  const [bookTitle, setBookTitle] = useState('');
  const [authorOrTradition, setAuthorOrTradition] = useState('');
  const [category, setCategory] = useState('Upanishad');
  const [preferredLanguage, setPreferredLanguage] = useState(
    authUser?.preferences?.preferredLanguage || 'te'
  );
  const [sourceLinkOrEdition, setSourceLinkOrEdition] = useState('');
  const [reason, setReason] = useState('');
  const [submitterName, setSubmitterName] = useState('');
  const [submitterEmail, setSubmitterEmail] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (bookTitle.trim().length < 2) {
      setError('Please enter the book or scripture title (at least 2 characters).');
      return;
    }

    setSubmitting(true);
    setError('');
    setSuccessMsg('');

    const payload = {
      bookTitle: bookTitle.trim(),
      authorOrTradition: authorOrTradition.trim(),
      category,
      preferredLanguage,
      sourceLinkOrEdition: sourceLinkOrEdition.trim(),
      reason: reason.trim(),
      ...(!authUser
        ? {
            submitterName: submitterName.trim() || 'Guest Reader',
            submitterEmail: submitterEmail.trim(),
          }
        : {}),
    };

    const res = await api.post('/suggestions', payload);
    if (res.success && res.data?.suggestion) {
      setSuccessMsg(
        `Thank you! "${res.data.suggestion.bookTitle}" has been queued for the Admin & Editorial team.`
      );
      setBookTitle('');
      setAuthorOrTradition('');
      setSourceLinkOrEdition('');
      setReason('');
      onSubmitted?.(res.data.suggestion);
    } else {
      setError(extractApiError(res, 'Could not submit your book suggestion. Please try again.'));
    }
    setSubmitting(false);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={`bg-white dark:bg-[#1A1816] border border-stone-200 dark:border-stone-800 rounded-2xl ${
        compact ? 'p-5' : 'p-6 sm:p-8'
      } shadow-card space-y-4 text-xs`}
    >
      <div className="flex items-start gap-2.5">
        <BookPlus className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
        <div>
          <h3 className="font-serif text-lg font-bold text-stone-900 dark:text-stone-100">
            Suggest a Scripture or Sacred Book
          </h3>
          <p className="text-stone-500 dark:text-stone-400">
            Request missing scriptures, regional commentaries, or translations for the Admin &amp; Editorial review queue.
          </p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="suggest-book-title" className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
            Book / Scripture Title *
          </label>
          <input
            id="suggest-book-title"
            type="text"
            required
            maxLength={160}
            value={bookTitle}
            onChange={(e) => setBookTitle(e.target.value)}
            placeholder="e.g. Srimad Bhagavatam, Vivekachudamani"
            className="w-full p-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900"
          />
        </div>

        <div>
          <label htmlFor="suggest-author" className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
            Rishi / Author / Tradition
          </label>
          <input
            id="suggest-author"
            type="text"
            maxLength={140}
            value={authorOrTradition}
            onChange={(e) => setAuthorOrTradition(e.target.value)}
            placeholder="e.g. Adi Shankaracharya, Advaita"
            className="w-full p-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="suggest-category" className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
            Category
          </label>
          <select
            id="suggest-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full p-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900"
          >
            {CATEGORY_OPTIONS.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="suggest-language" className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
            Preferred Translation Language
          </label>
          <select
            id="suggest-language"
            value={preferredLanguage}
            onChange={(e) => setPreferredLanguage(e.target.value)}
            className="w-full p-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900"
          >
            {INDIAN_LANGUAGE_OPTIONS.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.name} ({lang.nativeName})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label htmlFor="suggest-source" className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
          Known Public-Domain Edition or Reference Link (optional)
        </label>
        <input
          id="suggest-source"
          type="text"
          maxLength={300}
          value={sourceLinkOrEdition}
          onChange={(e) => setSourceLinkOrEdition(e.target.value)}
          placeholder="e.g. Archive.org / Gita Press / Wikisource URL"
          className="w-full p-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900"
        />
      </div>

      {!authUser && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="suggest-name" className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
              Your Name
            </label>
            <input
              id="suggest-name"
              type="text"
              maxLength={120}
              value={submitterName}
              onChange={(e) => setSubmitterName(e.target.value)}
              placeholder="Optional name"
              className="w-full p-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900"
            />
          </div>
          <div>
            <label htmlFor="suggest-email" className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
              Email (optional)
            </label>
            <input
              id="suggest-email"
              type="email"
              maxLength={160}
              value={submitterEmail}
              onChange={(e) => setSubmitterEmail(e.target.value)}
              placeholder="reader@example.com"
              className="w-full p-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900"
            />
          </div>
        </div>
      )}

      <div>
        <label htmlFor="suggest-reason" className="block font-semibold text-stone-700 dark:text-stone-300 mb-1">
          Notes for Admin / Why This Book Helps Readers
        </label>
        <textarea
          id="suggest-reason"
          rows={compact ? 2 : 3}
          maxLength={1500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Mention chapters, specific bhashya/commentary, or study need..."
          className="w-full p-2.5 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900"
        />
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50"
      >
        {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        <span>{submitting ? 'Submitting Suggestion...' : 'Submit Book Suggestion'}</span>
      </button>
    </form>
  );
}
