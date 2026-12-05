import { getApiBaseUrl } from '@/services/api';

const MAX_CACHED_CLIPS = 60;
const objectUrlCache = new Map();
const engineCache = new Map();
const inflightFetches = new Map();

function normalizeSpeechSegment(segment) {
  const rawText = typeof segment?.text === 'string' ? segment.text.trim() : '';
  if (!rawText || segment?.audioUrl) return null;
  return {
    text: rawText.slice(0, 1800),
    lang: (segment?.lang || 'sa').trim().toLowerCase(),
    rate: segment?.rate ? String(segment.rate) : '1.0',
  };
}

export function buildTtsUrl(segment) {
  const norm = normalizeSpeechSegment(segment);
  if (!norm) return '';
  const params = new URLSearchParams({
    text: norm.text,
    lang: norm.lang,
    rate: norm.rate,
    v: norm.lang === 'sa' ? 'vagdhenu2' : '1',
  });
  return `${getApiBaseUrl()}/ai/tts?${params.toString()}`;
}

function storeCachedObjectUrl(cacheKey, url) {
  if (objectUrlCache.has(cacheKey)) {
    objectUrlCache.delete(cacheKey);
  }
  objectUrlCache.set(cacheKey, url);
  while (objectUrlCache.size > MAX_CACHED_CLIPS) {
    const oldestKey = objectUrlCache.keys().next().value;
    const evictedUrl = objectUrlCache.get(oldestKey);
    objectUrlCache.delete(oldestKey);
    engineCache.delete(oldestKey);
    if (evictedUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(evictedUrl);
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}

export function clearTtsAudioCache() {
  for (const cachedUrl of objectUrlCache.values()) {
    if (cachedUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(cachedUrl);
      } catch {
        // Ignore cleanup errors
      }
    }
  }
  objectUrlCache.clear();
  engineCache.clear();
  inflightFetches.clear();
}

export function getTtsEngineForSegment(segment) {
  const ttsUrl = buildTtsUrl(segment);
  if (!ttsUrl) return null;
  return engineCache.get(ttsUrl) || null;
}

function startOrReuseTtsFetch(ttsUrl) {
  if (!ttsUrl || typeof fetch !== 'function') return Promise.resolve(null);

  if (objectUrlCache.has(ttsUrl)) {
    const hit = objectUrlCache.get(ttsUrl);
    objectUrlCache.delete(ttsUrl);
    objectUrlCache.set(ttsUrl, hit);
    return Promise.resolve(hit);
  }

  if (inflightFetches.has(ttsUrl)) {
    return inflightFetches.get(ttsUrl);
  }

  const pending = (async () => {
    try {
      const res = await fetch(ttsUrl, { credentials: 'include' });
      if (!res || !res.ok || typeof res.blob !== 'function') {
        return null;
      }
      const engineHeader = res.headers?.get?.('x-tts-engine');
      if (engineHeader) {
        engineCache.set(ttsUrl, String(engineHeader).trim().toLowerCase());
      }
      const blob = await res.blob();
      if (!blob || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
        return null;
      }
      const objUrl = URL.createObjectURL(blob);
      storeCachedObjectUrl(ttsUrl, objUrl);
      return objUrl;
    } catch {
      return null;
    } finally {
      inflightFetches.delete(ttsUrl);
    }
  })();

  inflightFetches.set(ttsUrl, pending);
  return pending;
}

/**
 * Siliently pre-warms neural TTS MP3 audio into browser + backend caches so clicking Speak starts instantaneously.
 */
export function warmTtsSegment(segment) {
  const ttsUrl = buildTtsUrl(segment);
  if (!ttsUrl) return;
  startOrReuseTtsFetch(ttsUrl);
}

/**
 * Returns a cached or newly downloaded object URL for the speech segment, honoring caller AbortSignal cleanly.
 */
export async function fetchTtsObjectUrl(segment, signal = null) {
  const ttsUrl = buildTtsUrl(segment);
  if (!ttsUrl) return null;

  if (signal?.aborted) {
    const abortErr = new Error('Aborted');
    abortErr.name = 'AbortError';
    throw abortErr;
  }

  const fetchPromise = startOrReuseTtsFetch(ttsUrl);
  if (!signal) {
    return fetchPromise;
  }

  return new Promise((resolve, reject) => {
    const onAbort = () => {
      const abortErr = new Error('Aborted');
      abortErr.name = 'AbortError';
      reject(abortErr);
    };
    signal.addEventListener('abort', onAbort, { once: true });
    fetchPromise.then(
      (result) => {
        signal.removeEventListener('abort', onAbort);
        resolve(result);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}
