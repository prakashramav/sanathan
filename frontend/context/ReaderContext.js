'use client';

import React, { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useAuth } from '@/context/AuthContext';
import {
  applyPassageReadChange,
  loadLocalReadState,
  mergeServerProgressIntoReadState,
  saveLocalReadState,
} from '@/utils/readingProgress';

const ReaderContext = createContext(null);
const AI_CACHE_STORAGE_KEY = 'sanatana_ai_trans_cache';
const AI_CACHE_MAX_ENTRIES = 250;

function persistAiTranslationsCache(cacheObj) {
  try {
    const entries = Object.entries(cacheObj || {});
    const trimmed =
      entries.length > AI_CACHE_MAX_ENTRIES
        ? Object.fromEntries(entries.slice(entries.length - AI_CACHE_MAX_ENTRIES))
        : cacheObj;
    localStorage.setItem(AI_CACHE_STORAGE_KEY, JSON.stringify(trimmed));
  } catch (e) {
    // Ignore storage quota errors gracefully
  }
}

export function ReaderProvider({ children }) {
  const { user } = useAuth();
  const lastProfilePrefKeyRef = useRef('');
  // Primary script for original text: all Indian Indic scripts + IAST
  const [scriptMode, setScriptMode] = useState('devanagari');
  // Optional AI translation target Indian language code (e.g. 'ta', 'kn', 'ml', 'bn', ...)
  const [aiTargetLanguage, setAiTargetLanguage] = useState('');
  // Shared in-memory cache for AI translations keyed by "<passageId>:<lang>"
  const [aiTranslations, setAiTranslations] = useState({});
  // Language code currently being prefetched in bulk by ChapterReaderPage
  const [batchTranslatingLang, setBatchTranslatingLang] = useState('');
  // View mode: 'side-by-side' or 'stacked'
  const [viewMode, setViewMode] = useState('stacked');
  // Font scaling: 16 to 28
  const [fontSize, setFontSize] = useState(19);
  // Line spacing: 1.6 to 2.4
  const [lineHeight, setLineHeight] = useState(1.9);
  // Currently playing audio / speech queue tracking
  const [currentAudio, setCurrentAudio] = useState(null);
  // Local-first read tracking (hydrated after mount to preserve clean SSR hydration)
  const [readState, setReadState] = useState({ passages: [], chaptersBySlug: {} });

  useEffect(() => {
    const saved = localStorage.getItem('sanatana_reader_prefs');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed.scriptMode) setScriptMode(parsed.scriptMode);
        if (parsed.aiTargetLanguage !== undefined) setAiTargetLanguage(parsed.aiTargetLanguage);
        if (parsed.viewMode) setViewMode(parsed.viewMode);
        if (parsed.fontSize) setFontSize(parsed.fontSize);
        if (parsed.lineHeight) setLineHeight(parsed.lineHeight);
      } catch (e) {
        console.warn('Could not parse reader preferences', e);
      }
    }
    try {
      const savedCache = localStorage.getItem(AI_CACHE_STORAGE_KEY);
      if (savedCache) {
        const parsedCache = JSON.parse(savedCache);
        if (parsedCache && typeof parsedCache === 'object') {
          setAiTranslations(parsedCache);
        }
      }
    } catch (e) {
      console.warn('Could not parse cached AI translations', e);
    }
  }, []);

  // Automatically align reader translation language & script with logged-in user profile preferences
  useEffect(() => {
    if (!user) {
      lastProfilePrefKeyRef.current = '';
      return;
    }
    const prefLang = user.preferences?.preferredLanguage || '';
    const prefScript = user.preferences?.scriptPreference || '';
    const profileKey = `${user._id || user.id || user.email}:${prefLang}:${prefScript}`;
    if (profileKey === lastProfilePrefKeyRef.current) return;
    lastProfilePrefKeyRef.current = profileKey;

    const updates = {};
    if (prefLang) {
      setAiTargetLanguage(prefLang);
      updates.aiTargetLanguage = prefLang;
    }
    if (prefScript) {
      setScriptMode(prefScript);
      updates.scriptMode = prefScript;
    }
    if (Object.keys(updates).length > 0) {
      savePreferences(updates);
    }
  }, [user]);

  useEffect(() => {
    setReadState(loadLocalReadState(user?._id || user?.id || null));
  }, [user?._id, user?.id]);

  const readPassageSet = useMemo(() => new Set(readState.passages || []), [readState.passages]);

  const isPassageRead = useCallback(
    (passageId) => Boolean(passageId && readPassageSet.has(String(passageId))),
    [readPassageSet]
  );

  const isChapterRead = useCallback(
    (slug, chapterNumber) =>
      Boolean(
        slug &&
          Number(chapterNumber) > 0 &&
          (readState.chaptersBySlug?.[slug] || []).includes(Number(chapterNumber))
      ),
    [readState.chaptersBySlug]
  );

  const setPassagesReadState = useCallback(
    (passageIds, options = {}) => {
      const uid = user?._id || user?.id || null;
      setReadState((prev) => {
        const next = applyPassageReadChange(prev, passageIds, options);
        saveLocalReadState(uid, next);
        return next;
      });
    },
    [user?._id, user?.id]
  );

  const hydrateServerReadState = useCallback(
    (progressList, slug = null, chaptersList = []) => {
      const uid = user?._id || user?.id || null;
      setReadState((prev) => {
        const next = mergeServerProgressIntoReadState(prev, progressList, slug, chaptersList);
        saveLocalReadState(uid, next);
        return next;
      });
    },
    [user?._id, user?.id]
  );

  const savePreferences = (newPrefs) => {
    try {
      const merged = {
        scriptMode,
        aiTargetLanguage,
        viewMode,
        fontSize,
        lineHeight,
        ...newPrefs,
      };
      localStorage.setItem('sanatana_reader_prefs', JSON.stringify(merged));
    } catch (e) {
      console.warn('Could not save reader preferences', e);
    }
  };

  const cacheAiTranslation = useCallback((passageKey, langCode, translationObj) => {
    if (!passageKey || !langCode || !translationObj) return;
    setAiTranslations((prev) => {
      const next = {
        ...prev,
        [`${passageKey}:${langCode}`]: translationObj,
      };
      persistAiTranslationsCache(next);
      return next;
    });
  }, []);

  const cacheAiTranslationsBatch = useCallback((langCode, items) => {
    if (!langCode || !Array.isArray(items) || items.length === 0) return;
    setAiTranslations((prev) => {
      const next = { ...prev };
      for (const item of items) {
        const keyId = item?.passageId || item?.displayReference;
        if (keyId && item?.translatedText) {
          next[`${keyId}:${langCode}`] = item;
        }
      }
      persistAiTranslationsCache(next);
      return next;
    });
  }, []);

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
        scriptMode,
        setScriptMode: (s) => {
          setScriptMode(s);
          savePreferences({ scriptMode: s });
        },
        aiTargetLanguage,
        setAiTargetLanguage: (lang) => {
          setAiTargetLanguage(lang);
          savePreferences({ aiTargetLanguage: lang });
        },
        aiTranslations,
        cacheAiTranslation,
        cacheAiTranslationsBatch,
        batchTranslatingLang,
        setBatchTranslatingLang,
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
        currentAudio,
        setCurrentAudio,
        authUser: user || null,
        readState,
        isPassageRead,
        isChapterRead,
        setPassagesReadState,
        hydrateServerReadState,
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

export function useOptionalReader() {
  return useContext(ReaderContext);
}
