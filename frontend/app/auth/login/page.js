'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { sanitizeRedirectPath } from '@/utils/authHelpers';
import { Shield } from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const { login, sessionExpired, clearSessionExpired } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [nextPath, setNextPath] = useState('/dashboard');
  const [redirectRequired, setRedirectRequired] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const rawNext = new URLSearchParams(window.location.search).get('next');
    if (rawNext) {
      setNextPath(sanitizeRedirectPath(rawNext, '/dashboard'));
      setRedirectRequired(true);
    }
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    const res = await login(email, password);
    setLoading(false);

    if (res.success) {
      clearSessionExpired();
      router.push(nextPath);
    } else {
      setError(res.message || 'Invalid credentials');
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-16 space-y-8">
      <div className="text-center space-y-2">
        <div className="w-12 h-12 mx-auto rounded-full bg-amber-500 text-white flex items-center justify-center font-sanskrit text-2xl font-bold shadow-md">
          ॐ
        </div>
        <h1 className="font-serif text-3xl font-bold text-stone-900 dark:text-stone-100">
          Sign In
        </h1>
        <p className="text-xs text-stone-500">
          Continue your study of sacred Indian scriptures
        </p>
      </div>

      <div className="bg-white dark:bg-[#1A1816] p-8 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-card space-y-6">
        {redirectRequired && !sessionExpired && !error && (
          <div className="p-3 text-xs bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 rounded-xl border border-amber-200 dark:border-amber-800">
            Please sign in with your account to explore scriptures, chapters, search, and AI translations.
          </div>
        )}
        {sessionExpired && !error && (
          <div className="p-3 text-xs bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 rounded-xl border border-amber-200 dark:border-amber-800">
            Your session has expired or been signed out. Please sign in again to continue.
          </div>
        )}
        {error && (
          <div className="p-3 text-xs bg-red-50 dark:bg-red-950 text-red-600 dark:text-red-300 rounded-xl border border-red-200 dark:border-red-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">
              Email Address
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="user@sanatana-dharma.org"
              className="w-full p-3 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <div>
            <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">
              Password
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full p-3 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs shadow-md transition-all disabled:opacity-50"
          >
            {loading ? 'Authenticating...' : 'Sign In'}
          </button>
        </form>

        <div className="text-center text-xs text-stone-500 pt-2 border-t border-stone-100 dark:border-stone-800">
          Don&apos;t have an account yet?{' '}
          <Link
            href={redirectRequired ? `/auth/register?next=${encodeURIComponent(nextPath)}` : '/auth/register'}
            className="text-amber-600 font-semibold hover:underline"
          >
            Register Free
          </Link>
        </div>
      </div>
    </div>
  );
}
