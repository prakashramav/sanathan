'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';

const ReaderContext = createContext(null);

export function ReaderProvider({ children }) {
  // Languages to display: 'en' (English), 'te' (Telugu), 'hi' (Hindi), 'sa' (Sanskrit Anvaya)
  const [selectedLanguages, setSelectedLanguages] = useState(['en', 'te', 'hi']);
  // Primary script for original text: 'devanagari', 'iast', 'telugu'
  const [scriptMode, setScriptMode] = useState('devanagari');
  // View mode: 'side-by-side' or 'stacked'
  const [viewMode, setViewMode] = useState('stacked');
  // Font scaling: 16 to 28
  const [fontSize, setFontSize] = useState(19);
  // Line spacing: 1.6 to 2.4
  const [lineHeight, setLineHeight] = useState(1.9);
  // Show IAST transliteration under Devanagari
  const [showTransliteration, setShowTransliteration] = useState(true);
  // Currently playing audio tracking
  const [currentAudio, setCurrentAudio] = useState(null);

  useEffect(() => {
    const saved = localStorage.getItem('sanatana_reader_prefs');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed.selectedLanguages) setSelectedLanguages(parsed.selectedLanguages);
        if (parsed.scriptMode) setScriptMode(parsed.scriptMode);
        if (parsed.viewMode) setViewMode(parsed.viewMode);
        if (parsed.fontSize) setFontSize(parsed.fontSize);
        if (parsed.lineHeight) setLineHeight(parsed.lineHeight);
        if (parsed.showTransliteration !== undefined) setShowTransliteration(parsed.showTransliteration);
      } catch (e) {
        console.warn('Could not parse reader preferences', e);
      }
    }
  }, []);

  const savePreferences = (newPrefs) => {
    try {
      const merged = {
        selectedLanguages,
        scriptMode,
        viewMode,
        fontSize,
        lineHeight,
        showTransliteration,
        ...newPrefs,
      };
      localStorage.setItem('sanatana_reader_prefs', JSON.stringify(merged));
    } catch (e) {
      console.warn('Could not save reader preferences', e);
    }
  };

  const toggleLanguage = (lang) => {
    setSelectedLanguages((prev) => {
      let updated;
      if (prev.includes(lang)) {
        if (prev.length === 1) return prev; // Keep at least one
        updated = prev.filter((l) => l !== lang);
      } else {
        updated = [...prev, lang];
      }
      savePreferences({ selectedLanguages: updated });
      return updated;
    });
  };

  const updateFontSize = (delta) => {
    setFontSize((prev) => {
      const next = Math.max(14, Math.min(32, prev + delta));
      savePreferences({ fontSize: next });
      return next;
    });
  };

  return (
    <ReaderContext.Provider
      value={{
        selectedLanguages,
        toggleLanguage,
        scriptMode,
        setScriptMode: (s) => {
          setScriptMode(s);
          savePreferences({ scriptMode: s });
        },
        viewMode,
        setViewMode: (v) => {
          setViewMode(v);
          savePreferences({ viewMode: v });
        },
        fontSize,
        updateFontSize,
        lineHeight,
        setLineHeight: (h) => {
          setLineHeight(h);
          savePreferences({ lineHeight: h });
        },
        showTransliteration,
        setShowTransliteration: (t) => {
          setShowTransliteration(t);
          savePreferences({ showTransliteration: t });
        },
        currentAudio,
        setCurrentAudio,
      }}
    >
      {children}
    </ReaderContext.Provider>
  );
}

export function useReader() {
  const context = useContext(ReaderContext);
  if (!context) {
    throw new Error('useReader must be used within a ReaderProvider');
  }
  return context;
}
