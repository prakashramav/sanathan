/**
 * stageMultilingualGitaTranslations.js — Phase 2 Multilingual Gita Alignment
 *
 * Aligns verified Public Domain / Open License Telugu (1911), Hindi (1912),
 * and Classical Sanskrit Tika (CC BY-SA 4.0) onto all 700 staged Bhagavad Gita
 * verses (Pilot Ch.1 + Rollout Ch.2–18) STRICTLY into IN_REVIEW.
 *
 * Strictly preserves:
 *   - No invented translations
 *   - No copyrighted Gita Press / Chinmaya Mission / Radhakrishnan imports
 *   - No machine translations
 *   - No auto-publishing (everything enters DRAFT -> IN_REVIEW for human sign-off)
 */
'use strict';

const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const {
  User,
  Scripture,
  Edition,
  Passage,
  Translation,
  ContentReview,
  SourceRegistry,
  IngestionBatch,
  AuditLog,
} = require('../src/models');
const { normalizeUnicodeNFC, indicDigitsToAscii } = require('../src/utils/sanskritValidator');
const { VERSE_COUNTS_700 } = require('../src/services/ingestion/canonicalMapper');
const { alignTranslationBatch } = require('../src/services/ingestion/translationAligner');
const { seedSourceRegistry } = require('./seedSourceRegistry');

const PILOT_DIR = path.join(__dirname, '..', 'storage', 'pilots');
const TE_RAW_PATH = path.join(PILOT_DIR, 'te_1911_andhra_gita_raw.json');
const SA_RAW_PATH = path.join(PILOT_DIR, 'sa_wikisource_full_ch01_18.json');
const HI_RAW_PATH = path.join(PILOT_DIR, 'saral_geeta_1912_hindi_djvu.txt');

const SA_COMMENTATORS = [
  ['श्रीधरस्वामिव्याख्या', 'Sridhara Swami (Subodhini Tika via Sanskrit Wikisource)'],
  ['नीलकण्ठव्याख्या', 'Nilakantha Suri (Bhavadipa Tika via Sanskrit Wikisource)'],
  ['धनपतिव्याख्या', 'Dhanapati Suri (Bhashyotkarshadipika via Sanskrit Wikisource)'],
  ['आनन्दगिरिव्याख्या', 'Anandagiri (Vivechani Tika via Sanskrit Wikisource)'],
  ['श्रीगोपालानन्दमुनिः', 'Gopalananda Muni (via Sanskrit Wikisource)'],
  ['मधुसूदनसरस्वतीव्याख्या', 'Madhusudana Saraswati (Gudhartha Dipika via Sanskrit Wikisource)'],
  ['शाङ्करभाष्यम्', 'Adi Shankaracharya (Bhagavadgita Bhashya via Sanskrit Wikisource)'],
  ['रामानुजभाष्यम्', 'Ramanujacharya (Gita Bhashya via Sanskrit Wikisource)'],
  ['पुरुषोत्तमव्याख्या', 'Purushottamacharya (via Sanskrit Wikisource)'],
  ['वल्लभाचार्यव्याख्या', 'Vallabhacharya (via Sanskrit Wikisource)'],
  ['वेङ्कटनाथव्याख्या', 'Venkatanatha / Vedanta Desika (via Sanskrit Wikisource)'],
];

function formatCanonicalId(chNum, vNum) {
  return `BG.${String(chNum).padStart(2, '0')}.${String(vNum).padStart(3, '0')}`;
}

