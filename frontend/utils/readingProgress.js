/**
 * Zero-cost local-first reading progress helpers with seamless backend sync hydration.
 * Works for both unauthenticated / CDN-cached readers and signed-in accounts.
 */

const READ_STATE_PREFIX = 'sanatana_read_state:';
const MAX_LOCAL_PASSAGES = 5000;

export function getReadStorageKey(userId = null) {
  return `${READ_STATE_PREFIX}${userId || 'guest'}`;
}

export function normalizeReadState(raw) {
  const passages = Array.isArray(raw?.passages)
    ? Array.from(new Set(raw.passages.map(String).filter(Boolean))).slice(-MAX_LOCAL_PASSAGES)
    : [];
  const chaptersBySlug = {};
  if (raw?.chaptersBySlug && typeof raw.chaptersBySlug === 'object') {
    for (const [slug, list] of Object.entries(raw.chaptersBySlug)) {
      if (slug && Array.isArray(list)) {
        const nums = Array.from(
          new Set(list.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0))
        ).sort((a, b) => a - b);
        if (nums.length > 0) chaptersBySlug[slug] = nums;
      }
    }
  }
  return { passages, chaptersBySlug };
}

export function loadLocalReadState(userId = null) {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { passages: [], chaptersBySlug: {} };
  }
  try {
    const raw = window.localStorage.getItem(getReadStorageKey(userId));
    return raw ? normalizeReadState(JSON.parse(raw)) : { passages: [], chaptersBySlug: {} };
  } catch {
    return { passages: [], chaptersBySlug: {} };
  }
}

export function saveLocalReadState(userId = null, state) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(getReadStorageKey(userId), JSON.stringify(normalizeReadState(state)));
  } catch {
    // Ignore storage quota restrictions gracefully
  }
}

export function applyPassageReadChange(
  state,
  passageIds,
  { slug, chapterNumber, markChapter, completed = true } = {}
) {
  const current = normalizeReadState(state);
  const targetSet = new Set(
    (Array.isArray(passageIds) ? passageIds : [passageIds]).map(String).filter(Boolean)
  );
  const nextPassages = completed
    ? Array.from(new Set([...current.passages, ...targetSet])).slice(-MAX_LOCAL_PASSAGES)
    : current.passages.filter((id) => !targetSet.has(id));

  const nextChaptersBySlug = { ...current.chaptersBySlug };
  if (slug && Number(chapterNumber) > 0 && markChapter !== undefined) {
    const chNum = Number(chapterNumber);
    const existing = new Set(nextChaptersBySlug[slug] || []);
    if (markChapter) {
      existing.add(chNum);
    } else {
      existing.delete(chNum);
    }
    if (existing.size > 0) {
      nextChaptersBySlug[slug] = Array.from(existing).sort((a, b) => a - b);
    } else {
      delete nextChaptersBySlug[slug];
    }
  }

  return { passages: nextPassages, chaptersBySlug: nextChaptersBySlug };
}

export function mergeServerProgressIntoReadState(localState, progressList, slug = null, chaptersList = []) {
  const current = normalizeReadState(localState);
  const passageSet = new Set(current.passages);
  const nextChaptersBySlug = { ...current.chaptersBySlug };

  for (const prog of Array.isArray(progressList) ? progressList : []) {
    for (const pid of Array.isArray(prog?.completedPassages) ? prog.completedPassages : []) {
      const idStr = typeof pid === 'object' ? pid?._id : pid;
      if (idStr) passageSet.add(String(idStr));
    }

    const progSlug = prog?.scriptureId?.slug || null;
    if (
      slug &&
      (!progSlug || progSlug === slug) &&
      Array.isArray(prog?.completedChapters) &&
      Array.isArray(chaptersList) &&
      chaptersList.length > 0
    ) {
      const chMap = new Map(chaptersList.map((ch) => [String(ch._id), Number(ch.chapterNumber)]));
      const mergedNums = new Set(nextChaptersBySlug[slug] || []);
      for (const chId of prog.completedChapters) {
        const key = String(typeof chId === 'object' ? chId?._id : chId);
        const num = chMap.get(key);
        if (num) mergedNums.add(num);
      }
      if (mergedNums.size > 0) {
        nextChaptersBySlug[slug] = Array.from(mergedNums).sort((a, b) => a - b);
      }
    }
  }

  return normalizeReadState({
    passages: Array.from(passageSet),
    chaptersBySlug: nextChaptersBySlug,
  });
}

export function computeReadingPercent({
  completedPassageCount = 0,
  totalPassages = 0,
  completedChapterCount = 0,
  totalChapters = 0,
} = {}) {
  if (Number(totalPassages) > 0) {
    return Math.min(100, Math.max(0, Math.round((completedPassageCount / totalPassages) * 100)));
  }
  if (Number(totalChapters) > 0) {
    return Math.min(100, Math.max(0, Math.round((completedChapterCount / totalChapters) * 100)));
  }
  return 0;
}
