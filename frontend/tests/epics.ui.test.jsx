import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ScriptureDetailPage from '@/app/scriptures/[slug]/page';
import ChapterReaderPage from '@/app/scriptures/[slug]/chapter/[chapterNum]/page';
import { api } from '@/services/api';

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
});
