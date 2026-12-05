/**
 * Strictly in-memory session storage for reader translations & UI preferences.
 * Avoids writing translated scripture corpus or reading metadata to browser localStorage.
 */

const AI_CACHE_MAX_ENTRIES = 250;
const LEGACY_KEYS = ['sanatana_ai_trans_cache', 'sanatana_reader_prefs', 'sanatana_token', 'sanatana_user'];
const LEGACY_PREFIXES = ['sanatana_read_state:'];

const aiTranslationMemory = new Map();
let sessionReaderPrefs = {};

export function getInMemoryAiTranslations() {
  return Object.fromEntries(aiTranslationMemory.entries());
}

export function setInMemoryAiTranslations(cacheObj = {}) {
  aiTranslationMemory.clear();
  if (!cacheObj || typeof cacheObj !== 'object') return;
  const entries = Object.entries(cacheObj);
  const sliced =
    entries.length > AI_CACHE_MAX_ENTRIES ? entries.slice(entries.length - AI_CACHE_MAX_ENTRIES) : entries;
  for (const [key, val] of sliced) {
    if (key && val) {
      aiTranslationMemory.set(key, val);
    }
  }
}

export function getInMemoryReaderPrefs() {
  return { ...sessionReaderPrefs };
}

export function setInMemoryReaderPrefs(prefs = {}) {
  sessionReaderPrefs = prefs && typeof prefs === 'object' ? { ...prefs } : {};
}

export function clearInMemoryReaderCaches() {
  aiTranslationMemory.clear();
  sessionReaderPrefs = {};
}

export function purgeSanatanaLocalStorage() {
  if (typeof window === 'undefined') return;
  try {
    if (window.localStorage) {
      for (const key of LEGACY_KEYS) {
        window.localStorage.removeItem(key);
      }
      const dynamicKeys = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const k = window.localStorage.key(i);
        if (k && LEGACY_PREFIXES.some((prefix) => k.startsWith(prefix))) {
          dynamicKeys.push(k);
        }
      }
      for (const k of dynamicKeys) {
        window.localStorage.removeItem(k);
      }
    }
  } catch {
    // Ignore storage access errors in restricted privacy contexts
  }
}
