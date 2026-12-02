'use client';

import React from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';

export default function Footer() {
  const { user } = useAuth();

  return (
    <footer className="bg-[#FAF6F0] dark:bg-[#151413] border-t border-[#E7E5E4] dark:border-[#292524] text-stone-700 dark:text-stone-300 text-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className={`grid grid-cols-1 ${user ? 'md:grid-cols-4' : 'md:grid-cols-3'} gap-10`}>
          
          {/* Brand Col */}
          <div className="space-y-4 md:col-span-1">
            <div className="flex items-center space-x-2.5">
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center text-white">
                <span className="font-sanskrit text-xl font-bold">ॐ</span>
              </div>
              <span className="font-serif tracking-wider font-bold text-lg text-stone-900 dark:text-stone-100">
                SANATANA DHARMA
              </span>
            </div>
            <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
              Discover the Wisdom. Understand the Scriptures. Preserve the Knowledge.
            </p>
            <p className="text-xs text-stone-500 italic">
              A scholarly, verified digital sanctuary preserving the timeless wisdom of India for the world.
            </p>
          </div>

          {/* Quick Scripture Links (Authenticated only) */}
          {user ? (
            <div>
              <h4 className="text-stone-900 dark:text-stone-100 font-semibold text-xs tracking-wider uppercase mb-4">
                Sacred Collections
              </h4>
              <ul className="space-y-2.5 text-xs text-stone-600 dark:text-stone-400">
                <li>
                  <Link href="/scriptures/bhagavad-gita" className="hover:text-amber-600">
                    Bhagavad Gita (श्रीमद्भगवद्गीता)
                  </Link>
                </li>
                <li>
                  <Link href="/scriptures/isha-upanishad" className="hover:text-amber-600">
                    Isha Upanishad (ईशावास्योपनिषद्)
                  </Link>
                </li>
                <li>
                  <Link href="/scriptures/rigveda-samhita" className="hover:text-amber-600">
                    Rigveda Samhita (ऋग्वेदसंहिता)
                  </Link>
                </li>
                <li>
                  <Link href="/scriptures" className="hover:text-amber-600">
                    Classical Darshanas & Sutras
                  </Link>
                </li>
                <li>
                  <Link href="/daily-shloka" className="hover:text-amber-600">
                    Daily Shloka
                  </Link>
                </li>
              </ul>
            </div>
          ) : (
            <div>
              <h4 className="text-stone-900 dark:text-stone-100 font-semibold text-xs tracking-wider uppercase mb-4">
                Member Access
              </h4>
              <ul className="space-y-2.5 text-xs text-stone-600 dark:text-stone-400">
                <li>
                  <Link href="/" className="hover:text-amber-600">
                    Landing Page
                  </Link>
                </li>
                <li>
                  <Link href="/auth/login" className="hover:text-amber-600">
                    Sign In
                  </Link>
                </li>
                <li>
                  <Link href="/auth/register" className="hover:text-amber-600">
                    Create Free Account
                  </Link>
                </li>
              </ul>
            </div>
          )}

          {/* Multilingual Access */}
          <div>
            <h4 className="text-stone-900 dark:text-stone-100 font-semibold text-xs tracking-wider uppercase mb-4">
              Languages & Scripts
            </h4>
            <ul className="space-y-2 text-xs text-stone-600 dark:text-stone-400">
              <li className="flex items-center gap-1.5">
                <span className="font-sanskrit font-medium text-amber-700 dark:text-amber-400">संस्कृतम्</span> (Devanagari & IAST)
              </li>
              <li className="flex items-center gap-1.5">
                <span className="font-telugu font-medium text-amber-700 dark:text-amber-400">తెలుగు</span> (Telugu Script & Bhashyam)
              </li>
              <li className="flex items-center gap-1.5">
                <span className="font-hindi font-medium text-amber-700 dark:text-amber-400">हिन्दी</span> (Hindi Anuvad & Vyakhya)
              </li>
              <li className="flex items-center gap-1.5">
                <span className="font-sans font-medium text-amber-700 dark:text-amber-400">English</span> (Scholarly Translations)
              </li>
            </ul>
          </div>

          {/* Legal & Authenticity (Authenticated only) */}
          {user && (
            <div>
              <h4 className="text-stone-900 dark:text-stone-100 font-semibold text-xs tracking-wider uppercase mb-4">
                Authenticity & Ethics
              </h4>
              <ul className="space-y-2.5 text-xs text-stone-600 dark:text-stone-400">
                <li>
                  <Link href="/attribution" className="hover:text-amber-600">
                    Content Attribution & Sources
                  </Link>
                </li>
                <li>
                  <Link href="/about" className="hover:text-amber-600">
                    Editorial Committee
                  </Link>
                </li>
                <li>
                  <Link href="/faq" className="hover:text-amber-600">
                    Frequently Asked Questions
                  </Link>
                </li>
                <li>
                  <Link href="/privacy" className="hover:text-amber-600">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link href="/terms" className="hover:text-amber-600">
                    Terms & Conditions
                  </Link>
                </li>
              </ul>
            </div>
          )}

        </div>

        {/* Bottom Bar */}
        <div className="mt-12 pt-6 border-t border-stone-200 dark:border-stone-800 flex flex-col sm:flex-row items-center justify-between text-xs text-stone-500">
          <p>© {new Date().getFullYear()} SANATANA DHARMA. Preserving authentic sacred heritage with reverence.</p>
          <p className="mt-2 sm:mt-0 font-sanskrit text-amber-700 dark:text-amber-400">
            सत्यं वद । धर्मं चर । स्वाध्यायान्मा प्रमदः ॥
          </p>
        </div>
      </div>
    </footer>
  );
}
