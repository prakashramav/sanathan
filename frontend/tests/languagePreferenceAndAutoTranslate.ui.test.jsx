import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import RegisterPage from '@/app/auth/register/page';
import { ReaderProvider } from '@/context/ReaderContext';
import { clearInMemoryReaderCaches } from '@/utils/readerMemoryCache';
import { clearInMemoryReadStates } from '@/utils/readingProgress';
import VerseCard from '@/components/reader/VerseCard';
import ChapterReaderPage from '@/app/scriptures/[slug]/chapter/[chapterNum]/page';
import ScriptureDetailPage from '@/app/scriptures/[slug]/page';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/services/api';

const mockPush = jest.fn();

jest.mock('next/link', () => {
  return function MockLink({ href, children, ...props }) {
    return (
      <a href={href} {...props}>
        {children}
      </a>
    );
  };
});

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: jest.fn() }),
}));

jest.mock('@/context/AuthContext', () => ({
  useAuth: jest.fn(),
}));

jest.mock('@/services/api', () => {
  const actual = jest.requireActual('@/services/api');
  return {
    ...actual,
    api: {
      get: jest.fn(),
      post: jest.fn(),
      put: jest.fn(),
    },
  };
});

const SAMPLE_VERSE = {
  _id: 'v-auto-1',
  displayReference: 'BG 1.1',
  passageNumber: 1,
  sanskritText: 'धृतराष्ट्र उवाच धर्मक्षेत्रे कुरुक्षेत्रे समवेता युयुत्सवः ।',
  transliteration: 'dhṛtarāṣṭra uvāca dharmakṣetre kurukṣetre samavetā yuyutsavaḥ',
  verificationStatus: 'VERIFIED',
  translations: [{ language: 'en', translatedText: 'Dhritarashtra said...' }],
  wordByWordMeaning: [],
  commentaries: [],
};

