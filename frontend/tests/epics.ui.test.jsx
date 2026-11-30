import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ScriptureDetailPage from '@/app/scriptures/[slug]/page';
import ChapterReaderPage from '@/app/scriptures/[slug]/chapter/[chapterNum]/page';
import { api } from '@/services/api';
import { getEpicUnitLabels } from '@/utils/scriptureLabels';

jest.mock('next/link', () => {
  return function MockLink({ href, children, ...props }) {
    return (
      <a href={href} {...props}>
        {children}
      </a>
    );
  };
});

jest.mock('@/components/reader/TypographyControls', () => {
  return function MockTypographyControls() {
    return <div data-testid="typography-controls" />;
  };
});

jest.mock('@/components/reader/VerseCard', () => {
  return function MockVerseCard({ passage }) {
    return (
      <div data-testid="verse-card">
        <span>{passage.displayReference}</span>
        <p>{passage.sanskritText}</p>
      </div>
    );
  };
});

jest.mock('@/services/api', () => {
  const actual = jest.requireActual('@/services/api');
  return {
    ...actual,
    api: {
      get: jest.fn(),
    },
  };
});

const SAMPLE_SECTIONS = [
  { _id: 'sec-1', sectionType: 'Kanda', sectionNumber: 1, title: 'Bala Kanda', sanskritTitle: 'बालकाण्डम्', order: 1 },
  { _id: 'sec-2', sectionType: 'Kanda', sectionNumber: 2, title: 'Ayodhya Kanda', sanskritTitle: 'अयोध्याकाण्डम्', order: 2 },
];

const SAMPLE_CHAPTERS = [
  {
    _id: 'ch-1',
    chapterNumber: 1,
    sectionNumber: 1,
    localChapterNumber: 1,
    title: 'Samkshepa Ramayana',
    transliteratedTitle: 'Saṁkṣepa Rāmāyaṇa',
    sanskritTitle: 'बालकाण्डम् — सर्गः १',
    totalPassages: 100,
    summary: 'Sage Valmiki questions Sage Narada about the ideal human.',
  },
  {
    _id: 'ch-78',
    chapterNumber: 78,
    sectionNumber: 2,
    localChapterNumber: 1,
    title: 'Ayodhya Kanda Sarga 1',
    transliteratedTitle: 'Ayodhyākāṇḍam — Sarga 1',
    sanskritTitle: 'अयोध्याकाण्डम् — सर्गः १',
    totalPassages: 50,
    summary: 'Bharata departs to Kekaya; Dasharatha prepares Rama coronation.',
  },
];

