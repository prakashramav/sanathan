import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCheckpointChange,
  applyPassageReadChange,
  buildResumeUrl,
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

test('applyCheckpointChange and mergeServerProgressIntoReadState track checkpoints and build exact #verse links without altering read status', () => {
  let state = normalizeReadState(null);
  state = applyCheckpointChange(state, 'bhagavad-gita', {
    scriptureId: 'sc-bg',
    chapterId: 'ch-2',
    chapterNumber: 2,
    passageId: 'p-47',
    passageNumber: 47,
    displayReference: 'BG 2.47',
    lastReadAt: '2026-12-14T05:00:00.000Z',
  });

  assert.deepEqual(state.passages, []);
  assert.equal(state.checkpointsBySlug['bhagavad-gita'].chapterNumber, 2);
  assert.equal(state.checkpointsBySlug['bhagavad-gita'].passageNumber, 47);
  assert.equal(buildResumeUrl('bhagavad-gita', 2, 47), '/scriptures/bhagavad-gita/chapter/2#verse-47');
  assert.equal(buildResumeUrl('bhagavad-gita', 3, 0), '/scriptures/bhagavad-gita/chapter/3');

  // Older server timestamp must not overwrite a strictly newer local checkpoint during racing requests
  const withOlderServer = mergeServerProgressIntoReadState(
    state,
    [
      {
        scriptureId: { _id: 'sc-bg', slug: 'bhagavad-gita' },
        lastChapterId: { _id: 'ch-1', chapterNumber: 1, title: 'Ch 1' },
        lastPassageId: { _id: 'p-1', passageNumber: 1, displayReference: 'BG 1.1' },
        completedPassages: [],
        completedChapters: [],
        lastReadAt: '2026-12-14T04:00:00.000Z',
      },
    ],
    'bhagavad-gita'
  );
  assert.equal(withOlderServer.checkpointsBySlug['bhagavad-gita'].chapterNumber, 2);
  assert.equal(withOlderServer.checkpointsBySlug['bhagavad-gita'].passageNumber, 47);

  // Newer server checkpoint updates smoothly
  const withNewerServer = mergeServerProgressIntoReadState(
    state,
    [
      {
        scriptureId: { _id: 'sc-bg', slug: 'bhagavad-gita' },
        lastChapterId: { _id: 'ch-3', chapterNumber: 3, title: 'Karma Yoga' },
        lastPassageId: { _id: 'p-3-10', passageNumber: 10, displayReference: 'BG 3.10' },
        completedPassages: [],
        completedChapters: [],
        lastReadAt: '2026-12-14T06:00:00.000Z',
      },
    ],
    'bhagavad-gita'
  );
  assert.equal(withNewerServer.checkpointsBySlug['bhagavad-gita'].chapterNumber, 3);
  assert.equal(withNewerServer.checkpointsBySlug['bhagavad-gita'].passageNumber, 10);
});
