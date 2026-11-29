'use strict';

/**
 * Canonical Sad-Darsana Classical Corpus Catalog (11 Verified Treatises):
 *
 *  Core 6 Orthodox Sutra Canons + Samkhyakarika (7):
 *   1. Nyaya Sutras (Gautama — 5 Adhyayas / 10 Ahnikas) + Vidyabhusana (1913, SBH VIII) EN
 *   2. Vaisheshika Sutras (Kanada — 10 Adhyayas / 20 Ahnikas) + Nandalal Sinha (1923, SBH VI) EN
 *   3. Sankhya Sutras (Kapila — 6 Adhyayas) + Nandalal Sinha (1915, SBH XI) EN
 *   4. Sankhya Karika (Isvarakrsna — 72 Karikas) + Nandalal Sinha (1915, SBH XI) EN
 *   5. Patanjala Yoga Sutras (Patanjali — 4 Padas) + Charles Johnston (1912, en.wikisource) EN
 *   6. Purva Mimamsa Sutras (Jaimini — 12 Adhyayas / 60 Padas) + Mohan Lal Sandal (1923, SBH XXVII) EN
 *   7. Brahma Sutras / Vedanta Sutras (Badarayana — 4 Adhyayas / 16 Padas) + George Thibaut (1890–1896, SBE 34 & 38) EN
 *
 *  Three Classical School Primers (3):
 *   8. Tarkasangraha (Annambhatta — Nyaya-Vaisheshika) + J.R. Ballantyne (1876) EN
 *   9. Arthasangraha (Laugaksi Bhaskara — Purva Mimamsa) + George Thibaut (1882) EN
 *  10. Vedantasara (Sadananda Yogindra — Advaita Vedanta) + G.A. Jacob (1888) EN
 *
 *  Pan-Darshana Classical Compendium (1):
 *  11. Sarvadarshanasamgraha (Madhavacharya Vidyaranya — 16 Schools) + Cowell & Gough (1882) EN
 */
