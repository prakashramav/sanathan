const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const {
  User,
  ScriptureCategory,
  Scripture,
  Edition,
  Chapter,
  Passage,
  Translation,
  Commentary,
  AudioRecording,
  ReadingPlan,
  Plan,
} = require('../src/models');

const ishaData = require('../../data/scriptures/isha-upanishad.json');
const gitaCoreData = require('../../data/scriptures/bhagavad-gita-core.json');
const rigvedaData = require('../../data/scriptures/rigveda-samhita.json');

const runSeed = async () => {
  console.log('[Seed] Inserting authentic scriptures...');

  // Clean existing collections
  await Promise.all([
    User.deleteMany({}),
    ScriptureCategory.deleteMany({}),
    Scripture.deleteMany({}),
    Edition.deleteMany({}),
    Chapter.deleteMany({}),
    Passage.deleteMany({}),
    Translation.deleteMany({}),
    Commentary.deleteMany({}),
    AudioRecording.deleteMany({}),
    ReadingPlan.deleteMany({}),
    Plan.deleteMany({}),
  ]);

  // 1. Create Default Users (Admin, Scholar Reviewer, Regular User)
  const salt = await bcrypt.genSalt(10);
  const adminPassword = await bcrypt.hash('Admin@Sanatana2026', salt);
  const userPassword = await bcrypt.hash('User@Sanatana2026', salt);

  await User.create({
    name: 'Dr. Vidya Bhushan',
    email: 'admin@sanatana-dharma.org',
    passwordHash: adminPassword,
    role: 'admin',
    isEmailVerified: true,
    preferences: { preferredLanguage: 'sa', scriptPreference: 'devanagari', theme: 'parchment', fontSize: 18 },
  });

  await User.create({
    name: 'Acharya Ramanathan',
    email: 'reviewer@sanatana-dharma.org',
    passwordHash: adminPassword,
    role: 'reviewer',
    isEmailVerified: true,
    preferences: { preferredLanguage: 'te', scriptPreference: 'telugu', theme: 'light', fontSize: 18 },
  });

  await User.create({
    name: 'Arjun Sharma',
    email: 'user@sanatana-dharma.org',
    passwordHash: userPassword,
    role: 'user',
    isEmailVerified: true,
    preferences: { preferredLanguage: 'en', scriptPreference: 'iast', theme: 'parchment', fontSize: 18 },
  });

  // 2. Categories
  const catItihasa = await ScriptureCategory.create({
    name: 'Itihasas',
    slug: 'itihasas',
    sanskritName: 'इतिहास',
    description: 'The monumental historical epics capturing profound moral, philosophical, and spiritual dialogues.',
    traditionalClassification: 'Itihasa',
    displayOrder: 1,
    icon: 'scroll',
  });

  const catUpanishad = await ScriptureCategory.create({
    name: 'Upanishads',
    slug: 'upanishads',
    sanskritName: 'उपनिषदः',
    description: 'The philosophical culmination of Vedic knowledge (Vedanta), revealing the nature of Brahman and Atman.',
    traditionalClassification: 'Shruti',
    displayOrder: 2,
    icon: 'sun',
  });

  const catVeda = await ScriptureCategory.create({
    name: 'Vedic Literature',
    slug: 'vedic-literature',
    sanskritName: 'वैदिकवाङ्मयम्',
    description: 'The eternal revealed foundation of Sanatana Dharma: Rigveda, Yajurveda, Samaveda, and Atharvaveda.',
    traditionalClassification: 'Shruti',
    displayOrder: 3,
    icon: 'flame',
  });

  await ScriptureCategory.create({
    name: 'Puranas',
    slug: 'puranas',
    sanskritName: 'पुराणानि',
    description: 'The 18 Mahapuranas and Upapuranas elaborating cosmology, divine lila, genealogy, and dharma.',
    traditionalClassification: 'Purana',
    displayOrder: 4,
    icon: 'compass',
  });

  await ScriptureCategory.create({
    name: 'Darshanas',
    slug: 'darshanas',
    sanskritName: 'षड्दर्शनानि',
    description: 'The six classical schools of Indian philosophy: Nyaya, Vaisheshika, Samkhya, Yoga, Mimamsa, and Vedanta.',
    traditionalClassification: 'Darshana',
    displayOrder: 5,
    icon: 'eye',
  });

  await ScriptureCategory.create({
    name: 'Upavedas',
    slug: 'upavedas',
    sanskritName: 'उपवेदाः',
    description: 'The four auxiliary Vedic sciences of life, martial strategy, music and dramaturgy, and polity/architecture: Ayurveda, Dhanurveda, Gandharvaveda, and Arthashastra-Sthapatyaveda.',
    traditionalClassification: 'Upaveda',
    displayOrder: 6,
    icon: 'compass',
  });

  await ScriptureCategory.create({
    name: 'Vedangas',
    slug: 'vedangas',
    sanskritName: 'वेदाङ्गानि',
    description: 'The six auxiliary limbs of the Vedas preserving Vedic phonetics (Siksha), meter (Chandas), grammar (Vyakarana), etymology (Nirukta), ritual and geometry (Kalpa), and astronomy (Jyotisha).',
    traditionalClassification: 'Vedanga',
    displayOrder: 7,
    icon: 'scroll',
  });

  // 3. Scriptures
  const gita = await Scripture.create({
    title: 'Bhagavad Gita',
    transliteratedTitle: 'Śrīmadbhagavadgītā',
    sanskritTitle: 'श्रीमद्भगवद्गीता',
    slug: 'bhagavad-gita',
    categoryId: catItihasa._id,
    description: 'The sublime dialogue between Bhagavan Sri Krishna and Arjuna on the battlefield of Kurukshetra, illuminating Karma, Bhakti, and Jnana Yoga.',
    traditionalAuthor: 'Maharshi Veda Vyasa',
    estimatedPeriod: 'c. 3000 BCE / Mahabharata Bhishma Parva',
    structuralType: 'ChapterVerse',
    status: 'PUBLISHED',
    totalChapters: 18,
    totalPassages: 700,
    coverImageUrl: '/images/covers/bhagavad-gita.jpg',
    isFeatured: true,
    displayOrder: 1,
  });

  const isha = await Scripture.create({
    title: 'Isha Upanishad',
    transliteratedTitle: 'Īśāvāsyopaniṣad',
    sanskritTitle: 'ईशावास्योपनिषद्',
    slug: 'isha-upanishad',
    categoryId: catUpanishad._id,
    description: 'The 40th chapter of the Shukla Yajurveda Samhita, celebrated for its profound synthesis of action, knowledge, and cosmic unity.',
    traditionalAuthor: 'Shukla Yajurveda Tradition',
    estimatedPeriod: 'Vedic Antiquity',
    structuralType: 'ChapterVerse',
    status: 'PUBLISHED',
    totalChapters: 1,
    totalPassages: 18,
    coverImageUrl: '/images/covers/upanishads.jpg',
    isFeatured: true,
    displayOrder: 2,
  });

  const rigveda = await Scripture.create({
    title: 'Rigveda Samhita',
    transliteratedTitle: 'Ṛgveda Saṁhitā',
    sanskritTitle: 'ऋग्वेदसंहिता',
    slug: 'rigveda-samhita',
    categoryId: catVeda._id,
    description: 'The oldest sacred scripture of humanity, containing 10 Mandalas of divine hymns revealed to the ancient Vedic Rishis.',
    traditionalAuthor: 'Vedic Rishis',
    estimatedPeriod: 'Eternal / Apaurusheya',
    structuralType: 'MandalaSuktaMantra',
    status: 'PUBLISHED',
    totalChapters: 10,
    totalPassages: 10552,
    coverImageUrl: '/images/covers/rigveda.jpg',
    isFeatured: true,
    displayOrder: 3,
  });

  // 4. Editions
  const gitaEdition = await Edition.create({
    scriptureId: gita._id,
    name: gitaCoreData.edition.name,
    editor: gitaCoreData.edition.editor,
    publisher: gitaCoreData.edition.publisher,
    publicationYear: gitaCoreData.edition.publicationYear,
    copyrightStatus: gitaCoreData.edition.copyrightStatus,
    spdxLicenseId: gitaCoreData.edition.spdxLicenseId,
    verificationStatus: 'VERIFIED',
    isDefault: true,
    status: 'PUBLISHED',
  });

  const ishaEdition = await Edition.create({
    scriptureId: isha._id,
    name: ishaData.edition.name,
    editor: ishaData.edition.editor,
    publisher: ishaData.edition.publisher,
    publicationYear: ishaData.edition.publicationYear,
    copyrightStatus: ishaData.edition.copyrightStatus,
    spdxLicenseId: ishaData.edition.spdxLicenseId,
    verificationStatus: 'VERIFIED',
    isDefault: true,
    status: 'PUBLISHED',
  });

  const rvEdition = await Edition.create({
    scriptureId: rigveda._id,
    name: rigvedaData.edition.name,
    editor: rigvedaData.edition.editor,
    publisher: rigvedaData.edition.publisher,
    publicationYear: rigvedaData.edition.publicationYear,
    copyrightStatus: rigvedaData.edition.copyrightStatus,
    spdxLicenseId: rigvedaData.edition.spdxLicenseId,
    verificationStatus: 'VERIFIED',
    isDefault: true,
    status: 'PUBLISHED',
  });

  // 5. Chapters - Seed all 18 chapters of Bhagavad Gita
  const gitaChaptersData = [
    { num: 1, title: 'Arjuna Vishada Yoga', trans: 'Arjunaviṣādayogaḥ', sa: 'अर्जुनविषादयोगः', count: 47, summary: 'The despondency of Arjuna upon seeing teachers and kinsmen drawn up for mutual destruction.' },
    { num: 2, title: 'Sankhya Yoga', trans: 'Sāṅkhyayogaḥ', sa: 'साङ्ख्ययोगः', count: 72, summary: 'The Yoga of Knowledge, the eternal immortality of the Atman, and Nishkama Karma Yoga.' },
    { num: 3, title: 'Karma Yoga', trans: 'Karmayogaḥ', sa: 'कर्मयोगः', count: 43, summary: 'The discipline of selfless action for the welfare of the world (Lokasangraha).' },
    { num: 4, title: 'Jnana Karma Sannyasa Yoga', trans: 'Jñānakarmasannyāsayogaḥ', sa: 'ज्ञानकर्मसंन्यासयोगः', count: 42, summary: 'The secret of divine descent (Avatara), knowledge sacrifice, and the fire of wisdom.' },
    { num: 5, title: 'Karma Sannyasa Yoga', trans: 'Karmasannyāsayogaḥ', sa: 'कर्मसंन्यासयोगः', count: 29, summary: 'The harmony of action and contemplation, seeing inaction in action and action in inaction.' },
    { num: 6, title: 'Atmasanyama / Dhyana Yoga', trans: 'Ātmasaṁyamayogaḥ', sa: 'आत्मसंयमयोगः', count: 47, summary: 'The practice of meditation, control of the mind, and the state of steady contemplation.' },
    { num: 7, title: 'Jnana Vijnana Yoga', trans: 'Jñānavijñānayogaḥ', sa: 'ज्ञानविज्ञानयोगः', count: 30, summary: 'The higher and lower natures of the Divine, the four types of virtuous devotees.' },
    { num: 8, title: 'Akshara Brahma Yoga', trans: 'Akṣarabrahmayogaḥ', sa: 'अक्षरब्रह्मयोगः', count: 28, summary: 'The Yoga of the Imperishable Absolute and the journey of the departing soul.' },
    { num: 9, title: 'Raja Vidya Raja Guhya Yoga', trans: 'Rājavidyārājaguhyayogaḥ', sa: 'राजविद्याराजगुह्ययोगः', count: 34, summary: 'The Sovereign Science and Sovereign Secret: devotion, grace, and cosmic presence.' },
    { num: 10, title: 'Vibhuti Yoga', trans: 'Vibhūtiyogaḥ', sa: 'विभूतियोगः', count: 42, summary: 'The divine splendours and manifestations of God in all creations.' },
    { num: 11, title: 'Vishvarupa Darshana Yoga', trans: 'Viśvarūpadarśanayogaḥ', sa: 'विश्वरूपदर्शनयोगः', count: 55, summary: 'The vision of the Cosmic Form encompassing all worlds, time, and space.' },
    { num: 12, title: 'Bhakti Yoga', trans: 'Bhaktiyogaḥ', sa: 'भक्तियोगः', count: 20, summary: 'The Yoga of pure devotion, loving surrender, and the attributes of the beloved devotee.' },
    { num: 13, title: 'Kshetra Kshetrajna Vibhaga Yoga', trans: 'Kṣetrakṣetrajñavibhāgayogaḥ', sa: 'क्षेत्रक्षेत्रज्ञविभागयोगः', count: 34, summary: 'The distinction between the field of Nature and the Knower of the Field.' },
    { num: 14, title: 'Gunatraya Vibhaga Yoga', trans: 'Guṇatrayavibhāgayogaḥ', sa: 'गुणत्रयविभागयोगः', count: 27, summary: 'The three modes of material nature: Sattva, Rajas, and Tamas.' },
    { num: 15, title: 'Purushottama Yoga', trans: 'Puruṣottamayogaḥ', sa: 'पुरुषोत्तमयोगः', count: 20, summary: 'The eternal Ashvattha tree of cosmos and the Supreme Person.' },
    { num: 16, title: 'Daivasura Sampad Vibhaga Yoga', trans: 'Daivāsurasampadvibhāgayogaḥ', sa: 'दैवासुरसम्पद्विभागयोगः', count: 24, summary: 'The distinction between divine virtues and demonic bondages.' },
    { num: 17, title: 'Shraddhatraya Vibhaga Yoga', trans: 'Śraddhātrayavibhāgayogaḥ', sa: 'श्रद्धात्रयविभागयोगः', count: 28, summary: 'The threefold division of faith and the sacred mantra OM TAT SAT.' },
    { num: 18, title: 'Moksha Sannyasa Yoga', trans: 'Mokṣasannyāsayogaḥ', sa: 'मोक्षसंन्यासयोगः', count: 78, summary: 'The ultimate culmination: surrender all dharmas unto Me alone.' }
  ];

  const gitaChaptersMap = {};
  for (const c of gitaChaptersData) {
    const created = await Chapter.create({
      scriptureId: gita._id,
      editionId: gitaEdition._id,
      chapterNumber: c.num,
      title: c.title,
      transliteratedTitle: c.trans,
      sanskritTitle: c.sa,
      summary: c.summary,
      passageCount: c.count,
      order: c.num,
    });
    gitaChaptersMap[c.num] = created;
  }

  const gitaCh1 = gitaChaptersMap[1];
  const gitaCh2 = gitaChaptersMap[2];
  const gitaCh4 = gitaChaptersMap[4];

  const ishaCh1 = await Chapter.create({
    scriptureId: isha._id,
    editionId: ishaEdition._id,
    chapterNumber: 1,
    title: 'Isha Upanishad (Complete 18 Mantras)',
    transliteratedTitle: 'Īśāvāsya Samhitopaniṣad',
    sanskritTitle: 'ईशावास्योपनिषद् सम्पूर्णम्',
    summary: 'The complete 18 mantras of the Isha Upanishad from Verse 1 to Verse 18, revealing the all-pervasive Ishvara.',
    passageCount: 18,
    order: 1,
  });

  const rvCh3 = await Chapter.create({
    scriptureId: rigveda._id,
    editionId: rvEdition._id,
    chapterNumber: 3,
    title: 'Mandala 3 - Vishvamitra Rishi',
    transliteratedTitle: 'Tṛtīya Maṇḍala',
    sanskritTitle: 'तृतीयं मण्डलम्',
    summary: 'Hymns to Agni, Indra, and Savitr revealed to Rishi Vishvamitra.',
    passageCount: 62,
    order: 3,
  });

  // 6. Passages - Helper to seed passage + translations + separate commentaries
  const seedPassageWithMetadata = async (scriptureDoc, editionDoc, chapterDoc, p) => {
    const passage = await Passage.create({
      scriptureId: scriptureDoc._id,
      editionId: editionDoc._id,
      chapterId: chapterDoc._id,
      passageNumber: p.passageNumber,
      displayReference: p.displayReference,
      passageType: p.passageType || 'Shloka',
      sanskritText: p.sanskritText,
      transliteration: p.transliteration,
      teluguScript: p.teluguScript || '',
      wordByWordMeaning: p.wordByWordMeaning || [],
      meter: p.meter || 'Anushtup',
      deity: p.deity || '',
      rishi: p.rishi || '',
      sourceCitation: editionDoc.name,
      verificationStatus: 'VERIFIED',
      status: 'PUBLISHED',
    });

    if (p.translations && p.translations.length > 0) {
      await Translation.create(
        p.translations.map(t => ({
          passageId: passage._id,
          language: t.language,
          translatedText: t.translatedText,
          translationType: t.translationType || 'Scholarly',
          translator: t.translator,
          attributionSource: t.attributionSource,
          publicationYear: editionDoc.publicationYear || null,
          copyrightStatus: editionDoc.copyrightStatus || 'PUBLIC_DOMAIN',
          spdxLicenseId: editionDoc.spdxLicenseId || 'CC-PD-Mark',
          verificationStatus: 'VERIFIED',
          status: 'PUBLISHED',
        }))
      );
    }

    if (p.commentaries && p.commentaries.length > 0) {
      await Commentary.create(
        p.commentaries.map(c => ({
          scriptureId: scriptureDoc._id,
          passageId: passage._id,
          editionId: editionDoc._id,
          language: c.language,
          author: c.author,
          tradition: c.tradition || 'Advaita Vedanta',
          workTitle: c.workTitle,
          commentaryText: c.commentaryText,
          publisher: c.publisher || editionDoc.publisher,
          publicationYear: c.publicationYear || null,
          copyrightStatus: c.copyrightStatus || 'PUBLIC_DOMAIN',
          spdxLicenseId: c.spdxLicenseId || 'CC-PD-Mark',
          verificationStatus: 'VERIFIED',
          status: 'PUBLISHED',
        }))
      );
    }

    return passage;
  };

  // Seed Bhagavad Gita Core Verses (Ch 1, Ch 2, Ch 4)
  for (const ch of gitaCoreData.chapters) {
    const chapterDoc = gitaChaptersMap[ch.chapterNumber];
    if (!chapterDoc) continue;
    for (const p of ch.passages) {
      const passage = await seedPassageWithMetadata(gita, gitaEdition, chapterDoc, p);

      // Add audio recording for BG 2.47
      if (p.displayReference === 'BG 2.47') {
        await AudioRecording.create({
          passageId: passage._id,
          chapterId: chapterDoc._id,
          title: 'Bhagavad Gita 2.47 Recitation',
          audioUrl: 'https://archive.org/download/srimad-bhagavad-gita-recitation/ch02_v47.mp3',
          durationSeconds: 24,
          reciter: 'Vidwan K. Narayanaswami',
          tradition: 'Classical Chhandas Recitation',
          attribution: 'Sanskrit Heritage Chanting Archives',
          isPremiumOnly: false,
        });
      }
    }
  }

  // Seed Complete 18 Mantras of Isha Upanishad
  console.log('[Seed] Seeding complete 18 mantras of Isha Upanishad...');
  for (const p of ishaData.chapters[0].passages) {
    await seedPassageWithMetadata(isha, ishaEdition, ishaCh1, p);
  }

  // Rigveda 3.62.10 (Gayatri Mantra)
  for (const p of rigvedaData.chapters[0].passages) {
    const rv_gayatri = await seedPassageWithMetadata(rigveda, rvEdition, rvCh3, p);
    await AudioRecording.create({
      passageId: rv_gayatri._id,
      chapterId: rvCh3._id,
      title: 'Rigvedic Gayatri Mantra with Svara Accents',
      audioUrl: 'https://archive.org/download/vedic-chanting-rigveda/rv_03_062_10_gayatri.mp3',
      durationSeconds: 18,
      reciter: 'Veda Ghanapathigalu Vedic Academy',
      tradition: 'Traditional Vedic Svara Chanting',
      attribution: 'Vedic Preservation Trust Archive',
      isPremiumOnly: false,
    });
  }

  await ReadingPlan.create({
    title: 'Bhagavad Gita Essentials in 30 Days',
    slug: 'gita-essentials-30-days',
    description: 'Guided daily contemplation through key verses of Sankhya, Karma, Bhakti, and Jnana Yoga.',
    durationDays: 30,
    scriptureId: gita._id,
    difficulty: 'Beginner',
    isActive: true,
    dailyPortions: [
      { day: 1, title: 'Curiosity & Context on Kurukshetra', summary: 'Arjuna surveys both armies and seeks clarity.', passageRefs: ['BG 1.1', 'BG 1.2'] },
      { day: 2, title: 'The Immortality of Atman', summary: 'Krishna reveals the eternal nature of the Self.', passageRefs: ['BG 2.11', 'BG 2.20'] },
      { day: 3, title: 'The Glory of Selfless Action', summary: 'Nishkama Karma and equanimity in action.', passageRefs: ['BG 2.47', 'BG 2.48'] },
    ],
  });

  // Plans
  await Plan.create([
    {
      planId: 'free',
      name: 'Sadhaka (Free)',
      description: 'Explore authentic Sanskrit scriptures, multi-script Devanagari/Telugu/Hindi views, and core translations.',
      priceINR: 0,
      priceUSD: 0,
      interval: 'free',
      features: [
        'Access all published public-domain scriptures',
        'Devanagari, IAST, Telugu, Hindi & English translations',
        'Basic verse search and suggestions',
        'Personal bookmarks and reading progress',
        'Daily authenticated Shloka',
      ],
      isPopular: false,
    },
    {
      planId: 'monthly_pro',
      name: 'Jigyasu (Monthly Pro)',
      description: 'For dedicated spiritual practitioners, researchers, and Sanskrit scholars.',
      priceINR: 299,
      priceUSD: 4.99,
      interval: 'month',
      features: [
        'All Free tier features',
        'High-fidelity traditional audio recitations',
        'Full structured reading plans & study schedules',
        'Unlimited personal reflective notes with tagged collections',
        'Advanced morpho-syntactic search and word-by-word padavibhaga',
        'Ad-free uninterrupted scholarly reading',
      ],
      isPopular: true,
    },
    {
      planId: 'annual_pro',
      name: 'Acharya (Annual Pro)',
      description: 'Complete scripture access, preservation patron badge, and early access to newly digitized recensions.',
      priceINR: 2499,
      priceUSD: 39.99,
      interval: 'year',
      features: [
        'All Monthly Pro features',
        '2 Months Free with Annual Billing',
        'Offline reading and PDF export of critical notes',
        'Patron of Digital Scripture Preservation recognition',
        'Priority support for academic research inquiries',
      ],
      isPopular: false,
    },
  ]);

  console.log('[Seed] Seeding completed successfully.');
};

module.exports = runSeed;
