/**
 * Loads pre-exported static chapter/translation JSON bundles from `/corpus/...` (if deployed)
 * so high-traffic CDN deployments serve thousands of readers with zero AI or database calls.
 */
export async function tryLoadStaticTranslations(slug, chapterNumber, langCode, customFetch = null) {
  const fetchFn = customFetch || (typeof window !== 'undefined' && typeof fetch === 'function' ? fetch : null);
  if (
    !fetchFn ||
    !slug ||
    !chapterNumber ||
    !langCode ||
    (!customFetch && process.env.NODE_ENV === 'test')
  ) {
    return null;
  }

  try {
    const res = await fetchFn(
      `/corpus/${encodeURIComponent(slug)}/ch-${Number(chapterNumber)}-${encodeURIComponent(langCode)}.json`,
      { cache: 'force-cache' }
    );
    if (!res?.ok) return null;
    const payload = await res.json();
    if (Array.isArray(payload?.translations) && payload.translations.length > 0) {
      return payload.translations;
    }
    return null;
  } catch {
    return null;
  }
}
