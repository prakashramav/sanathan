/**
 * Ingestion Script for Complete Scriptures
 * Ingests a complete book from starting to ending (all chapters and passages) into the database.
 * 
 * Usage:
 *   node scripts/ingest-book.js <path-to-book.json>
 */

const fs = require('fs');
const path = require('path');
const mongoose = require('../backend/node_modules/mongoose');
const dotenv = require('../backend/node_modules/dotenv');

dotenv.config({ path: path.resolve(__dirname, '../backend/.env') });

const {
  ScriptureCategory,
  Scripture,
  Edition,
  Chapter,
  Passage,
  Translation,
  Commentary,
} = require('../backend/src/models');

const ingestBook = async (filePath) => {
  if (!filePath) {
    console.error('Usage: node scripts/ingest-book.js <path-to-book.json>');
    process.exit(1);
  }

  const resolvedPath = path.resolve(process.cwd(), filePath);
  if (!fs.existsSync(resolvedPath)) {
    console.error(`File not found: ${resolvedPath}`);
    process.exit(1);
  }

  const rawData = fs.readFileSync(resolvedPath, 'utf8');
  const bookData = JSON.parse(rawData);

  const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/sanatana_dharma';
  console.log(`[Ingest] Connecting to MongoDB at ${mongoUri}...`);
  await mongoose.connect(mongoUri);
  console.log('[Ingest] Connected.');

  try {
    // 1. Resolve or Create Category
    let category = await ScriptureCategory.findOne({ slug: bookData.scripture.categorySlug || 'itihasas' });
    if (!category) {
      category = await ScriptureCategory.create({
        name: bookData.scripture.categoryName || 'Sacred Scripture',
        slug: bookData.scripture.categorySlug || 'sacred-scriptures',
        traditionalClassification: 'Shruti',
      });
    }

    // 2. Resolve or Create Scripture
    let scripture = await Scripture.findOne({ slug: bookData.scripture.slug });
    if (!scripture) {
      scripture = await Scripture.create({
        ...bookData.scripture,
        categoryId: category._id,
        status: 'PUBLISHED',
      });
      console.log(`[Ingest] Created Scripture: ${scripture.title}`);
    } else {
      console.log(`[Ingest] Found existing Scripture: ${scripture.title}`);
    }

    // 3. Resolve or Create Edition
    let edition = await Edition.findOne({ scriptureId: scripture._id, isDefault: true });
    if (!edition) {
      edition = await Edition.create({
        scriptureId: scripture._id,
        name: bookData.edition?.name || 'Standard Authorized Recension',
        editor: bookData.edition?.editor || 'Traditional Scholarly Committee',
        publisher: bookData.edition?.publisher || 'Public Domain / Heritage Repository',
        publicationYear: bookData.edition?.publicationYear || null,
        copyrightStatus: bookData.edition?.copyrightStatus || 'PUBLIC_DOMAIN',
        spdxLicenseId: bookData.edition?.spdxLicenseId || 'CC-PD-Mark',
        verificationStatus: bookData.edition?.verificationStatus || 'VERIFIED',
        isDefault: true,
        status: 'PUBLISHED',
      });
    } else {
      Object.assign(edition, {
        publicationYear: bookData.edition?.publicationYear ?? edition.publicationYear,
        copyrightStatus: bookData.edition?.copyrightStatus || edition.copyrightStatus,
        spdxLicenseId: bookData.edition?.spdxLicenseId || edition.spdxLicenseId,
        verificationStatus: bookData.edition?.verificationStatus || edition.verificationStatus,
      });
      await edition.save();
    }

    let totalPassagesIngested = 0;

    // 4. Ingest Chapters and Passages sequentially from starting to ending
    for (const chData of bookData.chapters) {
      let chapter = await Chapter.findOne({
        scriptureId: scripture._id,
        chapterNumber: chData.chapterNumber,
      });

      if (!chapter) {
        chapter = await Chapter.create({
          scriptureId: scripture._id,
          editionId: edition._id,
          chapterNumber: chData.chapterNumber,
          title: chData.title,
          transliteratedTitle: chData.transliteratedTitle || '',
          sanskritTitle: chData.sanskritTitle || '',
          summary: chData.summary || '',
          passageCount: chData.passages ? chData.passages.length : 0,
          order: chData.chapterNumber,
        });
      }

      console.log(`[Ingest] Processing Chapter ${chapter.chapterNumber}: ${chapter.title}...`);

      if (chData.passages && Array.isArray(chData.passages)) {
        for (const pData of chData.passages) {
          let passage = await Passage.findOne({
            chapterId: chapter._id,
            passageNumber: pData.passageNumber,
          });

          if (!passage) {
            passage = await Passage.create({
              scriptureId: scripture._id,
              editionId: edition._id,
              chapterId: chapter._id,
              passageNumber: pData.passageNumber,
              displayReference: pData.displayReference || `${scripture.slug.toUpperCase()} ${chapter.chapterNumber}.${pData.passageNumber}`,
              passageType: pData.passageType || 'Shloka',
              sanskritText: pData.sanskritText,
              transliteration: pData.transliteration,
              teluguScript: pData.teluguScript || '',
              wordByWordMeaning: pData.wordByWordMeaning || [],
              meter: pData.meter || 'Anushtup',
              deity: pData.deity || '',
              rishi: pData.rishi || '',
              sourceCitation: pData.sourceCitation || edition.name,
              verificationStatus: 'VERIFIED',
              status: 'PUBLISHED',
            });
            totalPassagesIngested++;
          } else if (pData.wordByWordMeaning && (!passage.wordByWordMeaning || passage.wordByWordMeaning.length === 0)) {
            passage.wordByWordMeaning = pData.wordByWordMeaning;
            if (pData.deity) passage.deity = pData.deity;
            if (pData.rishi) passage.rishi = pData.rishi;
            await passage.save();
          }

          // Translations (upsert missing languages idempotently)
          if (pData.translations && Array.isArray(pData.translations)) {
            for (const tData of pData.translations) {
              const existsT = await Translation.findOne({
                passageId: passage._id,
                language: tData.language,
                translator: tData.translator || 'Attributed Traditional Scholar',
              });
              if (!existsT) {
                await Translation.create({
                  passageId: passage._id,
                  language: tData.language,
                  translatedText: tData.translatedText,
                  translationType: tData.translationType || 'Scholarly',
                  translator: tData.translator || 'Attributed Traditional Scholar',
                  attributionSource: tData.attributionSource || edition.publisher,
                  publicationYear: tData.publicationYear || edition.publicationYear || null,
                  copyrightStatus: tData.copyrightStatus || edition.copyrightStatus || 'PUBLIC_DOMAIN',
                  spdxLicenseId: tData.spdxLicenseId || edition.spdxLicenseId || 'CC-PD-Mark',
                  verificationStatus: 'VERIFIED',
                  status: 'PUBLISHED',
                });
              }
            }
          }

          // Commentaries (stored as separate Commentary records)
          if (pData.commentaries && Array.isArray(pData.commentaries)) {
            for (const cData of pData.commentaries) {
              const existsC = await Commentary.findOne({
                passageId: passage._id,
                author: cData.author,
                workTitle: cData.workTitle,
                language: cData.language,
              });
              if (!existsC) {
                await Commentary.create({
                  scriptureId: scripture._id,
                  passageId: passage._id,
                  editionId: edition._id,
                  language: cData.language,
                  author: cData.author,
                  tradition: cData.tradition || 'Advaita Vedanta',
                  workTitle: cData.workTitle,
                  commentaryText: cData.commentaryText,
                  publisher: cData.publisher || edition.publisher,
                  publicationYear: cData.publicationYear || null,
                  copyrightStatus: cData.copyrightStatus || 'PUBLIC_DOMAIN',
                  spdxLicenseId: cData.spdxLicenseId || 'CC-PD-Mark',
                  verificationStatus: 'VERIFIED',
                  status: 'PUBLISHED',
                });
              }
            }
          }
        }
      }
    }

    console.log(`\n======================================================`);
    console.log(`[Ingest Success] Complete book '${scripture.title}' ingested!`);
    console.log(`Total Chapters: ${bookData.chapters.length}`);
    console.log(`Total Passages Ingested: ${totalPassagesIngested}`);
    console.log(`======================================================\n`);

    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error('[Ingest Error]:', error);
    process.exit(1);
  }
};

const targetFile = process.argv[2];
ingestBook(targetFile);
