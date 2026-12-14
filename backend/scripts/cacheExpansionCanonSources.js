/**
 * cacheExpansionCanonSources.js
 *
 * Politely downloads and caches verified Sanskrit/Marathi-Devanagari Wikisource texts
 * and extracts verified local Purana/Itihasa canon subsets (Devi Mahatmyam & Anugita)
 * into `backend/storage/pilots/cache/expansion_canon/`.
 *
 * Enforces hard license block against GRETIL, Muktabodha, Gandharva-Nagaram/DSO,
 * and BY-NC / non-commercial sources before writing any cache file.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');
const { EXPANSION_CANON_CATALOG } = require('./lib/expansionCanonCatalog');
const { getAllPagesByPrefix, fetchWikiPagesBatched } = require('./lib/mediaWikiArchiveHelper');
const { Scripture, Chapter, Passage, Translation } = require('../src/models');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const CACHE_DIR = path.resolve(__dirname, '../storage/pilots/cache/expansion_canon');

const FORBIDDEN_LICENSE_RE =
  /MUKTABODHA|muktalib|BY-NC\s*4\.0|by-nc|gretil|uni-goettingen|fiindolo|non-commercial|noncommercial|गन्धर्व[-\s]*नगरम्|gandharva[-\s]*nagar|सन्स्क्रितर्छिवे|sanskritarchive|diCrunch/i;

function assertCleanProvenance(key, pages) {
  for (const p of pages) {
    const raw = String(p?.wikitext || '');
    const hit = raw.match(FORBIDDEN_LICENSE_RE);
    if (hit) {
      throw new Error(
        `LICENSE GUARDRAIL BLOCKED [${key}] on "${p.title}": matched "${hit[0]}". Exclude from ingestion!`
      );
    }
  }
}

async function fetchWikiEntry(entry) {
  const host = entry.host || 'sa.wikisource.org';
  let titles = [];
  if (entry.sourceMode === 'wikiExact') {
    titles = [entry.saPrefix];
  } else if (entry.sourceMode === 'wikiTitles') {
    titles = [...entry.wikiTitles];
  } else if (entry.sourceMode === 'wikiPrefix') {
    titles = await getAllPagesByPrefix(host, entry.saPrefix);
  }
  if (!titles.length) {
    throw new Error(`Zero Wikimedia pages resolved for [${entry.key}] on ${host}`);
  }
  const pages = await fetchWikiPagesBatched(host, titles, 8);
  assertCleanProvenance(entry.key, pages);
  const totalChars = pages.reduce((acc, p) => acc + (p.wikitext?.length || 0), 0);
  if (totalChars < 800) {
    throw new Error(`Suspiciously small content for [${entry.key}]: ${totalChars} chars`);
  }
  return { pages, totalChars };
}

async function exportLocalMongoExtract(entry) {
  const scripture = await Scripture.findOne({ slug: entry.extractFromSlug, status: 'PUBLISHED' }).lean();
  if (!scripture) {
    throw new Error(`Cannot extract [${entry.key}]: source slug "${entry.extractFromSlug}" not PUBLISHED.`);
  }

  let chapQuery = { scriptureId: scripture._id };
  if (entry.chapterRange) {
    chapQuery.chapterNumber = { $gte: entry.chapterRange[0], $lte: entry.chapterRange[1] };
  }
  if (entry.sectionNumberFilter !== undefined) {
    chapQuery.sectionNumber = entry.sectionNumberFilter;
  }
  if (entry.localChapterRange) {
    chapQuery.localChapterNumber = { $gte: entry.localChapterRange[0], $lte: entry.localChapterRange[1] };
  }

  const chapters = await Chapter.find(chapQuery).sort({ order: 1, chapterNumber: 1 }).lean();
  if (!chapters.length) {
    throw new Error(`Zero chapters found in "${entry.extractFromSlug}" for [${entry.key}].`);
  }

  const outChapters = [];
  let totalPassages = 0;
  let totalEn = 0;

  for (let i = 0; i < chapters.length; i += 1) {
    const srcCh = chapters[i];
    const srcPassages = await Passage.find({ chapterId: srcCh._id, status: 'PUBLISHED' })
      .sort({ passageNumber: 1 })
      .lean();
    const enTranslations = await Translation.find({
      passageId: { $in: srcPassages.map((p) => p._id) },
      language: 'en',
      status: 'PUBLISHED',
    }).lean();

    const enByPid = new Map();
    for (const tr of enTranslations) {
      if (!enByPid.has(String(tr.passageId))) enByPid.set(String(tr.passageId), tr);
    }

    const mappedPassages = srcPassages.map((p, idx) => {
      const enTr = enByPid.get(String(p._id));
      if (enTr) totalEn += 1;
      return {
        passageNumber: idx + 1,
        sanskritText: p.sanskritText,
        passageType: p.passageType || 'Shloka',
        meter: p.meter || 'Anushtup',
        enText: enTr ? enTr.translatedText : null,
        enTranslator: enTr ? enTr.translator : null,
        enAttributionSource: enTr ? enTr.attributionSource : null,
        enSpanIds: Array.isArray(enTr?.canonicalSpanIds) ? enTr.canonicalSpanIds : [],
        sourceVerseIndex: idx + 1,
      };
    });

    totalPassages += mappedPassages.length;
    outChapters.push({
      chapterNumber: i + 1,
      sourceChapterNumber: srcCh.localChapterNumber || srcCh.chapterNumber,
      title: `Adhyaya ${i + 1}`,
      sanskritTitle: srcCh.sanskritTitle || '',
      passages: mappedPassages,
    });
  }

  return {
    key: entry.key,
    slug: entry.slug,
    extractedFromSlug: entry.extractFromSlug,
    fetchedAt: new Date().toISOString(),
    chaptersCount: outChapters.length,
    passagesCount: totalPassages,
    enCount: totalEn,
    chapters: outChapters,
  };
}

async function run() {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const refresh = process.argv.includes('--refresh');
  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const onlySet = onlyArg ? new Set(onlyArg.slice(7).split(',').map((x) => x.trim())) : null;

  const selected = EXPANSION_CANON_CATALOG.filter((e) => !onlySet || onlySet.has(e.key) || onlySet.has(e.slug));
  console.log(`=== Caching Expansion Canon Sources (${selected.length} books, refresh=${refresh}) ===`);

  const localExtractQueue = [];

  for (const entry of selected) {
    if (entry.sourceMode === 'localMongoExtract') {
      localExtractQueue.push(entry);
      continue;
    }
    const outFile = path.join(CACHE_DIR, `sa_${entry.key}.json`);
    if (!refresh && fs.existsSync(outFile) && fs.statSync(outFile).size > 200) {
      const cached = JSON.parse(fs.readFileSync(outFile, 'utf8'));
      assertCleanProvenance(entry.key, cached.pages || []);
      console.log(`[Cache Hit] ${entry.num}. ${entry.key}: ${cached.pages?.length || 0} pages (${cached.totalChars || 0} chars)`);
      continue;
    }
    const { pages, totalChars } = await fetchWikiEntry(entry);
    fs.writeFileSync(
      outFile,
      JSON.stringify({ key: entry.key, slug: entry.slug, host: entry.host, fetchedAt: new Date().toISOString(), totalChars, pages }, null, 2),
      'utf8'
    );
    console.log(`[Cached] ${entry.num}. ${entry.key}: ${pages.length} pages (${totalChars} chars)`);
  }

  if (localExtractQueue.length > 0) {
    await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/sanatana_dharma');
    try {
      for (const entry of localExtractQueue) {
        const outFile = path.join(CACHE_DIR, `db_${entry.key}.json`);
        if (!refresh && fs.existsSync(outFile) && fs.statSync(outFile).size > 500) {
          const prev = JSON.parse(fs.readFileSync(outFile, 'utf8'));
          console.log(`[DB Cache Hit] ${entry.num}. ${entry.key}: ${prev.chaptersCount} chs, ${prev.passagesCount} passages, EN=${prev.enCount}`);
          continue;
        }
        const extracted = await exportLocalMongoExtract(entry);
        fs.writeFileSync(outFile, JSON.stringify(extracted, null, 2), 'utf8');
        console.log(`[DB Cached] ${entry.num}. ${entry.key}: ${extracted.chaptersCount} chs, ${extracted.passagesCount} passages, EN=${extracted.enCount}`);
      }
    } finally {
      await mongoose.disconnect();
    }
  }

  console.log('Done caching all Expansion Canon sources cleanly.');
}

run().catch((err) => {
  console.error('[Cache ExpansionCanon Error]:', err);
  process.exit(1);
});