const DARSHANAS_CATALOG = [
  // ── 1. NYAYA ─────────────────────────────────────────────────────────────────
  {
    num: 1,
    key: 'nyaya_sutras',
    school: 'Nyaya',
    tier: 'Core Sutra',
    slug: 'nyaya-sutras',
    title: 'Nyaya Sutras',
    transliteratedTitle: 'Nyāyasūtrāṇi',
    sanskritTitle: 'न्यायसूत्राणि',
    saPrefix: 'न्यायसूत्राणि',
    fetchMode: 'prefix',
    structuralType: 'SutraPada',
    sectionType: 'Part',
    shortCode: 'NYS',
    traditionalAuthor: 'Maharshi Akshapada Gautama',
    estimatedPeriod: 'c. 6th–2nd Century BCE (5 Adhyayas / 10 Ahnikas)',
    description:
      'Foundational aphoristic treatise of the Nyaya school systematizing logic, epistemology (pramana), syllogistic debate, fallacies (hetvabhasa), and liberation through right knowledge.',
    displayOrder: 501,
    enSourceKey: 'vidyabhusana-1913-nyaya-en',
    enTranslatorLabel: 'Satis Chandra Vidyabhusana (1913, SBH Vol. VIII)',
    enArchiveIds: ['TheNyayaSutrasOfGotama'],
  },

  // ── 2. VAISHESHIKA ───────────────────────────────────────────────────────────
  {
    num: 2,
    key: 'vaisheshika_sutras',
    school: 'Vaisheshika',
    tier: 'Core Sutra',
    slug: 'vaisheshika-sutras',
    title: 'Vaisheshika Sutras',
    transliteratedTitle: 'Vaiśeṣikasūtram',
    sanskritTitle: 'वैशेषिकसूत्रम्',
    saPrefix: 'वैशेषिकसूत्रम्',
    fetchMode: 'exact',
    structuralType: 'SutraPada',
    sectionType: 'Part',
    shortCode: 'VSS',
    traditionalAuthor: 'Maharshi Kanada',
    estimatedPeriod: 'c. 6th–2nd Century BCE (10 Adhyayas / 20 Ahnikas)',
    description:
      'Foundational physics and ontological treatise of the Vaisheshika school classifying reality into fundamental categories (padarthas) and atomic cosmology (paramanuvada).',
    displayOrder: 502,
    enSourceKey: 'sinha-1923-vaisheshika-en',
    enTranslatorLabel: 'Nandalal Sinha (1923, SBH Vol. VI)',
    enArchiveIds: ['thevaiasesikasut00kanauoft'],
  },

  // ── 3 & 4. SANKHYA ───────────────────────────────────────────────────────────
  {
    num: 3,
    key: 'sankhya_sutras',
    school: 'Sankhya',
    tier: 'Core Sutra',
    slug: 'sankhya-sutras',
    title: 'Sankhya Sutras (Samkhyapravacana)',
    transliteratedTitle: 'Sāṅkhyapravacanasūtram',
    sanskritTitle: 'सांख्यदर्शनम्',
    saPrefix: 'सांख्यदर्शनम्',
    fetchMode: 'exact',
    structuralType: 'SutraPada',
    sectionType: 'Part',
    shortCode: 'SNS',
    traditionalAuthor: 'Maharshi Kapila Tradition',
    estimatedPeriod: 'Classical Sankhya Sutra Corpus (6 Adhyayas)',
    description:
      'Six-chapter aphoristic exposition of Sankhya dualism analyzing the liberation of pure consciousness (Purusha) from the evolutions of cosmic nature (Prakriti).',
    displayOrder: 503,
    enSourceKey: 'ballantyne-1885-sankhya-en',
    enTranslatorLabel: 'James R. Ballantyne (1885, Trubner Oriental Series)',
    enArchiveIds: ['sankhyaaphorisms032069mbp'],
  },
  {
    num: 4,
    key: 'sankhya_karika',
    school: 'Sankhya',
    tier: 'Core Classical Karika',
    slug: 'sankhya-karika',
    title: 'Sankhya Karika',
    transliteratedTitle: 'Sāṅkhyakārikā',
    sanskritTitle: 'सांख्यकारिका',
    saPrefix: 'सांख्यकारिका',
    fetchMode: 'exact',
    structuralType: 'ChapterVerse',
    sectionType: 'Part',
    shortCode: 'SNK',
    traditionalAuthor: 'Acharya Isvarakrsna',
    estimatedPeriod: 'c. 4th Century CE (72–73 Metrical Verses)',
    description:
      'Oldest surviving systematic text of classical Sankhya philosophy summarizing the three-fold suffering, three pramanas, 25 tattvas, and discriminative knowledge of Purusha and Prakriti.',
    displayOrder: 504,
    enSourceKey: 'sinha-1915-sankhya-en',
    enTranslatorLabel: 'Nandalal Sinha (1915, SBH Vol. XI)',
    enArchiveIds: ['thesamkhyaphilos00sinhuoft'],
  },

  // ── 5. YOGA ──────────────────────────────────────────────────────────────────
  {
    num: 5,
    key: 'patanjala_yogasutras',
    school: 'Yoga',
    tier: 'Core Sutra',
    slug: 'yoga-sutras',
    title: 'Yoga Sutras of Patanjali',
    transliteratedTitle: 'Pātañjalayogasūtram',
    sanskritTitle: 'योगसूत्रम्',
    saPrefix: 'योगसूत्रम्',
    fetchMode: 'prefix',
    structuralType: 'SutraPada',
    sectionType: 'Part',
    shortCode: 'PYS',
    traditionalAuthor: 'Maharshi Patanjali',
    estimatedPeriod: 'c. 2nd Century BCE – 4th Century CE (4 Padas / 195 Sutras)',
    description:
      'Foundational manual of Raja Yoga defining yoga as the cessation of mental modifications (citta-vritti-nirodha) across Samadhi, Sadhana, Vibhuti, and Kaivalya Padas.',
    displayOrder: 505,
    enSourceKey: 'johnston-1912-yogasutras-en',
    enTranslatorLabel: 'Charles Johnston (1912, en.wikisource.org)',
    enArchiveIds: [],
    enWikiTitles: [
      'Yoga Sutras/Book I',
      'Yoga Sutras/Book II',
      'Yoga Sutras/Book III',
      'Yoga Sutras/Book IV',
    ],
  },

  // ── 6. PURVA MIMAMSA ─────────────────────────────────────────────────────────
  {
    num: 6,
    key: 'purva_mimamsa_sutras',
    school: 'Purva Mimamsa',
    tier: 'Core Sutra',
    slug: 'purva-mimamsa-sutras',
    title: 'Purva Mimamsa Sutras',
    transliteratedTitle: 'Pūrvamīmāṁsāsūtram',
    sanskritTitle: 'मीमांसासूत्राणि',
    saPrefix: 'मीमांसासूत्राणि',
    fetchMode: 'exact',
    structuralType: 'SutraPada',
    sectionType: 'Part',
    shortCode: 'PMS',
    traditionalAuthor: 'Maharshi Jaimini',
    estimatedPeriod: 'c. 3rd–2nd Century BCE (12 Adhyayas / 60 Padas)',
    description:
      'Encyclopedic twelve-chapter foundation of Purva Mimamsa establishing Vedic hermeneutics (sabda-pramana), dharma as scriptural injunction (codana), and ritual syntax.',
    displayOrder: 506,
    enSourceKey: 'sandal-1923-mimamsa-en',
    enTranslatorLabel: 'Mohan Lal Sandal (1923–1925, SBH Vol. XXVII)',
    enArchiveIds: ['mimamsasutra00jaimuoft'],
  },

  // ── 7. VEDANTA (UTTARA MIMAMSA) ──────────────────────────────────────────────
  {
    num: 7,
    key: 'brahma_sutras',
    school: 'Vedanta (Uttara Mimamsa)',
    tier: 'Core Sutra',
    slug: 'brahma-sutras',
    title: 'Brahma Sutras (Vedanta Sutras)',
    transliteratedTitle: 'Brahmasūtram (Vedāntadarśanam)',
    sanskritTitle: 'वेदान्तदर्शनम् (ब्रह्मसूत्रम्)',
    saPrefix: 'वेदान्तदर्शनम्',
    fetchMode: 'prefix',
    structuralType: 'SutraPada',
    sectionType: 'Part',
    shortCode: 'BRS',
    traditionalAuthor: 'Maharshi Badarayana Vyasa',
    estimatedPeriod: 'c. 2nd Century BCE – 2nd Century CE (4 Adhyayas / 16 Padas)',
    description:
      'Paramount aphoristic synthesis of Upanishadic Vedanta across Samanvaya, Avirodha, Sadhana, and Phala Adhyayas establishing inquiry into Brahman (Athato Brahmajijnasa).',
    displayOrder: 507,
    enSourceKey: 'thibaut-1890-brahmasutras-en',
    enTranslatorLabel: 'George Thibaut (1890–1896, SBE Vols. 34 & 38)',
    enArchiveIds: ['vedntasutrastr01bdar', 'vedntasutrastr02bdar'],
  },

  // ── 8–10. CLASSICAL SCHOOL PRIMERS (3) ───────────────────────────────────────
  {
    num: 8,
    key: 'tarkasangraha',
    school: 'Nyaya-Vaisheshika',
    tier: 'Classical Primer',
    slug: 'tarkasangraha',
    title: 'Tarkasangraha',
    transliteratedTitle: 'Tarkasaṅgrahaḥ',
    sanskritTitle: 'तर्कसंग्रहः',
    saPrefix: 'तर्कसंग्रहः',
    fetchMode: 'exact',
    structuralType: 'ChapterVerse',
    sectionType: 'Part',
    shortCode: 'TKS',
    traditionalAuthor: 'Acharya Annambhatta',
    estimatedPeriod: 'c. 17th Century CE (Syncretic Nyaya-Vaisheshika Primer)',
    description:
      'Classical syncretic primer synthesizing Vaisheshika ontology (seven padarthas) with Nyaya epistemology (four pramanas, hetvabhasa) for foundational philosophical study.',
    displayOrder: 508,
    enSourceKey: 'ballantyne-1876-tarkasangraha-en',
    enTranslatorLabel: 'James R. Ballantyne (1876)',
    enArchiveIds: ['tarkasangrahaofa00annaiala'],
  },
  {
    num: 9,
    key: 'arthasangraha',
    school: 'Purva Mimamsa',
    tier: 'Classical Primer',
    slug: 'arthasangraha',
    title: 'Arthasangraha',
    transliteratedTitle: 'Arthasaṅgrahaḥ',
    sanskritTitle: 'अर्थसंग्रहः',
    saPrefix: 'अर्थसंग्रहः',
    fetchMode: 'exact',
    structuralType: 'ChapterVerse',
    sectionType: 'Part',
    shortCode: 'ARS',
    traditionalAuthor: 'Acharya Laugakshi Bhaskara',
    estimatedPeriod: 'c. 17th Century CE (Purva Mimamsa Primer)',
    description:
      'Concise introductory manual of Jaimini Purva Mimamsa expounding Vedic bhavana (shabdi & arthi), vidhi types, mantra, namadheya, nishedha, and arthavada.',
    displayOrder: 509,
    enSourceKey: null,
    enArchiveIds: [],
  },
  {
    num: 10,
    key: 'vedantasara',
    school: 'Vedanta (Advaita)',
    tier: 'Classical Primer',
    slug: 'vedantasara',
    title: 'Vedantasara',
    transliteratedTitle: 'Vedāntasāraḥ',
    sanskritTitle: 'वेदान्तसारः',
    saPrefix: 'वेदान्तसारः',
    fetchMode: 'exact',
    structuralType: 'ChapterVerse',
    sectionType: 'Part',
    shortCode: 'VDS',
    traditionalAuthor: 'Paramahamsa Sadananda Yogindra',
    estimatedPeriod: 'c. 15th–16th Century CE (Advaita Vedanta Primer)',
    description:
      'Beloved classical prakarana treatise systematically presenting Advaita Vedanta: adhikara-chatushtaya, adhyaropa-apavada, mahavakya exegesis, and jivanmukti.',
    displayOrder: 510,
    enSourceKey: 'jacob-1888-vedantasara-en',
    enTranslatorLabel: 'Major G. A. Jacob (1888, Trubner Oriental Series)',
    enArchiveIds: ['amanualofhindu00jacouoft'],
  },

  // ── 11. PAN-DARSHANA COMPENDIUM (1) ──────────────────────────────────────────
  {
    num: 11,
    key: 'sarvadarsana_samgraha',
    school: 'All Darshanas (Comparative)',
    tier: 'Classical Compendium',
    slug: 'sarvadarsana-samgraha',
    title: 'Sarvadarshanasamgraha',
    transliteratedTitle: 'Sarvadarśanasaṅgrahaḥ',
    sanskritTitle: 'सर्वदर्शनसंग्रहः',
    saPrefix: 'सर्वदर्शनसंग्रहः',
    fetchMode: 'prefix',
    structuralType: 'ChapterVerse',
    sectionType: 'Part',
    shortCode: 'SDS',
    traditionalAuthor: 'Madhavacharya Vidyaranya',
    estimatedPeriod: 'c. 14th Century CE (16 Philosophical Schools)',
    description:
      'Comprehensive classical compendium by Madhavacharya examining sixteen Indian philosophical systems from Charvaka, Bauddha, and Jaina through Nyaya, Mimamsa, Sankhya, Yoga, and Advaita Vedanta.',
    displayOrder: 511,
    enSourceKey: 'cowell-1882-sarvadarsana-en',
    enTranslatorLabel: 'E. B. Cowell & A. E. Gough (1882, Trubner Oriental Series)',
    enArchiveIds: ['thesarvadarsanas00madhuoft'],
  },
];

module.exports = { DARSHANAS_CATALOG };