function parseTelugu1911All(source) {
  const chapters = JSON.parse(fs.readFileSync(TE_RAW_PATH, 'utf8'));
  const entries = [];

  for (const c of chapters) {
    const chNum = c.chapter;
    const maxExp = VERSE_COUNTS_700[chNum - 1];
    const html = String(c.html || '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<span[^>]*class="[^"]*(?:pagenum|mw-editsection)[^"]*"[^>]*>[\s\S]*?<\/span>/gi, '');

    const lines = html
      .replace(/<[^>]+>/g, '\n')
      .replace(/&#160;|&nbsp;|&#32;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/\u200b/g, '')
      .split(/\r?\n/)
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter((l) => l && !/^(?:←|→|—)$/.test(l));

    let buf = [];
    let prevNum = 0;

    for (const line of lines) {
      if (/^\d{1,3}$/.test(line)) {
        const n = Number(line);
        if (n >= 1 && n <= maxExp && n > prevNum && n <= prevNum + 5) {
          let vLines = [...buf];
          if (n === 1) {
            // Drop everything up through the "1911" edition banner / chapter breadcrumb if present
            const yearIdx = vLines.lastIndexOf('1911');
            if (yearIdx >= 0 && yearIdx + 1 < vLines.length) {
              vLines = vLines.slice(yearIdx + 1);
            }
            while (
              vLines.length > 1 &&
              /^(?:ఆంధ్ర\s*భగవద్గీత|రచించినవారు|తాడూరి|.+అధ్యాయము\.?|శ్రీమదాంధ్రమహభారతము\.?|భీష్మపర్వము\.?|భగవద్గీత\.?)$/u.test(
                vLines[0]
              )
            ) {
              vLines.shift();
            }
          }
          const cleanText = normalizeUnicodeNFC(vLines.join('\n').trim());
          if (cleanText) {
            entries.push({
              chapterNumber: chNum,
              canonicalVerseId: formatCanonicalId(chNum, n),
              canonicalSpanIds: [],
              language: 'te',
              translatedText: cleanText,
              translationType: 'Interpretive',
              translator: 'Taduri Lakshminarasimha Rayakavi',
              attributionSource: `Andhra Bhagavadgita (1911; te.wikisource.org revid=${c.revid})`,
              publicationYear: 1911,
              copyrightStatus: source.copyrightStatus,
              spdxLicenseId: source.spdxLicenseId,
              commercialUseAllowed: true,
            });
          }
          prevNum = n;
          buf = [];
          continue;
        }
      }
      buf.push(line);
    }
  }
  return entries;
}

function parseSanskritTikaAll(source) {
  const saRaw = JSON.parse(fs.readFileSync(SA_RAW_PATH, 'utf8'));
  const entries = [];

  for (const chObj of saRaw) {
    const chNum = chObj.chapter;
    const exp = VERSE_COUNTS_700[chNum - 1];
    const verseMap = new Map();

    for (const [tag, label] of SA_COMMENTATORS) {
      const re = new RegExp(`'''${tag}'''(?:<br>|\\s)*([\\s\\S]*?)(?='''|<\\/div>|\\{\\{व्याख्या)`, 'g');
      for (const m of String(chObj.wikitext || '').matchAll(re)) {
        const bodyClean = m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        if (!bodyClean) continue;
        const head = indicDigitsToAscii(bodyClean.slice(0, 75));
        const hm = head.match(/^[।|]{1,2}\s*(?:(\d{1,2})\s*[.\-]\s*)?(\d{1,2})(?:\s*[-—–]\s*(?:\d{1,2}\.)?(\d{1,2}))?\s*[।|]{1,2}/);
        if (!hm) continue;
        if (hm[1] && Number(hm[1]) !== chNum) continue;
        const a = Number(hm[2]);
        const b = hm[3] ? Number(hm[3]) : a;
        for (let v = a; v <= b && v <= exp; v += 1) {
          if (!verseMap.has(v)) {
            verseMap.set(v, {
              chapterNumber: chNum,
              canonicalVerseId: formatCanonicalId(chNum, v),
              canonicalSpanIds: b > a ? Array.from({ length: Math.min(b, exp) - a + 1 }, (_, k) => formatCanonicalId(chNum, a + k)) : [],
              language: 'sa',
              translatedText: normalizeUnicodeNFC(bodyClean),
              translationType: 'Scholarly',
              translator: label,
              attributionSource: `Sanskrit Wikisource ${chObj.title} (oldid=${chObj.revid}, CC BY-SA 4.0)`,
              publicationYear: null,
              copyrightStatus: source.copyrightStatus,
              spdxLicenseId: source.spdxLicenseId,
              commercialUseAllowed: true,
            });
          }
        }
      }
    }

    for (const v of [...verseMap.keys()].sort((x, y) => x - y)) {
      entries.push(verseMap.get(v));
    }
  }
  return entries;
}

function parseHindiSaral1912All(source) {
  const raw = fs.readFileSync(HI_RAW_PATH, 'utf8');
  const body = raw.slice(14000);
  const endPatterns = [
    /प्रथम अध्याय समाप्त/,
    /दूसरा अध्याय समाप्त/,
    /तीसरा अध्याय समाप्त/,
    /चौथा अध्याय समाप्त/,
    /पएांचवा अध्याय समाप्त|पांचवा अध्याय समाप्त/,
    /छठा अध्याय समाप्त/,
    /सातवां अध्याय समाप्त/,
    /जाठवां अध्याय समाप्त|आठवां अध्याय समाप्त/,
    /नवां अध्याय समाप्त/,
    /दशवाँ अध्याय समाप्त/,
    /ग्यारहवां अध्याय समाप्त/,
    /बारहवां अध्याय समाप्त/,
    /तेरहवां अध्याय समाप्त/,
    /चोद्हवां अध्याय समाप्त|चौदहवां अध्याय समाप्त/,
    /पंद्रहर्वां अध्याय समाप्त|पंद्रहवां अध्याय समाप्त/,
    /सोलहरवां अध्याय समाप्त|सोलहवां अध्याय समाप्त/,
    /सच्चहवां अध्याय समाप्त|सत्रहवां अध्याय समाप्त/,
    /अठारदर्वाँ अध्याय समाप्त|अठारहवां अध्याय समाप्त/,
  ];

  let searchFrom = 0;
  const chunks = [];
  for (let ch = 1; ch <= 18; ch += 1) {
    const m = body.slice(searchFrom).match(endPatterns[ch - 1]);
    if (!m) throw new Error(`Missing end marker for Ch ${ch} in Saral Geeta 1912`);
    const endOffset = searchFrom + m.index;
    chunks.push({ ch, text: body.slice(searchFrom, endOffset) });
    searchFrom = endOffset + m[0].length;
  }

  const entries = [];
  for (const { ch, text } of chunks) {
    const exp = VERSE_COUNTS_700[ch - 1];
    const cleaned = indicDigitsToAscii(text)
      .replace(/^[#*].*$/gm, '')
      .replace(/^.*\bसरल\s*गीता\b.*$/gm, '')
      .replace(/^.*\bअध्याय\s*\d+.*$/gm, '')
      .replace(/\r/g, '');
    const lines = cleaned.split('\n');
    const rawItems = [];
    let current = null;

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        if (current) {
          rawItems.push(current);
          current = null;
        }
        continue;
      }

      const m =
        line.match(/^(?:[-•.'|\s]*)[({\[]?\s*(\d{1,2})(?:\s*[-—–]\s*(\d{1,2}))?\s*[)\]}.,]\s+(.*)$/) ||
        line.match(/^['"`\s]{0,2}[६७८९]?\s*(\d{1,2})(?:\s*[-—–]\s*(\d{1,2}))?\s*[)\]}]\s+(.*)$/);
      if (m) {
        const a = Number(m[1]);
        let b = m[2] ? Number(m[2]) : a;
        const prevMax = rawItems.length ? rawItems[rawItems.length - 1].b : current ? current.b : 0;
        if (b < a && a === prevMax + 1 && a + 1 <= exp) b = a + 1;
        if (b > exp && a === prevMax + 1 && a + 1 <= exp) b = a + 1;

        if (a >= 1 && b <= exp && b >= a && b - a <= 6 && a > prevMax && a <= prevMax + 10) {
          if (current) rawItems.push(current);
          current = { a, b, text: m[3].trim() };
          continue;
        }
      }
      if (current && !/^\d{1,3}$/.test(line)) {
        current.text += ' ' + line;
      }
    }
    if (current) rawItems.push(current);

    for (const item of rawItems) {
      const cleanText = normalizeUnicodeNFC(item.text.replace(/\s+/g, ' ').trim());
      if (!cleanText || cleanText.length < 4) continue;
      const spanIds =
        item.b > item.a
          ? Array.from({ length: item.b - item.a + 1 }, (_, idx) => formatCanonicalId(ch, item.a + idx))
          : [];
      for (let v = item.a; v <= item.b; v += 1) {
        const textValue =
          item.b > item.a
            ? `[श्लोक ${ch}.${item.a}-${item.b} सम्मिलित सरल हिन्दी भावार्थ (1912 OCR ड्राफ्ट — प्रूफरीडिंग अपेक्षित)]: ${cleanText}`
            : `[1912 OCR ड्राफ्ट — प्रूफरीडिंग अपेक्षित]: ${cleanText}`;
        entries.push({
          chapterNumber: ch,
          canonicalVerseId: formatCanonicalId(ch, v),
          canonicalSpanIds: spanIds,
          language: 'hi',
          translatedText: textValue,
          translationType: 'Literal',
          translator: 'Lakshman Narayan Garde (Saral Geeta 1912)',
          attributionSource: 'सरल गीता / Saral Geeta (Hindi Granth-Prakashak Samiti, Kashi, 1912, Archive.org DLI 2015.404397 OCR)',
          publicationYear: 1912,
          copyrightStatus: source.copyrightStatus,
          spdxLicenseId: source.spdxLicenseId,
          commercialUseAllowed: true,
        });
      }
    }
  }
  return entries;
}

async function alignAndQueueForEdition({ scripture, edition, batch, source, entries, adminUser, reviewComment }) {
  if (!edition || !batch || entries.length === 0) return { aligned: 0, transitionCount: 0 };

  const res = await alignTranslationBatch({
    scriptureId: scripture._id,
    editionId: edition._id,
    source,
    batch,
    entries,
  });

  if (res.stagedTranslationIds.length > 0) {
    await Translation.updateMany(
      { _id: { $in: res.stagedTranslationIds }, status: 'DRAFT' },
      { $set: { status: 'IN_REVIEW' } }
    );
    await ContentReview.insertMany(
      res.stagedTranslationIds.map((tid) => ({
        entityType: 'Translation',
        entityId: tid,
        submittedBy: adminUser._id,
        status: 'PENDING',
        comments: reviewComment,
        ingestionBatchId: batch._id,
      })),
      { ordered: false }
    );
    await IngestionBatch.updateOne(
      { _id: batch._id },
      { $addToSet: { stagedTranslationIds: { $each: res.stagedTranslationIds } } }
    );
  }

  return { aligned: res.stagedTranslationIds.length };
}

async function refreshBatchCoverage(batchId) {
  const batch = await IngestionBatch.findById(batchId);
  if (!batch) return;
  const totalPassages = batch.stagedPassageIds?.length || 0;
  const translations = await Translation.find({ _id: { $in: batch.stagedTranslationIds || [] } })
    .select('language')
    .lean();

  const counts = { en: 0, te: 0, hi: 0, sa: 0 };
  for (const t of translations) {
    if (counts[t.language] !== undefined) counts[t.language] += 1;
  }

  const pct = (c) => (totalPassages ? Math.min(100, Math.round((c / totalPassages) * 100)) : 0);
  await IngestionBatch.updateOne(
    { _id: batch._id },
    {
      $set: {
        'progress.totalTranslations': translations.length,
        'progress.processedTranslations': translations.length,
        'validationReport.translationCoverage': {
          sanskrit: { count: totalPassages, pct: 100 },
          iast: { count: totalPassages, pct: 100 },
          teluguScript: { count: totalPassages, pct: 100 },
          en: { count: counts.en, pct: pct(counts.en) },
          te: { count: counts.te, pct: pct(counts.te) },
          hi: { count: counts.hi, pct: pct(counts.hi) },
          sa: { count: counts.sa, pct: pct(counts.sa) },
        },
      },
    }
  );
}

async function main() {
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/sanatana_dharma');
  try {
    await seedSourceRegistry();
    const adminUser = await User.findOne({ role: { $in: ['admin', 'super_admin', 'editor'] } }).sort({ createdAt: 1 });
    const gita = await Scripture.findOne({ slug: 'bhagavad-gita' });
    if (!adminUser || !gita) throw new Error('Missing admin user or Bhagavad Gita Scripture');

    const [teSource, saSource, hiSource] = await Promise.all([
      SourceRegistry.findOne({ sourceKey: 'rayakavi-1911-andhra-gita' }),
      SourceRegistry.findOne({ sourceKey: 'sanskrit-wikisource-gita' }),
      SourceRegistry.findOne({ sourceKey: 'garde-1912-saral-geeta-hindi' }),
    ]);

    if (!teSource?.ingestionAllowed || !saSource?.ingestionAllowed || !hiSource?.ingestionAllowed) {
      throw new Error('All three approved PD/open sources must have ingestionAllowed: true.');
    }

    const pilotEdition = await Edition.findOne({ scriptureId: gita._id, name: /Chapter 1 Controlled Pilot Edition/ });
    const rolloutEdition = await Edition.findOne({ scriptureId: gita._id, name: /Chapters 2–18 Rollout Edition/ });
    const pilotBatch = pilotEdition
      ? await IngestionBatch.findOne({ editionId: pilotEdition._id, status: { $ne: 'ROLLED_BACK' } })
      : null;
    const rolloutBatch = rolloutEdition
      ? await IngestionBatch.findOne({ editionId: rolloutEdition._id, status: { $ne: 'ROLLED_BACK' } })
      : null;

    if (!pilotEdition || !rolloutEdition || !pilotBatch || !rolloutBatch) {
      throw new Error('Missing staged Pilot Ch.1 or Rollout Ch.2–18 Edition/Batch. Run pilotChapter1 & ingestGitaChapters2To18 first.');
    }

    const teEntries = parseTelugu1911All(teSource);
    const saEntries = parseSanskritTikaAll(saSource);
    const hiEntries = parseHindiSaral1912All(hiSource);

    const ch1Filter = (e) => e.chapterNumber === 1;
    const ch2To18Filter = (e) => e.chapterNumber >= 2;

    const results = {
      pilot: {
        te: await alignAndQueueForEdition({
          scripture: gita,
          edition: pilotEdition,
          batch: pilotBatch,
          source: teSource,
          entries: teEntries.filter(ch1Filter),
          adminUser,
          reviewComment: '1911 Andhra Bhagavadgita Telugu (Public Domain) staged into IN_REVIEW.',
        }),
        sa: await alignAndQueueForEdition({
          scripture: gita,
          edition: pilotEdition,
          batch: pilotBatch,
          source: saSource,
          entries: saEntries.filter(ch1Filter),
          adminUser,
          reviewComment: 'Classical Sanskrit Tika (sa.wikisource.org CC BY-SA 4.0) staged into IN_REVIEW.',
        }),
        hi: await alignAndQueueForEdition({
          scripture: gita,
          edition: pilotEdition,
          batch: pilotBatch,
          source: hiSource,
          entries: hiEntries.filter(ch1Filter),
          adminUser,
          reviewComment: 'Saral Geeta 1912 Hindi (L.N. Garde, Public Domain OCR Draft) — human Hindi proofreading required.',
        }),
      },
      rollout: {
        te: await alignAndQueueForEdition({
          scripture: gita,
          edition: rolloutEdition,
          batch: rolloutBatch,
          source: teSource,
          entries: teEntries.filter(ch2To18Filter),
          adminUser,
          reviewComment: '1911 Andhra Bhagavadgita Telugu (Public Domain) staged into IN_REVIEW.',
        }),
        sa: await alignAndQueueForEdition({
          scripture: gita,
          edition: rolloutEdition,
          batch: rolloutBatch,
          source: saSource,
          entries: saEntries.filter(ch2To18Filter),
          adminUser,
          reviewComment: 'Classical Sanskrit Tika (sa.wikisource.org CC BY-SA 4.0) staged into IN_REVIEW.',
        }),
        hi: await alignAndQueueForEdition({
          scripture: gita,
          edition: rolloutEdition,
          batch: rolloutBatch,
          source: hiSource,
          entries: hiEntries.filter(ch2To18Filter),
          adminUser,
          reviewComment: 'Saral Geeta 1912 Hindi (L.N. Garde, Public Domain OCR Draft) — human Hindi proofreading required.',
        }),
      },
    };

    await refreshBatchCoverage(pilotBatch._id);
    await refreshBatchCoverage(rolloutBatch._id);

    await AuditLog.create({
      userId: adminUser._id,
      action: 'MULTILINGUAL_GITA_STAGED_IN_REVIEW',
      targetEntity: 'Scripture',
      targetId: gita._id,
      metadata: {
        totalsParsed: { te: teEntries.length, sa: saEntries.length, hi: hiEntries.length },
        results,
      },
      ipAddress: '127.0.0.1',
    });

    console.log('\n════════════════════════════════════════════════════════════════════');
    console.log('MULTILINGUAL GITA STAGING SUMMARY (STRICTLY IN_REVIEW — NOT AUTO-PUBLISHED)');
    console.log('════════════════════════════════════════════════════════════════════');
    console.log('Parsed entries -> TE (1911 PD):', teEntries.length, '/ 700 | SA Tika (CC BY-SA 4.0):', saEntries.length, '/ 700 | HI (1912 PD OCR Draft):', hiEntries.length, '/ 700');
    console.log('Staging delta ->', JSON.stringify(results));
  } finally {
    await mongoose.disconnect();
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[Multilingual Stage Error]', err);
    process.exit(1);
  });
