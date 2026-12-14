import { getApiBaseUrl } from '@/services/api';

const MAX_CACHED_CLIPS = 60;
const objectUrlCache = new Map();
const engineCache = new Map();
const inflightFetches = new Map();
const prewarmedChapterKeys = new Set();

function normalizeSpeechSegment(segment) {
  const rawText = typeof segment?.text === 'string' ? segment.text.trim() : '';
  const lang = (segment?.lang || 'sa').trim().toLowerCase();
  if (!rawText || segment?.audioUrl || lang !== 'sa') return null;
  return {
    text: rawText.slice(0, 1800),
    lang: 'sa',
    rate: segment?.rate ? String(segment.rate) : '1.0',
  };
}

/**
 * Splits long multi-sentence Sanskrit prose/Brāhmaṇa passages into natural danda-delimited chunks so
 * initial audio begins in ~2 seconds instead of waiting for 10+ sentences to synthesize upfront.
 */
export function splitSanskritChantChunks(rawText) {
  const trimmed = typeof rawText === 'string' ? rawText.trim() : '';
  if (!trimmed) return [];

  const clauses = trimmed
    .split(/(?<=[।॥\n])|\|\|/)
    .map((c) => c.trim())
    .filter((c) => c && !/^[\d०-९\-\.\s।॥|]+$/.test(c));

  if (clauses.length === 0) return [];
  if (trimmed.length <= 280 || clauses.length <= 4) {
    return [trimmed.slice(0, 1800)];
  }

  const chunks = [];
  let idx = 0;
  let first = clauses[0];
  idx = 1;
  while (idx < clauses.length && first.length < 55 && first.length + clauses[idx].length + 1 <= 150) {
    first = `${first} ${clauses[idx]}`;
    idx += 1;
  }
  chunks.push(first.slice(0, 1800));

  let current = '';
  for (; idx < clauses.length; idx += 1) {
    const clause = clauses[idx];
    if (!current) {
      current = clause;
    } else if (current.length + clause.length + 1 <= 240) {
      current = `${current} ${clause}`;
    } else {
      chunks.push(current.slice(0, 1800));
      current = clause;
    }
  }
  if (current) {
    chunks.push(current.slice(0, 1800));
  }
  return chunks;
}

export function buildTtsUrl(segment) {
  const norm = normalizeSpeechSegment(segment);
  if (!norm) return '';
  const params = new URLSearchParams({
    text: norm.text,
    lang: 'sa',
    rate: norm.rate,
    v: 'vagdhenu9',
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
  prewarmedChapterKeys.clear();
}

export function prewarmChapterChants(passages, chapterKey = '', { replace = true } = {}) {
  if (!Array.isArray(passages) || passages.length === 0 || typeof fetch !== 'function') return;

  // Enqueue the opening chunk of every verse first so clicking any visible shloka starts fast
  const firstChunks = [];
  const followUpChunks = [];
  for (const passage of passages) {
    if (!passage || passage.audio?.audioUrl) continue;
    const raw = typeof (passage.sanskritText || passage.transliteration) === 'string'
      ? (passage.sanskritText || passage.transliteration).trim()
      : '';
    if (!raw) continue;
    const chunks = splitSanskritChantChunks(raw);
    if (chunks.length > 0) {
      firstChunks.push({ text: chunks[0] });
    }
    for (let i = 1; i < chunks.length && followUpChunks.length < 30; i += 1) {
      followUpChunks.push({ text: chunks[i] });
    }
    if (firstChunks.length >= 30) break;
  }

  const items = [...firstChunks, ...followUpChunks].slice(0, 30);
  if (items.length === 0) return;

  const dedupeKey = chapterKey || `${items[0].text.slice(0, 48)}:${items.length}`;
  if (prewarmedChapterKeys.has(dedupeKey)) return;
  prewarmedChapterKeys.add(dedupeKey);

  try {
    const req = fetch(`${getApiBaseUrl()}/ai/tts/prewarm`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lang: 'sa', items, replace: Boolean(replace) }),
    });
    if (req && typeof req.catch === 'function') {
      req.catch(() => {});
    }
  } catch {
    // Ignore non-critical prewarm network errors cleanly
  }
}

export function getTtsEngineForSegment(segment) {
  const ttsUrl = buildTtsUrl(segment);
  if (!ttsUrl) return null;
  return engineCache.get(ttsUrl) || null;
}

export function getCachedTtsObjectUrlSync(segment) {
  const ttsUrl = buildTtsUrl(segment);
  if (!ttsUrl || !objectUrlCache.has(ttsUrl)) return null;
  const hit = objectUrlCache.get(ttsUrl);
  objectUrlCache.delete(ttsUrl);
  objectUrlCache.set(ttsUrl, hit);
  return hit;
}

function startOrReuseTtsFetch(ttsUrl, { priority = 'high', signal = null } = {}) {
  if (!ttsUrl || typeof fetch !== 'function') return Promise.resolve(null);

  if (objectUrlCache.has(ttsUrl)) {
    const hit = objectUrlCache.get(ttsUrl);
    objectUrlCache.delete(ttsUrl);
    objectUrlCache.set(ttsUrl, hit);
    return Promise.resolve(hit);
  }

  const existing = inflightFetches.get(ttsUrl);
  if (existing && (existing.priority === 'high' || priority === 'low')) {
    return existing.promise;
  }

  const wireUrl = priority === 'low' ? `${ttsUrl}&priority=low` : ttsUrl;
  const fetchOptions = { credentials: 'include' };
  if (priority === 'high' && signal) {
    fetchOptions.signal = signal;
  }

  const pending = (async () => {
    try {
      const res = await fetch(wireUrl, fetchOptions);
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
      if (inflightFetches.get(ttsUrl)?.promise === pending) {
        inflightFetches.delete(ttsUrl);
      }
    }
  })();

  inflightFetches.set(ttsUrl, { promise: pending, priority });
  return pending;
}

/**
 * Silently pre-warms Vāgdhenu Sanskrit chant WAV audio at low GPU priority so interactive clicks never wait behind background warming.
 */
export function warmTtsSegment(segment) {
  const ttsUrl = buildTtsUrl(segment);
  if (!ttsUrl) return;
  startOrReuseTtsFetch(ttsUrl, { priority: 'low' });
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

  const fetchPromise = startOrReuseTtsFetch(ttsUrl, { priority: 'high', signal });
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