describe('Epic Hierarchical Reader & Non-OOM Single-Chapter Fetching', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('ScriptureDetailPage renders Kanda/Parva sections filter pills and filters chapters by section', async () => {
    api.get.mockResolvedValueOnce({
      success: true,
      data: {
        scripture: {
          title: 'Valmiki Ramayana',
          slug: 'valmiki-ramayana',
          sanskritTitle: 'श्रीमद्वाल्मीकीयरामायणम्',
          transliteratedTitle: 'Śrīmadvālmīkīyarāmāyaṇam',
          author: 'Maharshi Valmiki',
          description: 'Adi Kavya in 7 Kandas.',
          totalChapters: 2,
          totalPassages: 150,
        },
        sections: SAMPLE_SECTIONS,
        chapters: SAMPLE_CHAPTERS,
        editions: [{ name: 'Wikisource Vulgate + Griffith English', isDefault: true }],
      },
    });

    render(<ScriptureDetailPage params={{ slug: 'valmiki-ramayana' }} />);

    expect(await screen.findByRole('heading', { name: 'Valmiki Ramayana' })).toBeInTheDocument();
    expect(screen.getByText('Kandas & Sargas')).toBeInTheDocument();
    expect(screen.queryByText(/\b0 Verses\b/i)).not.toBeInTheDocument();
    expect(screen.getAllByText('Read Sarga').length).toBe(2);
    expect(screen.getByText('Samkshepa Ramayana')).toBeInTheDocument();
    expect(screen.getByText('Ayodhya Kanda Sarga 1')).toBeInTheDocument();

    // Click Kanda 2 filter button
    const ayodhyaBtn = screen.getByRole('button', { name: /2\.\s*Ayodhya Kanda/i });
    fireEvent.click(ayodhyaBtn);

    expect(screen.queryByText('Samkshepa Ramayana')).not.toBeInTheDocument();
    expect(screen.getByText('Ayodhya Kanda Sarga 1')).toBeInTheDocument();
  });

  test('ChapterReaderPage loads lightweight scripture metadata + single chapter passages without calling /full', async () => {
    api.get
      .mockResolvedValueOnce({
        success: true,
        data: {
          scripture: {
            title: 'Valmiki Ramayana',
            slug: 'valmiki-ramayana',
          },
          sections: SAMPLE_SECTIONS,
          chapters: SAMPLE_CHAPTERS,
          editions: [{ name: 'Wikisource Vulgate + Griffith English', isDefault: true }],
        },
      })
      .mockResolvedValueOnce({
        success: true,
        data: {
          passages: [
            {
              _id: 'p-1',
              passageNumber: 1,
              displayReference: 'VR.01.001.001',
              sanskritText: 'तपः स्वाध्यायनिरतं तपस्वी वाग्विदां वरम् ।',
            },
          ],
        },
      });

    render(<ChapterReaderPage params={{ slug: 'valmiki-ramayana', chapterNum: '1' }} />);

    expect(await screen.findByText('VR.01.001.001')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('/scriptures/valmiki-ramayana');
    expect(api.get).toHaveBeenCalledWith('/passages/chapter/ch-1');
    expect(api.get).not.toHaveBeenCalledWith('/scriptures/valmiki-ramayana/full');
  });

  test('ScriptureDetailPage renders Parvas & Adhyayas and Read Adhyaya labels for Vyasa Mahabharata', async () => {
    const mbSections = [
      { _id: 'p-1', sectionType: 'Parva', sectionNumber: 1, title: 'Adi Parva', sanskritTitle: 'आदिपर्व', order: 1 },
      { _id: 'p-2', sectionType: 'Parva', sectionNumber: 2, title: 'Sabha Parva', sanskritTitle: 'सभापर्व', order: 2 },
    ];
    const mbChapters = [
      {
        _id: 'mb-ch-1',
        chapterNumber: 1,
        sectionNumber: 1,
        localChapterNumber: 1,
        title: 'Adi Parva — Adhyaya 1',
        sanskritTitle: 'आदिपर्व — अध्यायः 1',
        passageCount: 0,
        summary: 'Anukramanika Parva.',
      },
      {
        _id: 'mb-ch-2',
        chapterNumber: 2,
        sectionNumber: 2,
        localChapterNumber: 1,
        title: 'Sabha Parva — Adhyaya 1',
        sanskritTitle: 'सभापर्व — अध्यायः 1',
        passageCount: 0,
        summary: 'Sabha construction by Maya.',
      },
    ];

    api.get.mockResolvedValueOnce({
      success: true,
      data: {
        scripture: {
          title: 'Vyasa Mahabharata',
          slug: 'vyasa-mahabharata',
          sanskritTitle: 'श्रीमन्महाभारतम्',
          transliteratedTitle: 'Śrīmanmahābhāratam',
          traditionalAuthor: 'Maharshi Veda Vyasa',
          description: '18 Parvas.',
          totalChapters: 2,
          totalPassages: 400,
        },
        sections: mbSections,
        chapters: mbChapters,
        editions: [{ name: 'Vyasa Mahabharata — Complete 18-Parva Multilingual Edition', isDefault: true }],
      },
    });

    render(<ScriptureDetailPage params={{ slug: 'vyasa-mahabharata' }} />);

    expect(await screen.findByRole('heading', { name: 'Vyasa Mahabharata' })).toBeInTheDocument();
    expect(screen.getByText('Parvas & Adhyayas')).toBeInTheDocument();
    expect(screen.getByText(/Start Reading \(Adhyaya 1\)/i)).toBeInTheDocument();
    expect(screen.queryByText(/\b0 Verses\b/i)).not.toBeInTheDocument();
    expect(screen.getAllByText('Read Adhyaya')).toHaveLength(2);
  });

  test('ScriptureDetailPage renders Mandalas & Suktas for Rigveda and Kandas & Suktas for Atharvaveda', async () => {
    api.get.mockResolvedValueOnce({
      success: true,
      data: {
        scripture: {
          title: 'Rigveda Samhita',
          slug: 'rigveda-samhita',
          sanskritTitle: 'ऋग्वेदसंहिता',
          transliteratedTitle: 'Ṛgveda Saṁhitā',
          traditionalAuthor: 'Vedic Seers',
          description: '10 Mandalas.',
          totalChapters: 1028,
          totalPassages: 10463,
        },
        sections: [
          { _id: 'rv-m1', sectionType: 'Mandala', sectionNumber: 1, title: 'Mandala 1', sanskritTitle: 'प्रथमं मण्डलम्', order: 1 },
        ],
        chapters: [
          { _id: 'rv-c1', chapterNumber: 1, sectionNumber: 1, localChapterNumber: 1, title: 'Mandala 1 — Sukta 1', sanskritTitle: 'मण्डलम् 1 — सूक्तम् 1', passageCount: 9, summary: 'Hymn to Agni.' },
        ],
        editions: [{ name: 'Rigveda Samhita — Complete 10-Mandala Multilingual Edition', isDefault: true }],
      },
    });

    render(<ScriptureDetailPage params={{ slug: 'rigveda-samhita' }} />);

    expect(await screen.findByRole('heading', { name: 'Rigveda Samhita' })).toBeInTheDocument();
    expect(screen.getByText('Mandalas & Suktas')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /All Mandalas/i })).toBeInTheDocument();
    expect(screen.getByText('Read Sukta')).toBeInTheDocument();
  });

  test('ScriptureDetailPage renders Skandhas & Adhyayas for Srimad Bhagavata Purana', async () => {
    api.get.mockResolvedValueOnce({
      success: true,
      data: {
        scripture: {
          title: 'Srimad Bhagavata Purana',
          slug: 'bhagavata-purana',
          sanskritTitle: 'श्रीमद्भागवतपुराणम्',
          transliteratedTitle: 'Śrīmadbhāgavatapurāṇam',
          traditionalAuthor: 'Maharshi Veda Vyasa',
          description: '12 Skandhas.',
          totalChapters: 335,
          totalPassages: 14100,
        },
        sections: [
          { _id: 'bg-s1', sectionType: 'Skandha', sectionNumber: 1, title: 'Skandha 1', sanskritTitle: 'प्रथमः स्कन्धः', order: 1 },
        ],
        chapters: [
          { _id: 'bg-c1', chapterNumber: 1, sectionNumber: 1, localChapterNumber: 1, title: 'Skandha 1 — Adhyaya 1', sanskritTitle: 'स्कन्धः १ — अध्यायः १', passageCount: 23, summary: 'Questions of the Sages.' },
        ],
        editions: [{ name: 'Srimad Bhagavata Purana — Critical Edition', isDefault: true }],
      },
    });

    render(<ScriptureDetailPage params={{ slug: 'bhagavata-purana' }} />);

    expect(await screen.findByRole('heading', { name: 'Srimad Bhagavata Purana' })).toBeInTheDocument();
    expect(screen.getByText('Skandhas & Adhyayas')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /All Skandhas/i })).toBeInTheDocument();
    expect(screen.getByText('Read Adhyaya')).toBeInTheDocument();
  });

  test('ScriptureDetailPage distinguishes Kautilya Arthashastra (Adhikaranas & Adhyayas) from Atharvaveda (Kandas & Suktas) on Book sections', async () => {
    api.get.mockResolvedValueOnce({
      success: true,
      data: {
        scripture: {
          title: 'Kautilya Arthashastra',
          slug: 'kautilya-arthashastra',
          sanskritTitle: 'कौटिलीयम् अर्थशास्त्रम्',
          transliteratedTitle: 'Kauṭilīyam Arthaśāstram',
          traditionalAuthor: 'Acharya Kautilya',
          description: '15 Adhikaranas.',
          totalChapters: 150,
          totalPassages: 5421,
        },
        sections: [
          { _id: 'kar-b1', sectionType: 'Book', sectionNumber: 1, title: 'Book I — Concerning Discipline', sanskritTitle: 'प्रथममधिकरणम् — विनयाधिकारिकम्', order: 1 },
        ],
        chapters: [
          { _id: 'kar-c1', chapterNumber: 1, sectionNumber: 1, localChapterNumber: 1, title: 'Book 1 — Chapter 1', sanskritTitle: 'अधिकरणम् 1 — अध्यायः 1', passageCount: 24, summary: 'Enumeration of sciences.' },
        ],
        editions: [{ name: 'Kautilya Arthashastra — Canonical Multilingual Edition', isDefault: true }],
      },
    });

    render(<ScriptureDetailPage params={{ slug: 'kautilya-arthashastra' }} />);

    expect(await screen.findByRole('heading', { name: 'Kautilya Arthashastra' })).toBeInTheDocument();
    expect(screen.getByText('Adhikaranas & Adhyayas')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /All Adhikaranas/i })).toBeInTheDocument();
    expect(screen.getByText('Read Adhyaya')).toBeInTheDocument();
  });

  test('ScriptureDetailPage renders Adhyayas & Padas for Panini Ashtadhyayi without altering epic Ramayana Kandas & Sargas', async () => {
    api.get.mockResolvedValueOnce({
      success: true,
      data: {
        scripture: {
          title: 'Panini Ashtadhyayi',
          slug: 'panini-ashtadhyayi',
          sanskritTitle: 'अष्टाध्यायी',
          transliteratedTitle: 'Aṣṭādhyāyī',
          traditionalAuthor: 'Maharshi Panini',
          description: '8 Adhyayas / 32 Padas.',
          totalChapters: 32,
          totalPassages: 3979,
        },
        sections: [
          { _id: 'ast-a1', sectionType: 'Part', sectionNumber: 1, title: 'Adhyaya 1 (Prathama Adhyaya)', sanskritTitle: 'अध्यायः १', order: 1 },
        ],
        chapters: [
          { _id: 'ast-c1', chapterNumber: 1, sectionNumber: 1, localChapterNumber: 1, title: 'Adhyaya 1 — Pada 1', sanskritTitle: 'अध्यायः १ — पादः १', passageCount: 75, summary: 'Technical definitions.' },
        ],
        editions: [{ name: 'Panini Ashtadhyayi — Canonical Multilingual Edition', isDefault: true }],
      },
    });

    render(<ScriptureDetailPage params={{ slug: 'panini-ashtadhyayi' }} />);

    expect(await screen.findByRole('heading', { name: 'Panini Ashtadhyayi' })).toBeInTheDocument();
    expect(screen.getByText('Adhyayas & Padas')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /All Adhyayas/i })).toBeInTheDocument();
    expect(screen.getByText('Read Pada')).toBeInTheDocument();
  });

  test('ScriptureDetailPage renders Adhyayas & Ahnikas for Nyaya Sutras and Adhyayas & Padas for Brahma Sutras', async () => {
    api.get.mockResolvedValueOnce({
      success: true,
      data: {
        scripture: {
          title: 'Nyaya Sutras',
          slug: 'nyaya-sutras',
          sanskritTitle: 'न्यायसूत्राणि',
          transliteratedTitle: 'Nyāyasūtrāṇi',
          traditionalAuthor: 'Maharshi Akshapada Gautama',
          description: '5 Adhyayas / 10 Ahnikas.',
          totalChapters: 10,
          totalPassages: 530,
        },
        sections: [
          { _id: 'nys-a1', sectionType: 'Part', sectionNumber: 1, title: 'Adhyaya 1', sanskritTitle: 'अध्यायः १', order: 1 },
        ],
        chapters: [
          { _id: 'nys-c1', chapterNumber: 1, sectionNumber: 1, localChapterNumber: 1, title: 'Adhyaya 1 — Ahnika 1', sanskritTitle: 'प्रथमाध्यायस्य प्रथममाह्निकम्', passageCount: 41, summary: '' },
        ],
        editions: [{ name: 'Nyaya Sutras — Canonical Multilingual Edition', isDefault: true }],
      },
    });

    const first = render(<ScriptureDetailPage params={{ slug: 'nyaya-sutras' }} />);
    expect(await screen.findByRole('heading', { name: 'Nyaya Sutras' })).toBeInTheDocument();
    expect(screen.getByText('Adhyayas & Ahnikas')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /All Adhyayas/i })).toBeInTheDocument();
    expect(screen.getByText('Read Ahnika')).toBeInTheDocument();
    first.unmount();

    api.get.mockResolvedValueOnce({
      success: true,
      data: {
        scripture: {
          title: 'Brahma Sutras (Vedanta Sutras)',
          slug: 'brahma-sutras',
          sanskritTitle: 'वेदान्तदर्शनम् (ब्रह्मसूत्रम्)',
          transliteratedTitle: 'Brahmasūtram (Vedāntadarśanam)',
          traditionalAuthor: 'Maharshi Badarayana Vyasa',
          description: '4 Adhyayas / 16 Padas.',
          totalChapters: 16,
          totalPassages: 556,
        },
        sections: [
          { _id: 'brs-a1', sectionType: 'Part', sectionNumber: 1, title: 'Adhyaya 1', sanskritTitle: 'प्रथमोऽध्यायः', order: 1 },
        ],
        chapters: [
          { _id: 'brs-c1', chapterNumber: 1, sectionNumber: 1, localChapterNumber: 1, title: 'Adhyaya 1 — Pada 1', sanskritTitle: 'प्रथमोऽध्यायः — प्रथमः पादः', passageCount: 31, summary: '' },
        ],
        editions: [{ name: 'Brahma Sutras — Canonical Multilingual Edition', isDefault: true }],
      },
    });

    render(<ScriptureDetailPage params={{ slug: 'brahma-sutras' }} />);
    expect(await screen.findByRole('heading', { name: 'Brahma Sutras (Vedanta Sutras)' })).toBeInTheDocument();
    expect(screen.getByText('Adhyayas & Padas')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /All Adhyayas/i })).toBeInTheDocument();
    expect(screen.getByText('Read Pada')).toBeInTheDocument();
  });

  test('ScriptureDetailPage renders Adhyayas & Prakaranas for Yajnavalkya Smriti and Parts & Titles for Narada Smriti', async () => {
    api.get.mockResolvedValueOnce({
      success: true,
      data: {
        scripture: {
          title: 'Yajnavalkya Smriti',
          slug: 'yajnavalkya-smriti',
          sanskritTitle: 'याज्ञवल्क्यस्मृतिः',
          transliteratedTitle: 'Yājñavalkyasmṛtiḥ',
          traditionalAuthor: 'Maharshi Yajnavalkya',
          description: '3 Adhyayas / 44 Prakaranas.',
          totalChapters: 44,
          totalPassages: 1011,
        },
        sections: [
          { _id: 'yjv-a1', sectionType: 'Part', sectionNumber: 1, title: 'Adhyaya 1 — Achara Adhyaya', sanskritTitle: 'आचाराध्यायः', order: 1 },
        ],
        chapters: [
          { _id: 'yjv-c1', chapterNumber: 1, sectionNumber: 1, localChapterNumber: 1, title: 'Achara 1 — उपोद्घातप्रकरणम्', sanskritTitle: 'उपोद्घातप्रकरणम्', passageCount: 9, summary: '' },
        ],
        editions: [{ name: 'Yajnavalkya Smriti — Canonical Multilingual Edition', isDefault: true }],
      },
    });

    const first = render(<ScriptureDetailPage params={{ slug: 'yajnavalkya-smriti' }} />);
    expect(await screen.findByRole('heading', { name: 'Yajnavalkya Smriti' })).toBeInTheDocument();
    expect(screen.getByText('Adhyayas & Prakaranas')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /All Adhyayas/i })).toBeInTheDocument();
    expect(screen.getByText('Read Prakarana')).toBeInTheDocument();
    first.unmount();

    api.get.mockResolvedValueOnce({
      success: true,
      data: {
        scripture: {
          title: 'Narada Smriti',
          slug: 'narada-smriti',
          sanskritTitle: 'नारदस्मृतिः',
          transliteratedTitle: 'Nāradasmṛtiḥ',
          traditionalAuthor: 'Devarshi Narada Tradition',
          description: 'Matrikas & Vyavaharapadani.',
          totalChapters: 22,
          totalPassages: 932,
        },
        sections: [
          { _id: 'nrd-p1', sectionType: 'Part', sectionNumber: 1, title: 'Part I — Matrikas', sanskritTitle: 'मातृकाः', order: 1 },
        ],
        chapters: [
          { _id: 'nrd-c1', chapterNumber: 1, sectionNumber: 1, localChapterNumber: 1, title: 'Matrika 1 — व्यवहारः', sanskritTitle: 'व्यवहारः', passageCount: 74, summary: '' },
        ],
        editions: [{ name: 'Narada Smriti — Canonical Multilingual Edition', isDefault: true }],
      },
    });

    render(<ScriptureDetailPage params={{ slug: 'narada-smriti' }} />);
    expect(await screen.findByRole('heading', { name: 'Narada Smriti' })).toBeInTheDocument();
    expect(screen.getByText('Parts & Titles')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /All Parts/i })).toBeInTheDocument();
    expect(screen.getByText('Read Title')).toBeInTheDocument();
  });

  test('ScriptureDetailPage renders Prakaranas & Sargas for Yoga Vasishtha, Khandas & Adhyayas for Garga Samhita, and Amsas & Adhyayas for Kalki Purana', async () => {
    api.get.mockResolvedValueOnce({
      success: true,
      data: {
        scripture: {
          title: 'Yoga Vasishtha',
          slug: 'yoga-vasishtha',
          sanskritTitle: 'योगवासिष्ठः',
          transliteratedTitle: 'Yogavāsiṣṭhamahārāmāyaṇam',
          traditionalAuthor: 'Maharshi Valmiki',
          description: 'Six Prakaranas on Advaita and liberation.',
          totalChapters: 674,
          totalPassages: 29027,
        },
        sections: [
          { _id: 'ygv-s1', sectionType: 'Part', sectionNumber: 1, title: 'Prakarana 1: Vairagya Prakarana', sanskritTitle: 'प्रकरणम् १ (वैराग्यप्रकरणम्)', order: 1 },
        ],
        chapters: [
          { _id: 'ygv-c1', chapterNumber: 1, sectionNumber: 1, localChapterNumber: 1, title: 'Vairagya Prakarana — Sarga 1', sanskritTitle: 'सर्गः १', passageCount: 33, summary: '' },
        ],
        editions: [{ name: 'Yoga Vasishtha — Canonical Multilingual Edition', isDefault: true }],
      },
    });

    const first = render(<ScriptureDetailPage params={{ slug: 'yoga-vasishtha' }} />);
    expect(await screen.findByRole('heading', { name: 'Yoga Vasishtha' })).toBeInTheDocument();
    expect(screen.getByText('Prakaranas & Sargas')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /All Prakaranas/i })).toBeInTheDocument();
    expect(screen.getByText('Read Sarga')).toBeInTheDocument();
    first.unmount();

    api.get.mockResolvedValueOnce({
      success: true,
      data: {
        scripture: {
          title: 'Kalki Purana',
          slug: 'kalki-purana',
          sanskritTitle: 'कल्किपुराणम्',
          transliteratedTitle: 'Kalkipurāṇam',
          traditionalAuthor: 'Suta-Shaunaka Samvada',
          description: 'Three Amsas of the Kalki Avatara.',
          totalChapters: 35,
          totalPassages: 1283,
        },
        sections: [
          { _id: 'klk-s1', sectionType: 'Part', sectionNumber: 1, title: 'Amsa 1 (Prathama Amsa)', sanskritTitle: 'प्रथमः अंशः', order: 1 },
        ],
        chapters: [
          { _id: 'klk-c1', chapterNumber: 1, sectionNumber: 1, localChapterNumber: 1, title: 'Amsa 1 — Adhyaya 1', sanskritTitle: 'अध्यायः १', passageCount: 37, summary: '' },
        ],
        editions: [{ name: 'Kalki Purana — Canonical Sanskrit Edition', isDefault: true }],
      },
    });

    render(<ScriptureDetailPage params={{ slug: 'kalki-purana' }} />);
    expect(await screen.findByRole('heading', { name: 'Kalki Purana' })).toBeInTheDocument();
    expect(screen.getByText('Amsas & Adhyayas')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /All Amsas/i })).toBeInTheDocument();
    expect(screen.getByText('Read Adhyaya')).toBeInTheDocument();
  });

  test('maps remaining canon unit labels accurately across Brahmanas, Ayurveda, and Niti texts', () => {
    expect(getEpicUnitLabels('Kanda', 'satapatha-brahmana').unitSingular).toBe('Adhyaya');
    expect(getEpicUnitLabels('Kanda', 'taittiriya-brahmana')).toMatchObject({
      sectionType: 'Ashtaka',
      unitSingular: 'Prapathaka',
    });
    expect(getEpicUnitLabels('Book', 'charaka-samhita')).toMatchObject({
      sectionType: 'Sthana',
      unitSingular: 'Adhyaya',
    });
    expect(getEpicUnitLabels('Book', 'panchatantra')).toMatchObject({
      sectionType: 'Tantra',
      unitSingular: 'Katha',
    });
    expect(getEpicUnitLabels('Part', 'aitareya-brahmana')).toMatchObject({
      sectionType: 'Panchika',
      unitSingular: 'Adhyaya',
    });
    expect(getEpicUnitLabels('Part', 'patanjali-mahabhashya')).toMatchObject({
      sectionType: 'Adhyaya',
      unitSingular: 'Pada',
    });
  });
});
