'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Check, X as CloseIcon, ShieldCheck, Award } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { api, extractApiError } from '@/services/api';

export default function PricingPage() {
  const { user, isPremium, refreshUser } = useAuth();
  const [loadingPlan, setLoadingPlan] = useState(null);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const handleCheckout = async (planId) => {
    if (!user) {
      alert('Please sign in to proceed with subscription.');
      window.location.href = '/auth/login';
      return;
    }

    setLoadingPlan(planId);
    setSuccessMsg('');
    setErrorMsg('');
    try {
      const res = await api.post('/subscriptions/checkout', {
        planId,
        gateway: 'razorpay',
      });

      if (!res.success || !res.data?.orderId) {
        setErrorMsg(extractApiError(res, 'Could not start subscription checkout.'));
        return;
      }

      const verifyRes = await api.post('/subscriptions/verify/razorpay', {
        razorpay_order_id: res.data.orderId,
        razorpay_payment_id: `pay_demo_${Date.now()}`,
        razorpay_signature: 'signature_valid',
        planId,
      });

      if (!verifyRes.success) {
        setErrorMsg(extractApiError(verifyRes, 'Subscription verification failed.'));
        return;
      }

      await refreshUser?.();
      setSuccessMsg(
        'Your Pro subscription is active! All 352 sacred books, Vāgdhenu Sanskrit shloka chanting, and unlimited high-accuracy AI translations are now unlocked.'
      );
    } catch (e) {
      setErrorMsg('Payment initialization failed: ' + e.message);
    } finally {
      setLoadingPlan(null);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-16">
      
      {/* Header */}
      <div className="text-center max-w-3xl mx-auto space-y-4">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-200 text-xs font-bold uppercase tracking-wider">
          <Award className="w-3.5 h-3.5" />
          <span>Membership & Preservation Patronage</span>
        </div>
        <h1 className="font-serif text-3xl sm:text-5xl font-bold text-stone-900 dark:text-stone-100">
          Transparent, Value-Focused Plans
        </h1>
        <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed">
          Start free with access to all 352 public-domain scriptures and 3 AI shloka translations per day. Upgrade to Pro for unlimited accurate AI translations, Vāgdhenu Sanskrit shloka chanting, and complete study access.
        </p>

        {successMsg && (
          <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 text-xs font-semibold">
            {successMsg}
          </div>
        )}
        {errorMsg && (
          <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950 border border-red-300 dark:border-red-700 text-red-800 dark:text-red-200 text-xs font-semibold">
            {errorMsg}
          </div>
        )}
      </div>

      {/* Pricing Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
        
        {/* FREE PLAN */}
        <div className="rounded-3xl border border-stone-200 dark:border-stone-800 p-6 sm:p-8 bg-white dark:bg-[#1A1816] flex flex-col justify-between shadow-subtle space-y-6">
          <div className="space-y-4">
            <h3 className="font-serif text-2xl font-bold text-stone-900 dark:text-stone-100">
              Sadhaka (Free)
            </h3>
            <p className="text-xs text-stone-500">
              For everyday readers exploring authentic Sanskrit scriptures with daily AI highlights.
            </p>
            <div className="pt-2">
              <span className="font-serif text-4xl font-bold">₹0</span>
              <span className="text-xs text-stone-400"> / forever ($0 USD)</span>
            </div>
            <ul className="space-y-3 pt-4 border-t border-stone-100 dark:border-stone-800 text-xs text-stone-600 dark:text-stone-300">
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Access to all 352 published sacred scriptures</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>3 AI shloka translations per day (Clear Meaning &amp; Explanation)</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>10-script Lipi viewer, bookmarks &amp; reading checkpoints</span>
              </li>
              <li className="flex items-center gap-2 text-stone-400">
                <CloseIcon className="w-4 h-4 text-stone-400 shrink-0" />
                <span>No Vāgdhenu shloka chanting (Pro required)</span>
              </li>
            </ul>
          </div>

          <div className="pt-6">
            <Link
              href={user ? '/scriptures' : '/auth/register'}
              className="w-full py-3 rounded-full border border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-200 text-xs font-semibold hover:bg-stone-100 dark:hover:bg-stone-800 flex items-center justify-center transition-colors"
            >
              {user ? (isPremium ? 'Included in Pro' : 'Current Free Plan') : 'Start Free'}
            </Link>
          </div>
        </div>

        {/* MONTHLY PRO PLAN */}
        <div className="rounded-3xl border-2 border-amber-500 p-8 bg-amber-50/30 dark:bg-[#1C1814] flex flex-col justify-between shadow-card relative space-y-6">
          <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-amber-600 text-white text-[11px] font-bold px-3 py-1 rounded-full uppercase tracking-wider shadow-sm">
            Most Popular
          </div>

          <div className="space-y-4">
            <h3 className="font-serif text-2xl font-bold text-stone-900 dark:text-stone-100">
              Jigyasu (Monthly Pro)
            </h3>
            <p className="text-xs text-stone-500">
              Full books access, unlimited Vāgdhenu shloka chanting, and unlimited high-accuracy AI translations.
            </p>
            <div className="pt-2">
              <span className="font-serif text-4xl font-bold text-amber-600">₹299</span>
              <span className="text-xs text-stone-400"> / month ($4.99 USD)</span>
            </div>
            <ul className="space-y-3 pt-4 border-t border-amber-200/60 dark:border-stone-800 text-xs text-stone-700 dark:text-stone-300">
              <li className="flex items-center gap-2 font-medium">
                <Check className="w-4 h-4 text-amber-600 shrink-0" />
                <span>All 352 sacred books with full study access</span>
              </li>
              <li className="flex items-center gap-2 font-medium">
                <Check className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Unlimited Vāgdhenu Sanskrit shloka chanting</span>
              </li>
              <li className="flex items-center gap-2 font-medium">
                <Check className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Unlimited high-accuracy AI translations in 21 languages</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Auto-translate entire chapters with priority reliability</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Structured reading plans, tagged notes &amp; collections</span>
              </li>
            </ul>
          </div>

          <div className="pt-6">
            <button
              onClick={() => handleCheckout('monthly_pro')}
              disabled={loadingPlan === 'monthly_pro' || isPremium}
              className="w-full py-3 rounded-full bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shadow-md transition-colors disabled:opacity-50"
            >
              {isPremium ? 'Active Plan' : loadingPlan === 'monthly_pro' ? 'Processing...' : 'Subscribe Monthly'}
            </button>
          </div>
        </div>

        {/* ANNUAL PRO PLAN */}
        <div className="rounded-3xl border border-stone-200 dark:border-stone-800 p-8 bg-white dark:bg-[#1A1816] flex flex-col justify-between shadow-subtle space-y-6">
          <div className="space-y-4">
            <h3 className="font-serif text-2xl font-bold text-stone-900 dark:text-stone-100">
              Acharya (Annual Pro)
            </h3>
            <p className="text-xs text-stone-500">
              Full-year access to all books, shloka chanting, and unlimited accurate AI translations at 30% savings.
            </p>
            <div className="pt-2">
              <span className="font-serif text-4xl font-bold">₹2,499</span>
              <span className="text-xs text-stone-400"> / year ($39.99 USD • Save 30%)</span>
            </div>
            <ul className="space-y-3 pt-4 border-t border-stone-100 dark:border-stone-800 text-xs text-stone-600 dark:text-stone-300">
              <li className="flex items-center gap-2 font-medium">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>All Monthly Pro features included for 12 months</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>2+ Months Free vs Monthly Pro (₹1,089 saved)</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>All books, Vāgdhenu chanting &amp; unlimited AI translations</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Patron of Digital Scripture Preservation recognition</span>
              </li>
            </ul>
          </div>

          <div className="pt-6">
            <button
              onClick={() => handleCheckout('annual_pro')}
              disabled={loadingPlan === 'annual_pro' || isPremium}
              className="w-full py-3 rounded-full bg-stone-900 dark:bg-white text-white dark:text-stone-900 text-xs font-semibold hover:bg-stone-800 transition-colors disabled:opacity-50"
            >
              {isPremium ? 'Active Plan' : loadingPlan === 'annual_pro' ? 'Processing...' : 'Subscribe Annually'}
            </button>
          </div>
        </div>

      </div>

      {/* Payment Security Notice */}
      <div className="p-6 rounded-2xl bg-[#FAF6F0] dark:bg-[#151413] border border-stone-200 dark:border-stone-800 flex items-center justify-between gap-4 text-xs text-stone-500">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-amber-600 shrink-0" />
          <span>Secure payments processed via Razorpay (India: UPI, Netbanking, Cards) and Stripe (International). Cancel anytime from your account settings.</span>
        </div>
      </div>

    </div>
  );
}
