'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useOptionalReader } from '@/context/ReaderContext';
import { api } from '@/services/api';
import { 
  BookOpen, 
  Search, 
  Sun, 
  Moon, 
  User as UserIcon, 
  Menu, 
  X, 
  Shield,
  Layers,
  Award
} from 'lucide-react';
import { hasEditorialAccess } from '@/utils/adminHelpers';

export default function Navbar() {
  const router = useRouter();
  const { user, logout, isPremium, isAdmin } = useAuth();
  const reader = useOptionalReader();
  const canAccessCms = isAdmin || hasEditorialAccess(user);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isDark, setIsDark] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const searchBoxRef = useRef(null);

  const activeUserId = user?._id || user?.id || user?.email || '';

  useEffect(() => {
    if (!activeUserId) {
      setSuggestions((prev) => (prev.length > 0 ? [] : prev));
      setShowSuggestions((prev) => (prev ? false : prev));
      return undefined;
    }
    const clean = searchQuery.trim();
    if (clean.length < 2) {
      setSuggestions((prev) => (prev.length > 0 ? [] : prev));
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await api.get(`/search/suggestions?q=${encodeURIComponent(clean)}`, {
          timeoutMs: 5000,
        });
        if (!cancelled && res?.success && Array.isArray(res.data?.suggestions)) {
          setSuggestions(res.data.suggestions);
        }
      } catch {
        // Ignore transient suggestion failures silently
      }
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, activeUserId]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(event.target)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLogout = async () => {
    setIsMenuOpen(false);
    reader?.setCurrentAudio(null);
    await logout();
  };

  const toggleTheme = () => {
    setIsDark(!isDark);
    if (!isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (!user) return;
    const trimmed = searchQuery.trim();
    if (trimmed) {
      setShowSuggestions(false);
      setIsMenuOpen(false);
      router.push(`/search?q=${encodeURIComponent(trimmed)}`);
    }
  };

  return (
    <nav className="sticky top-0 z-50 bg-[#FDFBF7]/90 dark:bg-[#121110]/90 backdrop-blur-md border-b border-[#E7E5E4] dark:border-[#292524] transition-colors">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-2 h-16 sm:h-20">
          
          {/* Brand Logo */}
          <Link href="/" className="flex items-center space-x-2.5 sm:space-x-3 group min-w-0 shrink-0">
            <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center text-white shadow-md shadow-orange-500/20 group-hover:scale-105 transition-transform shrink-0">
              <span className="font-sanskrit text-xl sm:text-2xl font-bold">ॐ</span>
            </div>
            <div className="min-w-0">
              <span className="font-serif tracking-wider font-bold text-base sm:text-xl lg:text-2xl text-stone-900 dark:text-stone-100 flex items-center gap-1.5 whitespace-nowrap">
                SANATANA DHARMA
              </span>
              <p className="text-[10px] sm:text-[11px] text-amber-700 dark:text-amber-400 font-medium tracking-wide truncate">
                DIGITAL SCRIPTURE LIBRARY
              </p>
            </div>
          </Link>

          {/* Search Bar (Tablet md+ & Desktop — authenticated only) */}
          {user && (
            <div ref={searchBoxRef} className="hidden md:flex flex-1 max-w-xs lg:max-w-md mx-3 lg:mx-8 relative">
              <form onSubmit={handleSearchSubmit} className="relative w-full">
                <input
                  type="text"
                  placeholder="Search Sanskrit verses, IAST, or keywords..."
                  value={searchQuery}
                  onFocus={() => setShowSuggestions(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setShowSuggestions(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setShowSuggestions(false);
                  }}
                  className="w-full pl-10 pr-4 py-2 text-sm rounded-full bg-[#F5EFEB] dark:bg-[#1C1A18] border border-stone-200 dark:border-stone-800 text-stone-900 dark:text-stone-100 placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                />
                <Search className="w-4 h-4 text-stone-500 absolute left-3.5 top-2.5" />
              </form>

              {showSuggestions && searchQuery.trim().length >= 2 && (suggestions.length > 0) && (
                <div className="absolute left-0 right-0 top-full mt-2 bg-white dark:bg-[#1C1A18] border border-stone-200 dark:border-stone-800 rounded-2xl shadow-xl overflow-hidden z-50">
                  {suggestions.map((item, idx) => {
                    const href =
                      item.type === 'passage'
                        ? `/scriptures/${item.slug}/chapter/${item.chapterNumber}#verse-${item.passageNumber}`
                        : `/scriptures/${item.slug}`;
                    return (
                      <Link
                        key={`${item.slug}-${item.type}-${idx}`}
                        href={href}
                        onClick={() => setShowSuggestions(false)}
                        className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors border-b border-stone-100 dark:border-stone-800/70 last:border-b-0"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-stone-900 dark:text-stone-100 truncate">
                            {item.label}
                          </p>
                          {item.sanskritTitle && (
                            <p className="font-sanskrit text-[11px] text-amber-700 dark:text-amber-400 truncate">
                              {item.sanskritTitle}
                            </p>
                          )}
                        </div>
                        <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-500 shrink-0">
                          {item.type === 'passage' ? 'Verse' : 'Book'}
                        </span>
                      </Link>
                    );
                  })}
                  <button
                    type="button"
                    onClick={handleSearchSubmit}
                    className="w-full text-left px-4 py-2.5 text-xs font-semibold text-amber-700 dark:text-amber-400 bg-amber-50/50 dark:bg-amber-950/20 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors"
                  >
                    Search all results for &ldquo;{searchQuery.trim()}&rdquo; →
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Navigation Links (Desktop lg+ — tablet uses drawer below lg) */}
          {user && (
            <div className="hidden lg:flex items-center space-x-6 text-sm font-medium text-stone-700 dark:text-stone-300 shrink-0">
              <Link href="/scriptures" className="hover:text-amber-600 dark:hover:text-amber-400 flex items-center gap-1">
                <BookOpen className="w-4 h-4 text-amber-600" />
                Library
              </Link>
              <Link href="/pricing" className="hover:text-amber-600 dark:hover:text-amber-400 flex items-center gap-1">
                <Award className="w-4 h-4 text-amber-600" />
                Membership
              </Link>
              <Link href="/about" className="hover:text-amber-600 dark:hover:text-amber-400">
                About
              </Link>
            </div>
          )}

          {/* Right Action Icons & Auth (Desktop lg+) */}
          <div className="hidden lg:flex items-center space-x-4 shrink-0">

            <button
              onClick={toggleTheme}
              className="p-2 rounded-full text-stone-600 dark:text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-800 transition-colors"
              aria-label="Toggle theme"
            >
              {isDark ? <Sun className="w-5 h-5 text-amber-400" /> : <Moon className="w-5 h-5" />}
            </button>

            {user ? (
              <div className="flex items-center space-x-3">
                <Link
                  href="/dashboard"
                  className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-800 dark:text-stone-200 text-sm font-medium hover:bg-stone-200"
                >
                  <UserIcon className="w-4 h-4 text-amber-600" />
                  <span>{user.name.split(' ')[0]}</span>
                  {isPremium && (
                    <span className="bg-amber-600 text-white text-[10px] px-1.5 py-0.5 rounded-full font-bold">
                      PRO
                    </span>
                  )}
                </Link>
                {canAccessCms && (
                  <Link
                    href="/admin"
                    className="p-1.5 text-xs rounded bg-stone-800 text-amber-300 hover:bg-black flex items-center gap-1"
                  >
                    <Shield className="w-3.5 h-3.5" />
                    CMS
                  </Link>
                )}
                <button
                  onClick={handleLogout}
                  className="text-xs text-stone-500 hover:text-red-600 px-2 py-1"
                >
                  Logout
                </button>
              </div>
            ) : (
              <div className="flex items-center space-x-2">
                <Link
                  href="/auth/login"
                  className="text-sm font-medium text-stone-700 dark:text-stone-300 hover:text-amber-600 px-3 py-1.5"
                >
                  Sign In
                </Link>
                <Link
                  href="/auth/register"
                  className="text-sm font-medium bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-full shadow-sm hover:shadow transition-all"
                >
                  Start Free
                </Link>
              </div>
            )}
          </div>

          {/* Mobile & Tablet menu button (visible < 1024px) */}
          <div className="flex lg:hidden items-center space-x-1.5 sm:space-x-2 shrink-0">
            {user && (
              <Link
                href="/dashboard"
                className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-800 dark:text-stone-200 text-xs font-medium"
              >
                <UserIcon className="w-3.5 h-3.5 text-amber-600" />
                <span>{user.name.split(' ')[0]}</span>
              </Link>
            )}
            <button
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="p-2 rounded-full text-stone-600 dark:text-stone-400 hover:bg-stone-200 dark:hover:bg-stone-800"
            >
              {isDark ? <Sun className="w-5 h-5 text-amber-400" /> : <Moon className="w-5 h-5" />}
            </button>
            <button
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              aria-label="Toggle navigation menu"
              aria-expanded={isMenuOpen}
              className="p-2 rounded-lg text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800"
            >
              {isMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* Responsive Mobile & Tablet Drawer (< 1024px) */}
      {isMenuOpen && (
        <div className="lg:hidden px-4 sm:px-6 pt-3 pb-6 bg-[#FDFBF7] dark:bg-[#121110] border-b border-stone-200 dark:border-stone-800 space-y-3 shadow-md">
          {user && (
            <form onSubmit={handleSearchSubmit} className="md:hidden relative w-full pb-2">
              <input
                type="text"
                placeholder="Search scriptures, IAST, or keywords..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700"
              />
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
            </form>
          )}
          <div className="flex flex-col space-y-1 text-sm font-medium">
            {user && (
              <>
                <Link href="/scriptures" onClick={() => setIsMenuOpen(false)} className="py-2.5 px-2 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-800 dark:text-stone-200">
                  Scripture Library
                </Link>
                <Link href="/pricing" onClick={() => setIsMenuOpen(false)} className="py-2.5 px-2 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-800 dark:text-stone-200">
                  Membership & Pricing
                </Link>
                <Link href="/about" onClick={() => setIsMenuOpen(false)} className="py-2.5 px-2 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-800 dark:text-stone-200">
                  About Us
                </Link>
              </>
            )}
            {user ? (
              <div className="pt-2 mt-1 border-t border-stone-200 dark:border-stone-800 flex flex-col space-y-1">
                <Link href="/dashboard" onClick={() => setIsMenuOpen(false)} className="py-2.5 px-2 rounded-lg text-amber-600 font-semibold hover:bg-amber-50 dark:hover:bg-amber-950/30">
                  My Dashboard ({user.name})
                </Link>
                {canAccessCms && (
                  <Link href="/admin" onClick={() => setIsMenuOpen(false)} className="py-2.5 px-2 rounded-lg text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800">
                    Admin CMS
                  </Link>
                )}
                <button onClick={handleLogout} className="py-2.5 px-2 rounded-lg text-left text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30">
                  Logout
                </button>
              </div>
            ) : (
              <div className="pt-3 border-t border-stone-200 dark:border-stone-800 flex flex-col sm:flex-row gap-2.5">
                <Link href="/auth/login" onClick={() => setIsMenuOpen(false)} className="flex-1 text-center py-2.5 bg-stone-100 dark:bg-stone-800 text-stone-800 dark:text-stone-100 rounded-xl font-medium">
                  Sign In
                </Link>
                <Link href="/auth/register" onClick={() => setIsMenuOpen(false)} className="flex-1 text-center py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-medium">
                  Register
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </nav>
  );
}
