'use strict';

/**
 * Canonical structural metadata for All Four Vedas:
 *   1. Rigveda Samhita (Shakala — 10 Mandalas, 1,028 Suktas)
 *   2. Yajurveda Samhita (Shukla Vajasaneyi 40 Adhyayas + Krishna Taittiriya 7 Kandas / 44 Prapathakas)
 *   3. Samaveda Samhita (Kauthuma — Purvarchika + Aranyaka + Uttararchika)
 *   4. Atharvaveda Samhita (Shaunaka — 20 Kandas, ~730 Suktas)
 */

const RIGVEDA_MANDALAS = [
  { number: 1, suktas: 191, title: 'Mandala 1 (Shatarchin Seers)', translit: 'Prathama Maṇḍala', sa: 'प्रथमं मण्डलम्', desc: '191 hymns revealed to Madhucchanda, Medhatithi, Gotama, Kutsa, Kakshivat, Dirghatamas & Agastya' },
  { number: 2, suktas: 43, title: 'Mandala 2 (Gritsamada Family)', translit: 'Dvitīya Maṇḍala', sa: 'द्वितीयं मण्डलम्', desc: '43 hymns of the Gritsamada lineage praising Agni, Indra, Brihaspati & Rudra' },
  { number: 3, suktas: 62, title: 'Mandala 3 (Vishvamitra Family)', translit: 'Tṛtīya Maṇḍala', sa: 'तृतीयं मण्डलम्', desc: '62 hymns of Rishi Vishvamitra and lineage, culminating in Sukta 62 with the Gayatri Mantra' },
  { number: 4, suktas: 58, title: 'Mandala 4 (Vamadeva Family)', translit: 'Caturtha Maṇḍala', sa: 'चतुर्थं मण्डलम्', desc: '58 hymns revealed to Rishi Vamadeva Gautama celebrating Agni, Indra, Ashvins & Ribhus' },
  { number: 5, suktas: 87, title: 'Mandala 5 (Atri Family)', translit: 'Pañcama Maṇḍala', sa: 'पञ्चमं मण्डलम्', desc: '87 hymns of the Atri lineage addressing Agni, Maruts, Mitra-Varuna & Vishvedevas' },
  { number: 6, suktas: 75, title: 'Mandala 6 (Bharadvaja Family)', translit: 'Ṣaṣṭha Maṇḍala', sa: 'षष्ठं मण्डलम्', desc: '75 hymns of Rishi Bharadvaja Barhaspatya to Agni, Indra, Pushan & Sarasvati' },
  { number: 7, suktas: 104, title: 'Mandala 7 (Vasishtha Family)', translit: 'Saptama Maṇḍala', sa: 'सप्तमं मण्डलम्', desc: '104 hymns of Rishi Vasishtha Maitravaruni, featuring Varuna Suktas and Maha-Mrityunjaya (7.59.12)' },
  { number: 8, suktas: 103, title: 'Mandala 8 (Kanva & Angiras)', translit: 'Aṣṭama Maṇḍala', sa: 'अष्टमं मण्डलम्', desc: '103 Pragatha and lyric hymns of the Kanva and Angiras lineages (incl. Valakhilya)' },
  { number: 9, suktas: 114, title: 'Mandala 9 (Pavamana Soma)', translit: 'Navama Maṇḍala', sa: 'नवमं मण्डलम्', desc: '114 hymns dedicated exclusively to Soma Pavamana, purifying ecstatic wisdom' },
  { number: 10, suktas: 191, title: 'Mandala 10 (Cosmic & Philosophical Hymns)', translit: 'Daśama Maṇḍala', sa: 'दशमं मण्डलम्', desc: '191 late Vedic hymns including Purusha Sukta (10.90), Nasadiya (10.129), Hiranyagarbha (10.121) & Devi Sukta (10.125)' },
];