describe('Language Selection on Registration & Auto-Translation During Study', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    clearInMemoryReaderCaches();
    clearInMemoryReadStates();
  });

  test('RegisterPage lets user choose from all 21 Indian languages & 10 scripts and forwards them on submit', async () => {
    const mockRegister = jest.fn().mockResolvedValue({ success: true });
    useAuth.mockReturnValue({ register: mockRegister });

    render(<RegisterPage />);

    const langSelect = screen.getByLabelText(/In Which Language Would You Like to Read/i);
    const scriptSelect = screen.getByLabelText(/Preferred Shloka Reading Script/i);

    expect(langSelect.querySelectorAll('option').length).toBe(21);
    expect(scriptSelect.querySelectorAll('option').length).toBe(10);

    fireEvent.change(screen.getByPlaceholderText(/Ramesh Sharma/i), { target: { value: 'Kaveri Devi' } });
    fireEvent.change(screen.getByPlaceholderText(/ramesh@example.com/i), { target: { value: 'kaveri@example.com' } });
    fireEvent.change(screen.getByPlaceholderText(/••••••••/i), { target: { value: 'Secret#2026' } });
    fireEvent.change(langSelect, { target: { value: 'ta' } });

    expect(scriptSelect.value).toBe('tamil');

    fireEvent.click(screen.getByRole('button', { name: /Complete Registration/i }));

    await waitFor(() => {
      expect(mockRegister).toHaveBeenCalledWith('Kaveri Devi', 'kaveri@example.com', 'Secret#2026', 'ta', 'tamil');
      expect(mockPush).toHaveBeenCalledWith('/dashboard');
    });
  });

  test('VerseCard auto-translates visible shlokas into the logged-in user preferred language without clicking Translate', async () => {
    window.IntersectionObserver = class MockObserver {
      constructor(cb) {
        this.cb = cb;
      }
      observe() {
        this.cb([{ isIntersecting: true }]);
      }
      disconnect() {}
    };

    useAuth.mockReturnValue({
      user: {
        _id: 'user-te-1',
        name: 'Arjun',
        preferences: { preferredLanguage: 'te', scriptPreference: 'telugu' },
      },
    });

    api.post.mockResolvedValueOnce({
      success: true,
      data: {
        passageId: SAMPLE_VERSE._id,
        displayReference: 'BG 1.1',
        language: 'te',
        languageName: 'Telugu',
        nativeName: 'తెలుగు',
        translatedText: 'ధృతరాష్ట్రుడు సంజయుడిని అడిగెను.',
        explanation: 'కురుక్షేత్రంలో యుద్ధానికి సిద్ధమైన పాండవులు మరియు కౌరవుల గురించి అడిగెను.',
        isAiGenerated: true,
      },
    });

    render(
      <ReaderProvider>
        <VerseCard passage={SAMPLE_VERSE} chapterTitle="Arjuna Vishada Yoga" scriptureTitle="Bhagavad Gita" />
      </ReaderProvider>
    );

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        '/ai/translate-passage',
        expect.objectContaining({
          targetLanguage: 'te',
          reference: 'BG 1.1',
          forceAi: true,
        }),
        expect.any(Object)
      );
      expect(screen.getByText(/ధృతరాష్ట్రుడు సంజయుడిని అడిగెను/)).toBeInTheDocument();
      expect(screen.getByText(/కురుక్షేత్రంలో యుద్ధానికి సిద్ధమైన/)).toBeInTheDocument();
    });

    delete window.IntersectionObserver;
  });

  test('ChapterReaderPage bulk-translates uncached chapter shlokas in one batch call', async () => {
    useAuth.mockReturnValue({
      user: {
        _id: 'user-te-batch',
        name: 'Arjun',
        preferences: { preferredLanguage: 'te', scriptPreference: 'telugu' },
      },
    });

    api.get.mockImplementation((url) => {
      if (url === '/scriptures/bhagavad-gita') {
        return Promise.resolve({
          success: true,
          data: {
            scripture: {
              _id: 'sc-bg',
              slug: 'bhagavad-gita',
              title: 'Bhagavad Gita',
              traditionalAuthor: 'Maharshi Veda Vyasa',
            },
            sections: [],
            editions: [{ spdxLicenseId: 'CC-BY-SA-4.0' }],
            chapters: [
              {
                _id: 'ch-1',
                chapterNumber: 1,
                title: 'Arjuna Vishada Yoga',
                sanskritTitle: 'अर्जुनविषादयोगः',
                passages: [
                  {
                    _id: 'p-batch-1',
                    displayReference: 'BG 1.1',
                    passageNumber: 1,
                    sanskritText: 'धर्मक्षेत्रे कुरुक्षेत्रे समवेता युयुत्सवः',
                    transliteration: 'dharmakṣetre kurukṣetre samavetā yuyutsavaḥ',
                    translations: [],
                  },
                  {
                    _id: 'p-batch-2',
                    displayReference: 'BG 1.2',
                    passageNumber: 2,
                    sanskritText: 'दृष्ट्वा तु पाण्डवानीकं व्यूढं दुर्योधनस्तदा',
                    transliteration: 'dṛṣṭvā tu pāṇḍavānīkaṃ vyūḍhaṃ duryodhanastadā',
                    translations: [],
                  },
                ],
              },
            ],
          },
        });
      }
      return Promise.resolve({ success: false });
    });

    api.post.mockResolvedValueOnce({
      success: true,
      data: [
        {
          passageId: 'p-batch-1',
          displayReference: 'BG 1.1',
          language: 'te',
          languageName: 'Telugu',
          nativeName: 'తెలుగు',
          translatedText: 'మొదటి శ్లోకం తెలుగు అర్థం.',
          explanation: 'ధర్మక్షేత్ర వివరణ.',
          isAiGenerated: true,
        },
        {
          passageId: 'p-batch-2',
          displayReference: 'BG 1.2',
          language: 'te',
          languageName: 'Telugu',
          nativeName: 'తెలుగు',
          translatedText: 'రెండవ శ్లోకం తెలుగు అర్థం.',
          explanation: 'సంజయుని వివరణ.',
          isAiGenerated: true,
        },
      ],
    });

    render(
      <ReaderProvider>
        <ChapterReaderPage params={{ slug: 'bhagavad-gita', chapterNum: '1' }} />
      </ReaderProvider>
    );

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        '/ai/translate-batch',
        expect.objectContaining({
          targetLanguage: 'te',
          forceAi: true,
          items: expect.arrayContaining([
            expect.objectContaining({ passageId: 'p-batch-1' }),
            expect.objectContaining({ passageId: 'p-batch-2' }),
          ]),
        }),
        expect.any(Object)
      );
      expect(screen.getByText(/మొదటి శ్లోకం తెలుగు అర్థం/)).toBeInTheDocument();
      expect(screen.getByText(/రెండవ శ్లోకం తెలుగు అర్థం/)).toBeInTheDocument();
    });
  });

  test('ChapterReaderPage finishes multi-chunk batch prefetch without aborting and reuses cache on chapter revisit', async () => {
    useAuth.mockReturnValue({
      user: {
        _id: 'user-te-multi',
        name: 'Arjun',
        preferences: { preferredLanguage: 'te', scriptPreference: 'telugu' },
      },
    });

    const fourteenPassages = Array.from({ length: 14 }, (_, idx) => ({
      _id: `p-ch2-${idx + 1}`,
      displayReference: `BG 2.${idx + 1}`,
      passageNumber: idx + 1,
      sanskritText: `धर्मक्षेत्रे ${idx + 1}`,
      transliteration: `dharmakṣetre ${idx + 1}`,
      translations: [],
    }));

    api.get.mockImplementation((url) => {
      if (url === '/scriptures/bhagavad-gita') {
        return Promise.resolve({
          success: true,
          data: {
            scripture: {
              _id: 'sc-bg',
              slug: 'bhagavad-gita',
              title: 'Bhagavad Gita',
              traditionalAuthor: 'Maharshi Veda Vyasa',
            },
            sections: [],
            editions: [{ spdxLicenseId: 'CC-BY-SA-4.0' }],
            chapters: [
              { _id: 'ch-1', chapterNumber: 1, title: 'Ch 1', passages: fourteenPassages.slice(0, 2) },
              { _id: 'ch-2', chapterNumber: 2, title: 'Sankhya Yoga', passages: fourteenPassages },
            ],
          },
        });
      }
      return Promise.resolve({ success: false });
    });

    api.post.mockImplementation((url, body) => {
      if (url === '/ai/translate-batch') {
        return Promise.resolve({
          success: true,
          data: (body.items || []).map((item) => ({
            passageId: item.passageId,
            displayReference: item.displayReference,
            language: 'te',
            languageName: 'Telugu',
            nativeName: 'తెలుగు',
            translatedText: `తెలుగు అర్థం ${item.displayReference}`,
            explanation: `వివరణ ${item.displayReference}`,
            isAiGenerated: true,
          })),
        });
      }
      return Promise.resolve({ success: false });
    });

    window.IntersectionObserver = class MockObserver {
      constructor(cb) {
        this.cb = cb;
      }
      observe() {
        this.cb([{ isIntersecting: true }]);
      }
      disconnect() {}
    };

    const { unmount } = render(
      <React.StrictMode>
        <ReaderProvider>
          <ChapterReaderPage params={{ slug: 'bhagavad-gita', chapterNum: '2' }} />
        </ReaderProvider>
      </React.StrictMode>
    );

    // StrictMode + IntersectionObserver must NOT fire per-card /translate-passage or cancel Chunk 2
    await waitFor(() => {
      expect(api.post).toHaveBeenCalledTimes(2);
      expect(screen.getByText(/తెలుగు అర్థం BG 2\.14/)).toBeInTheDocument();
    });
    expect(api.post.mock.calls.every(([url]) => url === '/ai/translate-batch')).toBe(true);
    delete window.IntersectionObserver;

    const callsBeforeRevisit = api.post.mock.calls.length;
    unmount();

    // Legacy localStorage keys are scrubbed automatically on mount without reading them back
    localStorage.setItem('sanatana_ai_trans_cache', '{"stale":true}');
    localStorage.setItem('sanatana_reader_prefs', '{"scriptMode":"iast"}');

    // Navigating back to Chapter 2 reuses persistent in-memory provider cache with 0 API calls
    render(
      <ReaderProvider>
        <ChapterReaderPage params={{ slug: 'bhagavad-gita', chapterNum: '2' }} />
      </ReaderProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/తెలుగు అర్థం BG 2\.14/)).toBeInTheDocument();
    });
    expect(api.post).toHaveBeenCalledTimes(callsBeforeRevisit);
    expect(localStorage.getItem('sanatana_ai_trans_cache')).toBeNull();
    expect(localStorage.getItem('sanatana_reader_prefs')).toBeNull();
  });

  test('ScriptureDetailPage translates chapter summaries only into English regardless of regional preference', async () => {
    useAuth.mockReturnValue({
      user: {
        _id: 'u-te-summary',
        name: 'Arjun',
        email: 'arjun@example.com',
        role: 'user',
        preferences: { preferredLanguage: 'te', scriptPreference: 'telugu' },
      },
      loading: false,
    });

    api.get.mockImplementation(async (endpoint) => {
      if (endpoint === '/scriptures/vyasa-mahabharata') {
        return {
          success: true,
          data: {
            scripture: {
              title: 'Vyasa Mahabharata',
              slug: 'vyasa-mahabharata',
              sanskritTitle: 'श्रीमन्महाभारतम्',
              transliteratedTitle: 'Śrīmanmahābhāratam',
              traditionalAuthor: 'Maharshi Veda Vyasa',
              description: '18 Parvas.',
              totalChapters: 1,
              totalPassages: 300,
            },
            sections: [
              { _id: 'parva-1', sectionType: 'Parva', sectionNumber: 1, title: 'Adi Parva', order: 1 },
            ],
            chapters: [
              {
                _id: 'mb-ch-1',
                chapterNumber: 1,
                sectionNumber: 1,
                localChapterNumber: 1,
                title: 'Adi Parva — Adhyaya 1',
                sanskritTitle: 'आदिपर्व — अध्यायः 1',
                passageCount: 300,
                summary: 'आदौ मङ्गलाचरणं।। 1 ।। नैमिशारण्ये सौतेरागमनम्।। 2 ।।',
              },
            ],
            editions: [{ name: 'Vyasa Mahabharata', isDefault: true }],
          },
        };
      }
      if (endpoint === '/user/progress') {
        return { success: true, data: { progress: [] } };
      }
      return { success: false };
    });

    api.post.mockResolvedValue({
      success: true,
      data: [
        {
          passageId: 'chapter-summary:mb-ch-1',
          language: 'en',
          translatedText: '1. Opening benediction. 2. Arrival of Sauti at Naimisha forest.',
          explanation: '',
          isAiGenerated: true,
        },
      ],
    });

    render(
      <ReaderProvider>
        <ScriptureDetailPage params={{ slug: 'vyasa-mahabharata' }} />
      </ReaderProvider>
    );

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        '/ai/translate-batch',
        expect.objectContaining({
          targetLanguage: 'en',
          mode: 'summary',
          forceAi: false,
          items: expect.arrayContaining([
            expect.objectContaining({
              passageId: 'chapter-summary:mb-ch-1',
              sourceLanguage: 'sa',
            }),
          ]),
        }),
        expect.anything()
      );
      expect(screen.getByText(/1\. Opening benediction\. 2\. Arrival of Sauti at Naimisha forest\./)).toBeInTheDocument();
    });
  });
});
