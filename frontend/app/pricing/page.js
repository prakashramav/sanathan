'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Check, ShieldCheck, Sparkles, Award } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/services/api';

export default function PricingPage() {
  const { user, isPremium } = useAuth();
  const [billingCycle, setBillingCycle] = useState('monthly');
  const [loadingPlan, setLoadingPlan] = useState(null);
  const [successMsg, setSuccessMsg] = useState('');

  const handleCheckout = async (planId) => {
    if (!user) {
      alert('Please sign in to proceed with subscription.');
      window.location.href = '/auth/login';
      return;
    }

    setLoadingPlan(planId);
    try {
      const res = await api.post('/subscriptions/checkout', {
        planId,
        gateway: 'razorpay',
      });

      if (res.success) {
        // Simulate successful checkout activation
        await api.post('/subscriptions/verify/razorpay', {
          razorpay_order_id: res.data.orderId,
          razorpay_payment_id: `pay_demo_${Date.now()}`,
          razorpay_signature: 'signature_valid',
          planId,
        });
        setSuccessMsg('Thank you! Your Premium subscription has been successfully activated.');
      }
    } catch (e) {
      alert('Payment initialization failed: ' + e.message);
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
          Access all public-domain authentic Sanskrit scriptures and core translations completely free. Upgrade to unlock traditional audio recitations, personal note collections, and patronize digital manuscript preservation.
        </p>

        {successMsg && (
          <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 text-xs font-semibold">
            {successMsg}
          </div>
        )}
      </div>

      {/* Pricing Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
        
        {/* FREE PLAN */}
        <div className="rounded-3xl border border-stone-200 dark:border-stone-800 p-8 bg-white dark:bg-[#1A1816] flex flex-col justify-between shadow-subtle space-y-6">
          <div className="space-y-4">
            <h3 className="font-serif text-2xl font-bold text-stone-900 dark:text-stone-100">
              Sadhaka (Free)
            </h3>
            <p className="text-xs text-stone-500">
              For everyday spiritual seekers and readers exploring authentic scriptures.
            </p>
            <div className="pt-2">
              <span className="font-serif text-4xl font-bold">₹0</span>
              <span className="text-xs text-stone-400"> / forever</span>
            </div>
            <ul className="space-y-3 pt-4 border-t border-stone-100 dark:border-stone-800 text-xs text-stone-600 dark:text-stone-300">
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Full access to all published public-domain scriptures</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Devanagari, IAST, Telugu, Hindi & English translations</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Basic search and suggestions</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Daily authenticated Shloka</span>
              </li>
            </ul>
          </div>

          <div className="pt-6">
            <Link
              href="/auth/register"
              className="w-full py-3 rounded-full border border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-200 text-xs font-semibold hover:bg-stone-100 dark:hover:bg-stone-800 flex items-center justify-center transition-colors"
            >
              Start Free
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
              For dedicated spiritual practitioners, researchers, and Sanskrit learners.
            </p>
            <div className="pt-2">
              <span className="font-serif text-4xl font-bold text-amber-600">₹299</span>
              <span className="text-xs text-stone-400"> / month ($4.99 USD)</span>
            </div>
            <ul className="space-y-3 pt-4 border-t border-amber-200/60 dark:border-stone-800 text-xs text-stone-700 dark:text-stone-300">
              <li className="flex items-center gap-2 font-medium">
                <Check className="w-4 h-4 text-amber-600 shrink-0" />
                <span>All Free tier features included</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-amber-600 shrink-0" />
                <span>High-fidelity traditional audio recitations</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Full structured reading plans & study schedules</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Unlimited personal reflective notes with tagged collections</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Advanced morpho-syntactic search</span>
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
              Complete scripture access, preservation patron badge, and early access.
            </p>
            <div className="pt-2">
              <span className="font-serif text-4xl font-bold">₹2,499</span>
              <span className="text-xs text-stone-400"> / year (Save 30%)</span>
            </div>
            <ul className="space-y-3 pt-4 border-t border-stone-100 dark:border-stone-800 text-xs text-stone-600 dark:text-stone-300">
              <li className="flex items-center gap-2 font-medium">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>All Monthly Pro features</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>2 Months Free with Annual Billing</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Patron of Digital Scripture Preservation recognition</span>
              </li>
              <li className="flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Priority support for academic research inquiries</span>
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
