'use client';

import React, { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useAuth } from '@/context/AuthContext';
import {
  applyCheckpointChange,
  applyPassageReadChange,
  clearInMemoryReadStates,
  loadLocalReadState,
  mergeServerProgressIntoReadState,
  saveLocalReadState,
} from '@/utils/readingProgress';
import {
  clearInMemoryReaderCaches,
  getInMemoryAiTranslations,
  getInMemoryReaderPrefs,
  purgeSanatanaLocalStorage,
  setInMemoryAiTranslations,
  setInMemoryReaderPrefs,
} from '@/utils/readerMemoryCache';

const ReaderContext = createContext(null);

function persistAiTranslationsCache(cacheObj) {
  setInMemoryAiTranslations(cacheObj);
}

export function ReaderProvider({ children }) {
  const auth = useAuth() || {};
  const { user, isPremium: authIsPremium, updateAiQuota } = auth;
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
  const [readState, setReadState] = useState({ passages: [], chaptersBySlug: {}, checkpointsBySlug: {} });

  useEffect(() => {
    purgeSanatanaLocalStorage();
    const savedPrefs = getInMemoryReaderPrefs();
    if (savedPrefs.scriptMode) setScriptMode(savedPrefs.scriptMode);
    if (savedPrefs.aiTargetLanguage !== undefined) setAiTargetLanguage(savedPrefs.aiTargetLanguage);
    if (savedPrefs.viewMode) setViewMode(savedPrefs.viewMode);
    if (savedPrefs.fontSize) setFontSize(savedPrefs.fontSize);
    if (savedPrefs.lineHeight) setLineHeight(savedPrefs.lineHeight);

    const savedCache = getInMemoryAiTranslations();
    if (savedCache && Object.keys(savedCache).length > 0) {
      setAiTranslations(savedCache);
    }
  }, []);

  // Automatically align reader translation language & script with logged-in user profile preferences
  useEffect(() => {
    if (!user) {
      if (lastProfilePrefKeyRef.current) {
        lastProfilePrefKeyRef.current = '';
        clearInMemoryReaderCaches();
        clearInMemoryReadStates();
        setAiTranslations({});
      }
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

  const setReadingCheckpoint = useCallback(
    (slug, checkpoint) => {
      if (!slug || !checkpoint) return;
      const uid = user?._id || user?.id || null;
      setReadState((prev) => {
        const next = applyCheckpointChange(prev, slug, checkpoint);
        saveLocalReadState(uid, next);
        return next;
      });
    },
    [user?._id, user?.id]
  );

  const getReadingCheckpoint = useCallback(
    (slug) => (slug ? readState.checkpointsBySlug?.[slug] || null : null),
    [readState.checkpointsBySlug]
  );

  const savePreferences = (newPrefs) => {
    const merged = {
      scriptMode,
      aiTargetLanguage,
      viewMode,
      fontSize,
      lineHeight,
      ...newPrefs,
    };
    setInMemoryReaderPrefs(merged);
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
        isPremium: Boolean(authIsPremium),
        updateAiQuota,
        readState,
        isPassageRead,
        isChapterRead,
        setPassagesReadState,
        setReadingCheckpoint,
        getReadingCheckpoint,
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
