/**
 * Strictly in-memory reading progress state synced with authenticated MongoDB (/user/progress).
 * Keeps user IDs and reading history out of browser localStorage.
 */

const READ_STATE_PREFIX = 'sanatana_read_state:';
const MAX_LOCAL_PASSAGES = 5000;
const inMemoryReadStateByUser = new Map();

export function getReadStorageKey(userId = null) {
  return `${READ_STATE_PREFIX}${userId || 'guest'}`;
}

export function clearInMemoryReadStates() {
  inMemoryReadStateByUser.clear();
}

export function buildResumeUrl(slug, chapterNumber = 1, passageNumber = 0) {
  if (!slug) return '/scriptures';
  const chNum = Math.max(1, Number(chapterNumber) || 1);
  const vNum = Number(passageNumber);
  return Number.isFinite(vNum) && vNum > 0
    ? `/scriptures/${slug}/chapter/${chNum}#verse-${vNum}`
    : `/scriptures/${slug}/chapter/${chNum}`;
}

export function normalizeCheckpoint(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const chapterNumber = Number(raw.chapterNumber);
  if (!Number.isFinite(chapterNumber) || chapterNumber <= 0) return null;
  const passageNumber = Number(raw.passageNumber);
  const localChapterNumber = Number(raw.localChapterNumber);
  const sectionNumber = Number(raw.sectionNumber);
  const percentCompleted = Number(raw.percentCompleted);

  return {
    slug: raw.slug ? String(raw.slug) : '',
    scriptureId: raw.scriptureId ? String(raw.scriptureId) : '',
    scriptureTitle: raw.scriptureTitle ? String(raw.scriptureTitle) : '',
    chapterId: raw.chapterId ? String(raw.chapterId) : '',
    chapterNumber,
    localChapterNumber: Number.isFinite(localChapterNumber) && localChapterNumber > 0 ? localChapterNumber : null,
    sectionNumber: Number.isFinite(sectionNumber) && sectionNumber > 0 ? sectionNumber : null,
    chapterTitle: raw.chapterTitle ? String(raw.chapterTitle) : '',
    passageId: raw.passageId ? String(raw.passageId) : '',
    passageNumber: Number.isFinite(passageNumber) && passageNumber > 0 ? passageNumber : 0,
    displayReference: raw.displayReference ? String(raw.displayReference) : '',
    percentCompleted: Number.isFinite(percentCompleted)
      ? Math.min(100, Math.max(0, percentCompleted))
      : 0,
    lastReadAt: raw.lastReadAt || null,
  };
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
  const checkpointsBySlug = {};
  if (raw?.checkpointsBySlug && typeof raw.checkpointsBySlug === 'object') {
    for (const [slug, cp] of Object.entries(raw.checkpointsBySlug)) {
      if (!slug) continue;
      const normalized = normalizeCheckpoint({ ...cp, slug: cp?.slug || slug });
      if (normalized) checkpointsBySlug[slug] = normalized;
    }
  }
  return { passages, chaptersBySlug, checkpointsBySlug };
}

export function loadLocalReadState(userId = null) {
  const key = getReadStorageKey(userId);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage restriction errors
  }
  const existing = inMemoryReadStateByUser.get(key);
  return existing ? normalizeReadState(existing) : { passages: [], chaptersBySlug: {}, checkpointsBySlug: {} };
}

export function saveLocalReadState(userId = null, state) {
  const key = getReadStorageKey(userId);
  inMemoryReadStateByUser.set(key, normalizeReadState(state));
}

export function applyCheckpointChange(state, slug, checkpoint) {
  const current = normalizeReadState(state);
  if (!slug || !checkpoint) return current;
  const normalized = normalizeCheckpoint({ ...checkpoint, slug });
  if (!normalized) return current;
  return {
    ...current,
    checkpointsBySlug: {
      ...current.checkpointsBySlug,
      [slug]: normalized,
    },
  };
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

  return {
    passages: nextPassages,
    chaptersBySlug: nextChaptersBySlug,
    checkpointsBySlug: current.checkpointsBySlug,
  };
}

function extractCheckpointFromProgress(prog, chaptersById, fallbackSlug) {
  const scripObj = prog?.scriptureId && typeof prog.scriptureId === 'object' ? prog.scriptureId : null;
  const progSlug = scripObj?.slug || fallbackSlug || '';
  if (!progSlug) return null;

  const chObj = prog?.lastChapterId && typeof prog.lastChapterId === 'object' ? prog.lastChapterId : null;
  const chId = chObj?._id || (typeof prog?.lastChapterId === 'string' ? prog.lastChapterId : '');
  const listCh = chId ? chaptersById.get(String(chId)) : null;

  const chapterNumber = Number(chObj?.chapterNumber) || Number(listCh?.chapterNumber) || 0;
  if (!chapterNumber) return null;

  const pObj = prog?.lastPassageId && typeof prog.lastPassageId === 'object' ? prog.lastPassageId : null;
  const pId = pObj?._id || (typeof prog?.lastPassageId === 'string' ? prog.lastPassageId : '');

  return normalizeCheckpoint({
    slug: progSlug,
    scriptureId: scripObj?._id || (typeof prog?.scriptureId === 'string' ? prog.scriptureId : ''),
    scriptureTitle: scripObj?.title || scripObj?.transliteratedTitle || '',
    chapterId: chId ? String(chId) : '',
    chapterNumber,
    localChapterNumber: chObj?.localChapterNumber || listCh?.localChapterNumber || null,
    sectionNumber: chObj?.sectionNumber ?? listCh?.sectionNumber ?? null,
    chapterTitle: chObj?.title || listCh?.title || '',
    passageId: pId ? String(pId) : '',
    passageNumber: pObj?.passageNumber || 0,
    displayReference: pObj?.displayReference || '',
    percentCompleted: prog?.percentCompleted || 0,
    lastReadAt: prog?.lastReadAt || prog?.updatedAt || null,
  });
}

export function mergeServerProgressIntoReadState(localState, progressList, slug = null, chaptersList = []) {
  const current = normalizeReadState(localState);
  const passageSet = new Set(current.passages);
  const nextChaptersBySlug = { ...current.chaptersBySlug };
  const nextCheckpointsBySlug = { ...current.checkpointsBySlug };
  const chaptersById = new Map(
    (Array.isArray(chaptersList) ? chaptersList : [])
      .filter((ch) => ch?._id)
      .map((ch) => [String(ch._id), ch])
  );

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

    const fallbackSlug = !progSlug && slug ? slug : null;
    const checkpoint = extractCheckpointFromProgress(
      prog,
      (!progSlug || progSlug === slug) ? chaptersById : new Map(),
      fallbackSlug
    );
    if (checkpoint && checkpoint.slug) {
      const existingLocal = nextCheckpointsBySlug[checkpoint.slug];
      const existingTs = existingLocal?.lastReadAt ? Date.parse(existingLocal.lastReadAt) : 0;
      const incomingTs = checkpoint.lastReadAt ? Date.parse(checkpoint.lastReadAt) : 0;
      if (!existingLocal || !existingTs || !incomingTs || incomingTs >= existingTs) {
        nextCheckpointsBySlug[checkpoint.slug] = checkpoint;
      }
    }
  }

  return normalizeReadState({
    passages: Array.from(passageSet),
    chaptersBySlug: nextChaptersBySlug,
    checkpointsBySlug: nextCheckpointsBySlug,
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
