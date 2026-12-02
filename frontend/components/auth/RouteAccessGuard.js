'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Loader2, Lock, LogIn } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { isPublicGuestRoute } from '@/utils/authHelpers';

/**
 * Restricts unauthenticated visitors to public landing/auth pages and redirects
 * all scripture, search, AI, and study routes to Sign In until authenticated.
 */
export default function RouteAccessGuard({ children }) {
  const pathname = usePathname() || '/';
  const router = useRouter();
  const { user, loading } = useAuth();
  const isPublic = isPublicGuestRoute(pathname);

  useEffect(() => {
    if (isPublic || loading || user) return;
    const search = typeof window !== 'undefined' ? window.location.search : '';
    const nextTarget = `${pathname}${search || ''}`;
    router.replace(`/auth/login?next=${encodeURIComponent(nextTarget)}`);
  }, [isPublic, loading, user, pathname, router]);

  if (isPublic) {
    return children;
  }

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-24 flex flex-col items-center justify-center text-stone-500 space-y-3">
        <Loader2 className="w-7 h-7 animate-spin text-amber-600" />
        <p className="text-xs font-medium">Verifying your session...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20">
        <div className="bg-white dark:bg-[#1A1816] rounded-3xl border border-stone-200 dark:border-stone-800 p-8 sm:p-10 text-center shadow-card space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="font-serif text-2xl font-bold text-stone-900 dark:text-stone-100">
              Sign In Required
            </h1>
            <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400">
              Please sign in with your account to explore sacred scriptures, chapters, search, and AI translations.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <Link
              href="/auth/login"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition-colors"
            >
              <LogIn className="w-4 h-4" />
              <span>Sign In</span>
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 text-xs font-semibold hover:bg-stone-200 transition-colors"
            >
              <span>Back to Landing Page</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return children;
}
