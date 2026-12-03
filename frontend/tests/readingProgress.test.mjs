import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPassageReadChange,
  computeReadingPercent,
  mergeServerProgressIntoReadState,
  normalizeReadState,
} from '../utils/readingProgress.js';

test('applyPassageReadChange adds/removes passages and toggles chapter completion cleanly', () => {
  let state = normalizeReadState(null);
  state = applyPassageReadChange(state, ['p1', 'p2'], {
    slug: 'bhagavad-gita',
    chapterNumber: 1,
    markChapter: true,
    completed: true,
  });

  assert.deepEqual(state.passages, ['p1', 'p2']);
  assert.deepEqual(state.chaptersBySlug['bhagavad-gita'], [1]);

  // Unmarking one verse clears chapter completion badge cleanly
  state = applyPassageReadChange(state, ['p1'], {
    slug: 'bhagavad-gita',
    chapterNumber: 1,
    markChapter: false,
    completed: false,
  });
  assert.deepEqual(state.passages, ['p2']);
  assert.equal(state.chaptersBySlug['bhagavad-gita'], undefined);
});

test('mergeServerProgressIntoReadState hydrates server completedPassages and completedChapters without losing local state', () => {
  const merged = mergeServerProgressIntoReadState(
    { passages: ['local-p0'], chaptersBySlug: {} },
    [
      {
        scriptureId: { slug: 'bhagavad-gita' },
        completedPassages: ['p1', { _id: 'p2' }],
        completedChapters: ['ch-id-1', { _id: 'ch-id-2' }],
      },
    ],
    'bhagavad-gita',
    [
      { _id: 'ch-id-1', chapterNumber: 1 },
      { _id: 'ch-id-2', chapterNumber: 2 },
    ]
  );

  assert.deepEqual(merged.passages, ['local-p0', 'p1', 'p2']);
  assert.deepEqual(merged.chaptersBySlug['bhagavad-gita'], [1, 2]);
  assert.equal(computeReadingPercent({ completedPassageCount: 47, totalPassages: 700 }), 7);
});
