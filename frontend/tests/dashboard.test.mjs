import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeStreak,
  formatBookmarkItem,
  formatNoteItem,
  formatProgressItem,
  filterBookmarksByCollection,
  upsertFormattedNote,
  parseTagInput,
  flattenScripturePassages,
} from '../utils/dashboardHelpers.js';

test('normalizeStreak defaults strictly to zero without static fallback values', () => {
  assert.deepEqual(normalizeStreak(null), {
    currentStreak: 0,
    longestStreak: 0,
    lastActiveDate: null,
  });

  assert.deepEqual(normalizeStreak({ currentStreak: 7, longestStreak: 14, lastActiveDate: '2026-11-27T00:00:00.000Z' }), {
    currentStreak: 7,
    longestStreak: 14,
    lastActiveDate: '2026-11-27T00:00:00.000Z',
  });

  assert.deepEqual(normalizeStreak(undefined, { currentStreak: -2, longestStreak: 'abc' }), {
    currentStreak: 0,
    longestStreak: 0,
    lastActiveDate: null,
  });
});

test('formatBookmarkItem and filterBookmarksByCollection handle populated collections and uncategorized items', () => {
  const b1 = formatBookmarkItem({
    _id: 'bm-1',
    label: 'Nishkama Karma',
    collectionId: { _id: 'col-1', name: 'Gita Core', color: '#8B1E24' },
    passageId: {
      _id: 'p-1',
      displayReference: 'BG 2.47',
      sanskritText: 'कर्मण्येवाधिकारस्ते',
      transliteration: 'karmaṇy evādhikāras te',
      passageNumber: 47,
      scriptureId: { title: 'Bhagavad Gita', slug: 'bhagavad-gita' },
      chapterId: { chapterNumber: 2, title: 'Sankhya Yoga' },
    },
  });

  const b2 = formatBookmarkItem({
    _id: 'bm-2',
    label: 'Sacred Verse',
    collectionId: null,
    passageId: {
      _id: 'p-2',
      displayReference: 'Isha Up. 1',
      sanskritText: 'ईशा वास्यमिदं सर्वम्',
      transliteration: 'īśā vāsyam idaṁ sarvam',
      passageNumber: 1,
      scriptureId: { title: 'Isha Upanishad', slug: 'isha-upanishad' },
      chapterId: { chapterNumber: 1, title: 'Isha' },
    },
  });

  assert.equal(b1.collectionId, 'col-1');
  assert.equal(b1.collectionName, 'Gita Core');
  assert.equal(b1.scriptureSlug, 'bhagavad-gita');
  assert.equal(b2.collectionId, null);

  assert.equal(filterBookmarksByCollection([b1, b2], 'all').length, 2);
  assert.deepEqual(filterBookmarksByCollection([b1, b2], 'col-1').map((x) => x._id), ['bm-1']);
  assert.deepEqual(filterBookmarksByCollection([b1, b2], 'uncategorized').map((x) => x._id), ['bm-2']);
});

test('formatNoteItem, upsertFormattedNote, and parseTagInput support create/update/dedupe cleanly', () => {
  const note1 = formatNoteItem({
    _id: 'note-1',
    noteText: 'Initial contemplation',
    isPrivate: true,
    tags: ['karma', 'dharma'],
    updatedAt: '2026-11-26T10:00:00.000Z',
    passageId: {
      _id: 'passage-47',
      displayReference: 'BG 2.47',
      sanskritText: 'कर्मण्येवाधिकारस्ते',
      passageNumber: 47,
      scriptureId: { title: 'Bhagavad Gita', slug: 'bhagavad-gita' },
      chapterId: { chapterNumber: 2 },
    },
  });

  const updatedNote1 = { ...note1, noteText: 'Updated commentary after reading Shankara Bhashya' };
  const noteList = upsertFormattedNote([note1], updatedNote1);
  assert.equal(noteList.length, 1);
  assert.equal(noteList[0].noteText, 'Updated commentary after reading Shankara Bhashya');

  assert.deepEqual(parseTagInput('karma, Karma, meditation, , bhakti'), ['karma', 'meditation', 'bhakti']);
});

test('formatProgressItem and flattenScripturePassages preserve real coordinates without fabricated percentages', () => {
  const formatted = formatProgressItem({
    _id: 'prog-1',
    percentCompleted: 140,
    completedPassages: ['p1', 'p2'],
    scriptureId: { _id: 's1', title: 'Isha Upanishad', slug: 'isha-upanishad' },
    lastChapterId: { chapterNumber: 1, title: 'Mantra 1-18' },
    lastPassageId: { passageNumber: 9, displayReference: 'Isha Up. 9' },
  });

  assert.equal(formatted.percentCompleted, 100);
  assert.equal(formatted.completedCount, 2);
  assert.equal(formatted.passageReference, 'Isha Up. 9');

  const verses = flattenScripturePassages({
    chapters: [
      {
        chapterNumber: 1,
        title: 'Hymns',
        passages: [
          { _id: 'p1', displayReference: 'Isha Up. 1', passageNumber: 1, sanskritText: 'ॐ' },
        ],
      },
    ],
  });

  assert.equal(verses.length, 1);
  assert.equal(verses[0]._id, 'p1');
});
