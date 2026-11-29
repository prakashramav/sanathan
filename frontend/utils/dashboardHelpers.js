/**
 * Pure formatting, filtering, and normalization helpers for the User Study Dashboard.
 * Keeps UI state transformations deterministic and testable without silent demo fallbacks.
 */

export function normalizeStreak(streakData, fallbackStreak = null) {
  const source = streakData && typeof streakData === 'object'
    ? streakData
    : (fallbackStreak && typeof fallbackStreak === 'object' ? fallbackStreak : {});

  const currentStreak = Number(source.currentStreak);
  const longestStreak = Number(source.longestStreak);

  return {
    currentStreak: Number.isFinite(currentStreak) && currentStreak >= 0 ? currentStreak : 0,
    longestStreak: Number.isFinite(longestStreak) && longestStreak >= 0 ? longestStreak : 0,
    lastActiveDate: source.lastActiveDate || null,
  };
}

export function formatBookmarkItem(bookmark) {
  const passage = bookmark?.passageId && typeof bookmark.passageId === 'object' ? bookmark.passageId : null;
  const collection = bookmark?.collectionId && typeof bookmark.collectionId === 'object' ? bookmark.collectionId : null;

  return {
    _id: bookmark?._id || '',
    passageId: passage?._id || (typeof bookmark?.passageId === 'string' ? bookmark.passageId : ''),
    displayReference: passage?.displayReference || 'Saved Passage',
    sanskritText: passage?.sanskritText || '',
    transliteration: passage?.transliteration || '',
    label: bookmark?.label || 'Sacred Verse',
    colorTag: bookmark?.colorTag || '#d97706',
    collectionId: collection?._id || (typeof bookmark?.collectionId === 'string' ? bookmark.collectionId : null),
    collectionName: collection?.name || null,
    collectionColor: collection?.color || null,
    scriptureTitle: passage?.scriptureId?.title || passage?.scriptureId?.transliteratedTitle || '',
    scriptureSlug: passage?.scriptureId?.slug || '',
    chapterNum: passage?.chapterId?.chapterNumber || 1,
    passageNumber: passage?.passageNumber || 1,
    createdAt: bookmark?.createdAt || null,
  };
}

export function formatNoteItem(note) {
  const passage = note?.passageId && typeof note.passageId === 'object' ? note.passageId : null;

  return {
    _id: note?._id || '',
    passageId: passage?._id || (typeof note?.passageId === 'string' ? note.passageId : ''),
    reference: passage?.displayReference || 'Passage Note',
    sanskritText: passage?.sanskritText || '',
    scriptureTitle: passage?.scriptureId?.title || passage?.scriptureId?.transliteratedTitle || '',
    scriptureSlug: passage?.scriptureId?.slug || '',
    chapterNum: passage?.chapterId?.chapterNumber || 1,
    passageNumber: passage?.passageNumber || 1,
    noteText: note?.noteText || '',
    isPrivate: note?.isPrivate !== false,
    tags: Array.isArray(note?.tags) ? note.tags : [],
    updatedAt: note?.updatedAt || note?.createdAt || null,
  };
}

export function formatProgressItem(progress) {
  const scripture = progress?.scriptureId && typeof progress.scriptureId === 'object' ? progress.scriptureId : null;
  const chapter = progress?.lastChapterId && typeof progress.lastChapterId === 'object' ? progress.lastChapterId : null;
  const passage = progress?.lastPassageId && typeof progress.lastPassageId === 'object' ? progress.lastPassageId : null;
  const rawPercent = Number(progress?.percentCompleted);

  return {
    _id: progress?._id || '',
    scriptureId: scripture?._id || (typeof progress?.scriptureId === 'string' ? progress.scriptureId : ''),
    scriptureTitle: scripture?.title || scripture?.transliteratedTitle || 'Scripture Study',
    scriptureSlug: scripture?.slug || '',
    chapterNumber: chapter?.chapterNumber || 1,
    chapterTitle: chapter?.title || '',
    passageReference: passage?.displayReference || '',
    passageNumber: passage?.passageNumber || 1,
    percentCompleted: Number.isFinite(rawPercent) ? Math.min(100, Math.max(0, rawPercent)) : 0,
    completedCount: Array.isArray(progress?.completedPassages) ? progress.completedPassages.length : 0,
    lastReadAt: progress?.lastReadAt || progress?.updatedAt || null,
  };
}

export function filterBookmarksByCollection(bookmarks, selectedCollectionId = 'all') {
  if (!Array.isArray(bookmarks)) return [];
  if (!selectedCollectionId || selectedCollectionId === 'all') return bookmarks;
  if (selectedCollectionId === 'uncategorized') {
    return bookmarks.filter((bookmark) => !bookmark.collectionId);
  }
  return bookmarks.filter((bookmark) => bookmark.collectionId === selectedCollectionId);
}

export function upsertFormattedNote(notes, nextNote) {
  const list = Array.isArray(notes) ? notes : [];
  const filtered = list.filter(
    (item) => item._id !== nextNote._id && !(nextNote.passageId && item.passageId === nextNote.passageId)
  );
  return [nextNote, ...filtered];
}

export function parseTagInput(rawValue) {
  if (typeof rawValue !== 'string' || !rawValue.trim()) return [];
  const seen = new Set();
  const tags = [];
  for (const part of rawValue.split(',')) {
    const cleaned = part.trim().slice(0, 40);
    if (cleaned && !seen.has(cleaned.toLowerCase())) {
      seen.add(cleaned.toLowerCase());
      tags.push(cleaned);
    }
    if (tags.length >= 15) break;
  }
  return tags;
}

export function flattenScripturePassages(fullScriptureData) {
  if (!fullScriptureData || !Array.isArray(fullScriptureData.chapters)) return [];
  const results = [];
  for (const chapter of fullScriptureData.chapters) {
    const passages = Array.isArray(chapter.passages) ? chapter.passages : [];
    for (const passage of passages) {
      if (!passage?._id) continue;
      results.push({
        _id: passage._id,
        displayReference: passage.displayReference || `Ch. ${chapter.chapterNumber} • ${passage.passageNumber}`,
        chapterNumber: chapter.chapterNumber,
        chapterTitle: chapter.title || '',
        passageNumber: passage.passageNumber,
        sanskritText: passage.sanskritText || '',
      });
    }
  }
  return results;
}