const YAJURVEDA_SECTIONS = [
  { number: 1, branch: 'SHUKLA', adhyayas: 40, title: 'Shukla Yajurveda (Vajasaneyi Samhita)', translit: 'Śukla Yajurveda — Vājasaneyi Saṁhitā', sa: 'शुक्लयजुर्वेदः — वाजसनेयिसंहिता', desc: 'Madhyandina Recension across 40 Adhyayas, including Rudradhyaya (Ch. 16) and Ishopanishad (Ch. 40)' },
  { number: 2, branch: 'KRISHNA', kanda: 1, prapathakas: 8, title: 'Krishna Yajurveda — Kanda 1 (Taittiriya)', translit: 'Kṛṣṇa Yajurveda — Kāṇḍa 1', sa: 'कृष्णयजुर्वेदः — तैत्तिरीयकाण्डम् १', desc: 'Taittiriya Samhita Kanda 1 (8 Prapathakas): Darsha-Purnamasa, Soma & Vajapeya rites' },
  { number: 3, branch: 'KRISHNA', kanda: 2, prapathakas: 6, title: 'Krishna Yajurveda — Kanda 2 (Taittiriya)', translit: 'Kṛṣṇa Yajurveda — Kāṇḍa 2', sa: 'कृष्णयजुर्वेदः — तैत्तिरीयकाण्डम् २', desc: 'Taittiriya Samhita Kanda 2 (6 Prapathakas): Kamya Pashus, Ishtis & Hautra' },
  { number: 4, branch: 'KRISHNA', kanda: 3, prapathakas: 5, title: 'Krishna Yajurveda — Kanda 3 (Taittiriya)', translit: 'Kṛṣṇa Yajurveda — Kāṇḍa 3', sa: 'कृष्णयजुर्वेदः — तैत्तिरीयकाण्डम् ३', desc: 'Taittiriya Samhita Kanda 3 (5 Prapathakas): Soma Upagrahana & supplemental yajna mantras' },
  { number: 5, branch: 'KRISHNA', kanda: 4, prapathakas: 7, title: 'Krishna Yajurveda — Kanda 4 (Taittiriya)', translit: 'Kṛṣṇa Yajurveda — Kāṇḍa 4', sa: 'कृष्णयजुर्वेदः — तैत्तिरीयकाण्डम् ४', desc: 'Taittiriya Samhita Kanda 4 (7 Prapathakas): Agnicayana & Sri Rudram Chamakam-Namakam' },
  { number: 6, branch: 'KRISHNA', kanda: 5, prapathakas: 7, title: 'Krishna Yajurveda — Kanda 5 (Taittiriya)', translit: 'Kṛṣṇa Yajurveda — Kāṇḍa 5', sa: 'कृष्णयजुर्वेदः — तैत्तिरीयकाण्डम् ५', desc: 'Taittiriya Samhita Kanda 5 (7 Prapathakas): Agnicayana Brahmana & altar contemplations' },
  { number: 7, branch: 'KRISHNA', kanda: 6, prapathakas: 6, title: 'Krishna Yajurveda — Kanda 6 (Taittiriya)', translit: 'Kṛṣṇa Yajurveda — Kāṇḍa 6', sa: 'कृष्णयजुर्वेदः — तैत्तिरीयकाण्डम् ६', desc: 'Taittiriya Samhita Kanda 6 (6 Prapathakas): Soma sacrifice exposition & Pravargya' },
  { number: 8, branch: 'KRISHNA', kanda: 7, prapathakas: 5, title: 'Krishna Yajurveda — Kanda 7 (Taittiriya)', translit: 'Kṛṣṇa Yajurveda — Kāṇḍa 7', sa: 'कृष्णयजुर्वेदः — तैत्तिरीयकाण्डम् ७', desc: 'Taittiriya Samhita Kanda 7 (5 Prapathakas): Ahina, Sattra & Ashvamedha' },
];

const ATHARVAVEDA_KANDAS = [
  { number: 1, title: 'Kanda 1', sa: 'काण्डम् १' },
  { number: 2, title: 'Kanda 2', sa: 'काण्डम् २' },
  { number: 3, title: 'Kanda 3', sa: 'काण्डम् ३' },
  { number: 4, title: 'Kanda 4', sa: 'काण्डम् ४' },
  { number: 5, title: 'Kanda 5', sa: 'काण्डम् ५' },
  { number: 6, title: 'Kanda 6', sa: 'काण्डम् ६' },
  { number: 7, title: 'Kanda 7', sa: 'काण्डम् ७' },
  { number: 8, title: 'Kanda 8', sa: 'काण्डम् ८' },
  { number: 9, title: 'Kanda 9', sa: 'काण्डम् ९' },
  { number: 10, title: 'Kanda 10', sa: 'काण्डम् १०' },
  { number: 11, title: 'Kanda 11', sa: 'काण्डम् ११' },
  { number: 12, title: 'Kanda 12 (Prithvi Sukta)', sa: 'काण्डम् १२' },
  { number: 13, title: 'Kanda 13 (Rohita)', sa: 'काण्डम् १३' },
  { number: 14, title: 'Kanda 14 (Vivaha)', sa: 'काण्डम् १४' },
  { number: 15, title: 'Kanda 15 (Vratya)', sa: 'काण्डम् १५' },
  { number: 16, title: 'Kanda 16', sa: 'काण्डम् १६' },
  { number: 17, title: 'Kanda 17', sa: 'काण्डम् १७' },
  { number: 18, title: 'Kanda 18 (Pitrimedha)', sa: 'काण्डम् १८' },
  { number: 19, title: 'Kanda 19', sa: 'काण्डम् १९' },
  { number: 20, title: 'Kanda 20 (Shastra)', sa: 'काण्डम् २०' },
];

module.exports = {
  RIGVEDA_MANDALAS,
  YAJURVEDA_SECTIONS,
  ATHARVAVEDA_KANDAS,
};
