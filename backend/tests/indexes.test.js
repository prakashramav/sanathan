const models = require('../src/models');
const runSeed = require('../scripts/seedDataFunc');

function hasPrefixRedundancy(indexes) {
  const btreeIndexes = indexes.filter(
    (idx) => !Object.values(idx.key).includes('text') && idx.name !== '_id_'
  );

  for (let i = 0; i < btreeIndexes.length; i += 1) {
    for (let j = 0; j < btreeIndexes.length; j += 1) {
      if (i === j) continue;
      const aEntries = Object.entries(btreeIndexes[i].key);
      const bEntries = Object.entries(btreeIndexes[j].key);

      // Unique single-field constraint cannot be omitted lightly even if another compound exists,
      // whereas non-unique index A that is an exact key-order prefix of B is redundant.
      if (btreeIndexes[i].unique || aEntries.length >= bEntries.length) continue;

      const isPrefix = aEntries.every(
        ([k, dir], idx) => bEntries[idx] && bEntries[idx][0] === k && bEntries[idx][1] === dir
      );
      if (isPrefix) {
        return {
          redundant: btreeIndexes[i].name,
          coveredBy: btreeIndexes[j].name,
        };
      }
    }
  }
  return null;
}

function collectExecutionStages(stageNode, acc = []) {
  if (!stageNode || typeof stageNode !== 'object') return acc;
  if (stageNode.stage) acc.push(stageNode.stage);
  if (stageNode.inputStage) collectExecutionStages(stageNode.inputStage, acc);
  if (Array.isArray(stageNode.inputStages)) {
    stageNode.inputStages.forEach((child) => collectExecutionStages(child, acc));
  }
  return acc;
}

describe('Database Index Architecture & Query Plans', () => {
  beforeEach(async () => {
    await runSeed();
    await Promise.all(Object.values(models).map((Model) => Model.syncIndexes()));
  }, 30000);

  test('no schema defines redundant prefix B-tree indexes', async () => {
    for (const [modelName, Model] of Object.entries(models)) {
      const indexes = await Model.collection.indexes();
      const overlap = hasPrefixRedundancy(indexes);
      expect({ modelName, overlap }).toEqual({ modelName, overlap: null });
    }
  });

  test('core scripture, passage, translation, commentary, and review queries execute via IXSCAN', async () => {
    const gita = await models.Scripture.findOne({ slug: 'bhagavad-gita' }).lean();
    const gitaCh2 = await models.Chapter.findOne({ scriptureId: gita._id, chapterNumber: 2 }).lean();
    const gitaPassage = await models.Passage.findOne({ displayReference: 'BG 2.47' }).lean();

    const plans = await Promise.all([
      models.Scripture.find({ status: 'PUBLISHED', isFeatured: true }).sort({ displayOrder: 1 }).explain('executionStats'),
      models.Scripture.find({ categoryId: gita.categoryId, status: 'PUBLISHED' }).sort({ displayOrder: 1, title: 1 }).explain('executionStats'),
      models.Chapter.find({ scriptureId: gita._id }).sort({ chapterNumber: 1 }).explain('executionStats'),
      models.Passage.find({ chapterId: gitaCh2._id, status: 'PUBLISHED' }).sort({ passageNumber: 1 }).explain('executionStats'),
      models.Passage.find({ scriptureId: gita._id, status: 'PUBLISHED' }).sort({ passageNumber: 1 }).explain('executionStats'),
      models.Translation.find({ passageId: gitaPassage._id, status: 'PUBLISHED', language: 'en' }).explain('executionStats'),
      models.Commentary.find({ passageId: gitaPassage._id, status: 'PUBLISHED' }).explain('executionStats'),
      models.ContentReview.find({ status: 'PENDING' }).sort({ createdAt: -1 }).explain('executionStats'),
    ]);

    for (const explainResult of plans) {
      const stages = collectExecutionStages(explainResult.executionStats.executionStages);
      expect(stages).toContain('IXSCAN');
      expect(stages).not.toContain('COLLSCAN');
    }
  });
});
