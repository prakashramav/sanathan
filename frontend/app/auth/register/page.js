'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { sanitizeRedirectPath } from '@/utils/authHelpers';
import {
  INDIAN_LANGUAGE_OPTIONS,
  SCRIPT_OPTIONS,
  suggestScriptForLanguage,
} from '@/utils/indicScriptConverter';

export default function RegisterPage() {
  const router = useRouter();
  const { register } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState('te');
  const [scriptPreference, setScriptPreference] = useState('telugu');
  const [scriptManuallyChosen, setScriptManuallyChosen] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [nextPath, setNextPath] = useState('/dashboard');
  const [hasNextParam, setHasNextParam] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const rawNext = new URLSearchParams(window.location.search).get('next');
    if (rawNext) {
      setNextPath(sanitizeRedirectPath(rawNext, '/dashboard'));
      setHasNextParam(true);
    }
  }, []);

  const handleLanguageChange = (nextLang) => {
    setPreferredLanguage(nextLang);
    if (!scriptManuallyChosen) {
      setScriptPreference(suggestScriptForLanguage(nextLang));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    const res = await register(name, email, password, preferredLanguage, scriptPreference);
    setLoading(false);

    if (res.success) {
      router.push(nextPath);
    } else {
      setError(res.message || 'Registration failed');
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-16 space-y-8">
      <div className="text-center space-y-2">
        <div className="w-12 h-12 mx-auto rounded-full bg-amber-500 text-white flex items-center justify-center font-sanskrit text-2xl font-bold shadow-md">
          ॐ
        </div>
        <h1 className="font-serif text-3xl font-bold text-stone-900 dark:text-stone-100">
          Create Free Account
        </h1>
        <p className="text-xs text-stone-500">
          Join the SANATANA DHARMA scripture community
        </p>
      </div>

      <div className="bg-white dark:bg-[#1A1816] p-8 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-card space-y-6">
        {error && (
          <div className="p-3 text-xs bg-red-50 dark:bg-red-950 text-red-600 dark:text-red-300 rounded-xl border border-red-200 dark:border-red-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">
              Full Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Ramesh Sharma"
              className="w-full p-3 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div>
            <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">
              Email Address
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ramesh@example.com"
              className="w-full p-3 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div>
            <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">
              Password (min 6 characters)
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full p-3 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div>
            <label htmlFor="register-language" className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">
              In Which Language Would You Like to Read &amp; Understand Scriptures?
            </label>
            <select
              id="register-language"
              value={preferredLanguage}
              onChange={(e) => handleLanguageChange(e.target.value)}
              className="w-full p-3 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
            >
              {INDIAN_LANGUAGE_OPTIONS.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.name} ({lang.nativeName})
                </option>
              ))}
            </select>
            <p className="text-[11px] text-stone-500 mt-1">
              Shlokas will automatically explain in this language while studying. You can change it anytime in your Profile.
            </p>
          </div>

          <div>
            <label htmlFor="register-script" className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">
              Preferred Shloka Reading Script (Lipi)
            </label>
            <select
              id="register-script"
              value={scriptPreference}
              onChange={(e) => {
                setScriptPreference(e.target.value);
                setScriptManuallyChosen(true);
              }}
              className="w-full p-3 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
            >
              {SCRIPT_OPTIONS.map((script) => (
                <option key={script.id} value={script.id}>
                  {script.label} ({script.nativeName})
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs shadow-md transition-all disabled:opacity-50"
          >
            {loading ? 'Creating Account...' : 'Complete Registration'}
          </button>
        </form>

        <div className="text-center text-xs text-stone-500 pt-2 border-t border-stone-100 dark:border-stone-800">
          Already have an account?{' '}
          <Link
            href={hasNextParam ? `/auth/login?next=${encodeURIComponent(nextPath)}` : '/auth/login'}
            className="text-amber-600 font-semibold hover:underline"
          >
            Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
