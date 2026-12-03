import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tryLoadStaticTranslations } from '../utils/staticCorpus.js';

test('tryLoadStaticTranslations returns pre-exported chapter translations cleanly', async () => {
  const mockFetch = async (url) => {
    assert.equal(url, '/corpus/bhagavad-gita/ch-1-te.json');
    return {
      ok: true,
      json: async () => ({
        count: 1,
        translations: [
          {
            passageId: 'p1',
            displayReference: 'BG 1.1',
            language: 'te',
            translatedText: 'తెలుగు అర్థం',
          },
        ],
      }),
    };
  };

  const out = await tryLoadStaticTranslations('bhagavad-gita', 1, 'te', mockFetch);
  assert.equal(out.length, 1);
  assert.equal(out[0].translatedText, 'తెలుగు అర్థం');
});

test('tryLoadStaticTranslations returns null gracefully when static file returns 404', async () => {
  const missingFetch = async () => ({ ok: false, status: 404 });
  const out = await tryLoadStaticTranslations('bhagavad-gita', 99, 'te', missingFetch);
  assert.equal(out, null);
});
