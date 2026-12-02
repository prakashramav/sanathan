'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useOptionalReader } from '@/context/ReaderContext';
import { 
  BookOpen, 
  Search, 
  Sun, 
  Moon, 
  User as UserIcon, 
  Menu, 
  X, 
  Sparkles,
  Shield,
  Layers,
  Award
} from 'lucide-react';
import ScriptureAssistantDrawer from '@/components/ai/ScriptureAssistantDrawer';
import { hasEditorialAccess } from '@/utils/adminHelpers';

export default function Navbar() {
  const { user, logout, isPremium, isAdmin } = useAuth();
  const reader = useOptionalReader();
  const canAccessCms = isAdmin || hasEditorialAccess(user);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isDark, setIsDark] = useState(false);
  const [isAiOpen, setIsAiOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const handleLogout = async () => {
    setIsAiOpen(false);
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
    if (searchQuery.trim()) {
      window.location.href = `/search?q=${encodeURIComponent(searchQuery.trim())}`;
    }
  };

  return (
    <nav className="sticky top-0 z-50 bg-[#FDFBF7]/90 dark:bg-[#121110]/90 backdrop-blur-md border-b border-[#E7E5E4] dark:border-[#292524] transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-20">
          
          {/* Brand Logo */}
          <Link href="/" className="flex items-center space-x-3 group">
            <div className="w-11 h-11 rounded-full bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center text-white shadow-md shadow-orange-500/20 group-hover:scale-105 transition-transform">
              <span className="font-sanskrit text-2xl font-bold">ॐ</span>
            </div>
            <div>
              <span className="font-serif tracking-wider font-bold text-xl sm:text-2xl text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                SANATANA DHARMA
              </span>
              <p className="text-[11px] text-amber-700 dark:text-amber-400 font-medium tracking-wide">
                DIGITAL SCRIPTURE LIBRARY
              </p>
            </div>
          </Link>

          {/* Search Bar (Desktop — authenticated only) */}
          {user && (
            <div className="hidden md:flex flex-1 max-w-md mx-8">
              <form onSubmit={handleSearchSubmit} className="relative w-full">
                <input
                  type="text"
                  placeholder="Search Sanskrit verses, IAST, or keywords..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 text-sm rounded-full bg-[#F5EFEB] dark:bg-[#1C1A18] border border-stone-200 dark:border-stone-800 text-stone-900 dark:text-stone-100 placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                />
                <Search className="w-4 h-4 text-stone-500 absolute left-3.5 top-2.5" />
              </form>
            </div>
          )}

          {/* Navigation Links (Authenticated only) */}
          {user && (
            <div className="hidden lg:flex items-center space-x-6 text-sm font-medium text-stone-700 dark:text-stone-300">
              <Link href="/scriptures" className="hover:text-amber-600 dark:hover:text-amber-400 flex items-center gap-1">
                <BookOpen className="w-4 h-4 text-amber-600" />
                Library
              </Link>
              <Link href="/daily-shloka" className="hover:text-amber-600 dark:hover:text-amber-400 flex items-center gap-1">
                <Sparkles className="w-4 h-4 text-amber-600" />
                Daily Shloka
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

          {/* Right Action Icons & Auth */}
          <div className="hidden sm:flex items-center space-x-4">
            {user && (
              <button
                onClick={() => setIsAiOpen(true)}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-amber-600 to-orange-600 text-white text-xs font-semibold shadow-sm hover:shadow-md hover:scale-105 transition-all"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Dharma AI</span>
              </button>
            )}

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

          {/* Mobile menu button */}
          <div className="flex sm:hidden items-center space-x-2">
            <button
              onClick={toggleTheme}
              className="p-2 text-stone-600 dark:text-stone-400"
            >
              {isDark ? <Sun className="w-5 h-5 text-amber-400" /> : <Moon className="w-5 h-5" />}
            </button>
            <button
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              className="p-2 text-stone-700 dark:text-stone-300"
            >
              {isMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Drawer */}
      {isMenuOpen && (
        <div className="sm:hidden px-4 pt-2 pb-6 bg-[#FDFBF7] dark:bg-[#121110] border-b border-stone-200 dark:border-stone-800 space-y-3">
          {user && (
            <form onSubmit={handleSearchSubmit} className="relative w-full pb-2">
              <input
                type="text"
                placeholder="Search scriptures, IAST, or keywords..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700"
              />
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
            </form>
          )}
          <div className="flex flex-col space-y-2 text-sm font-medium">
            {user && (
              <>
                <button
                  onClick={() => {
                    setIsMenuOpen(false);
                    setIsAiOpen(true);
                  }}
                  className="py-2 flex items-center gap-2 text-amber-600 font-bold"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Ask Dharma AI Assistant</span>
                </button>
                <Link href="/scriptures" onClick={() => setIsMenuOpen(false)} className="py-2 text-stone-800 dark:text-stone-200">
                  Scripture Library
                </Link>
                <Link href="/daily-shloka" onClick={() => setIsMenuOpen(false)} className="py-2 text-stone-800 dark:text-stone-200">
                  Daily Shloka
                </Link>
                <Link href="/pricing" onClick={() => setIsMenuOpen(false)} className="py-2 text-stone-800 dark:text-stone-200">
                  Membership & Pricing
                </Link>
                <Link href="/about" onClick={() => setIsMenuOpen(false)} className="py-2 text-stone-800 dark:text-stone-200">
                  About Us
                </Link>
              </>
            )}
            {user ? (
              <div className="pt-2 border-t border-stone-200 dark:border-stone-800 flex flex-col space-y-2">
                <Link href="/dashboard" onClick={() => setIsMenuOpen(false)} className="text-amber-600 font-semibold">
                  My Dashboard ({user.name})
                </Link>
                {canAccessCms && (
                  <Link href="/admin" onClick={() => setIsMenuOpen(false)} className="text-stone-600">
                    Admin CMS
                  </Link>
                )}
                <button onClick={handleLogout} className="text-left text-red-600">
                  Logout
                </button>
              </div>
            ) : (
              <div className="pt-3 border-t border-stone-200 dark:border-stone-800 flex space-x-3">
                <Link href="/auth/login" onClick={() => setIsMenuOpen(false)} className="flex-1 text-center py-2 bg-stone-100 rounded-lg">
                  Sign In
                </Link>
                <Link href="/auth/register" onClick={() => setIsMenuOpen(false)} className="flex-1 text-center py-2 bg-amber-600 text-white rounded-lg">
                  Register
                </Link>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Scripture Assistant AI Drawer (Authenticated only) */}
      {user && <ScriptureAssistantDrawer isOpen={isAiOpen} onClose={() => setIsAiOpen(false)} />}
    </nav>
  );
}
