'use client';

import React, { useState } from 'react';
import { Mail, Send, CheckCircle } from 'lucide-react';

export default function ContactPage() {
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    setSubmitted(true);
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-10">
      <div className="text-center space-y-3">
        <h1 className="font-serif text-3xl sm:text-5xl font-bold text-stone-900 dark:text-stone-100">
          Contact Editorial & Research
        </h1>
        <p className="text-xs text-stone-500">
          For Sanskrit scholars, institutional collaborations, and reader feedback.
        </p>
      </div>

      <div className="bg-white dark:bg-[#1A1816] p-8 rounded-3xl border border-stone-200 dark:border-stone-800 shadow-card">
        {submitted ? (
          <div className="text-center py-10 space-y-3">
            <CheckCircle className="w-12 h-12 text-emerald-600 mx-auto" />
            <h3 className="font-serif text-xl font-bold">Message Received</h3>
            <p className="text-xs text-stone-500 max-w-sm mx-auto">
              Thank you for reaching out. Our Sanskrit research team will review your inquiry and respond promptly.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">Your Name</label>
                <input
                  type="text"
                  required
                  placeholder="Prof. / Acharya / Name"
                  className="w-full p-3 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
              </div>
              <div>
                <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  placeholder="contact@institution.edu"
                  className="w-full p-3 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900"
                />
              </div>
            </div>

            <div>
              <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">Subject</label>
              <input
                type="text"
                required
                placeholder="Scripture Recension Correction / Academic Query"
                className="w-full p-3 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900"
              />
            </div>

            <div>
              <label className="block text-stone-700 dark:text-stone-300 font-semibold mb-1">Message</label>
              <textarea
                rows="5"
                required
                placeholder="Please include manuscript details or specific verse references..."
                className="w-full p-3 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900"
              />
            </div>

            <button
              type="submit"
              className="px-6 py-3 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-xl flex items-center gap-2 transition-colors shadow-sm"
            >
              <Send className="w-4 h-4" />
              <span>Send Message</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
