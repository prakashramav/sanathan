import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ReaderProvider } from '@/context/ReaderContext';
import { clearInMemoryReaderCaches } from '@/utils/readerMemoryCache';
import { clearInMemoryReadStates } from '@/utils/readingProgress';
import ChapterReaderPage from '@/app/scriptures/[slug]/chapter/[chapterNum]/page';
import ScriptureDetailPage from '@/app/scriptures/[slug]/page';
import { useAuth } from '@/context/AuthContext';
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
    },
  };
});

const BG_SCRIPTURE_RESPONSE = {
  success: true,
  data: {
    scripture: {
      _id: 'sc-bg',
      slug: 'bhagavad-gita',
      title: 'Bhagavad Gita',
      traditionalAuthor: 'Maharshi Veda Vyasa',
      totalChapters: 2,
      totalPassages: 4,
    },
    sections: [],
    editions: [{ spdxLicenseId: 'CC-PD-Mark' }],
    chapters: [
      {
        _id: 'ch-1',
        chapterNumber: 1,
        title: 'Arjuna Vishada Yoga',
        sanskritTitle: 'अर्जुनविषादयोगः',
        passageCount: 2,
        passages: [
          {
            _id: 'p-1',
            passageNumber: 1,
            displayReference: 'BG 1.1',
            sanskritText: 'धर्मक्षेत्रे कुरुक्षेत्रे समवेता युयुत्सवः ।',
            translations: [],
            wordByWordMeaning: [],
            commentaries: [],
          },
          {
            _id: 'p-2',
            passageNumber: 2,
            displayReference: 'BG 1.2',
            sanskritText: 'दृष्ट्वा तु पाण्डवानीकं व्यूढं दुर्योधनस्तदा ।',
            translations: [],
            wordByWordMeaning: [],
            commentaries: [],
          },
        ],
      },
      {
        _id: 'ch-2',
        chapterNumber: 2,
        title: 'Sankhya Yoga',
        sanskritTitle: 'साङ्ख्ययोगः',
        passageCount: 2,
      },
    ],
  },
};

describe('Mark as Read Tracking Across Chapter Reader and Scripture Overview', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    clearInMemoryReaderCaches();
    clearInMemoryReadStates();
  });

  test('hydrates previously read verses and toggles verse and chapter completion via /user/progress', async () => {
    useAuth.mockReturnValue({
      user: { _id: 'u-read-1', name: 'Arjun', preferences: {} },
    });

    api.get.mockImplementation((url) => {
      if (url === '/scriptures/bhagavad-gita') {
        return Promise.resolve(BG_SCRIPTURE_RESPONSE);
      }
      if (url === '/user/progress') {
        return Promise.resolve({
          success: true,
          data: {
            progress: [
              {
                scriptureId: { _id: 'sc-bg', slug: 'bhagavad-gita' },
                completedPassages: ['p-1'],
                completedChapters: [],
              },
            ],
          },
        });
      }
      return Promise.resolve({ success: false });
    });

    api.post.mockResolvedValue({ success: true, data: { progress: {} } });

    render(
      <ReaderProvider>
        <ChapterReaderPage params={{ slug: 'bhagavad-gita', chapterNum: '1' }} />
      </ReaderProvider>
    );

    // Wait for server hydration showing 1/2 verses read (p-1 Read, p-2 Mark Read)
    expect(await screen.findByText('1/2 verses read')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Read' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mark Read' })).toBeInTheDocument();

    // Mark second verse -> completes all 2/2 verses and auto-completes chapter
    fireEvent.click(screen.getByRole('button', { name: 'Mark Read' }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/user/progress', {
        scriptureId: 'sc-bg',
        chapterId: 'ch-1',
        passageId: 'p-2',
        completed: true,
        markChapterComplete: true,
      });
      expect(screen.getByText('2/2 verses read')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Chapter Completed/i })).toBeInTheDocument();
    });

    // Click chapter completion button to unmark whole chapter in one batch call
    fireEvent.click(screen.getByRole('button', { name: /Chapter Completed/i }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/user/progress', {
        scriptureId: 'sc-bg',
        chapterId: 'ch-1',
        passageId: 'p-2',
        passageIds: ['p-1', 'p-2'],
        completed: false,
        markChapterComplete: false,
      });
      expect(screen.getByText('0/2 verses read')).toBeInTheDocument();
    });
    expect(localStorage.getItem('sanatana_read_state:u-read-1')).toBeNull();
  });

  test('ScriptureDetailPage renders Completed badge for already-read chapters', async () => {
    useAuth.mockReturnValue({
      user: { _id: 'u-read-2', name: 'Arjun', preferences: {} },
    });

    api.get.mockImplementation((url) => {
      if (url === '/scriptures/bhagavad-gita') {
        return Promise.resolve(BG_SCRIPTURE_RESPONSE);
      }
      if (url === '/user/progress') {
        return Promise.resolve({
          success: true,
          data: {
            progress: [
              {
                scriptureId: { _id: 'sc-bg', slug: 'bhagavad-gita' },
                completedPassages: ['p-1', 'p-2'],
                completedChapters: ['ch-1'],
              },
            ],
          },
        });
      }
      return Promise.resolve({ success: false });
    });

    render(
      <ReaderProvider>
        <ScriptureDetailPage params={{ slug: 'bhagavad-gita' }} />
      </ReaderProvider>
    );

    expect(await screen.findByText('Completed')).toBeInTheDocument();
    expect(screen.getByText(/1 \/ 2 Chapters Read/i)).toBeInTheDocument();
  });

  test('surfaces Continue Reading checkpoint to exact chapter and verse and saves silent scroll checkpoint without faking completion', async () => {
    useAuth.mockReturnValue({
      user: { _id: 'u-cp-1', name: 'Arjun', role: 'premium_user', preferences: {} },
      isPremium: true,
    });

    api.get.mockImplementation((url) => {
      if (url === '/scriptures/bhagavad-gita') {
        return Promise.resolve({
          ...BG_SCRIPTURE_RESPONSE,
          data: {
            ...BG_SCRIPTURE_RESPONSE.data,
            chapters: [
              BG_SCRIPTURE_RESPONSE.data.chapters[0],
              {
                ...BG_SCRIPTURE_RESPONSE.data.chapters[1],
                passages: [
                  {
                    _id: 'p-2-1',
                    passageNumber: 1,
                    displayReference: 'BG 2.1',
                    sanskritText: 'संजय उवाच ।',
                    translations: [],
                    wordByWordMeaning: [],
                    commentaries: [],
                  },
                  {
                    _id: 'p-2-2',
                    passageNumber: 2,
                    displayReference: 'BG 2.2',
                    sanskritText: 'श्रीभगवानुवाच ।',
                    translations: [],
                    wordByWordMeaning: [],
                    commentaries: [],
                  },
                ],
              },
            ],
          },
        });
      }
      if (url === '/user/progress') {
        return Promise.resolve({
          success: true,
          data: {
            progress: [
              {
                scriptureId: { _id: 'sc-bg', slug: 'bhagavad-gita' },
                lastChapterId: { _id: 'ch-2', chapterNumber: 2, title: 'Sankhya Yoga' },
                lastPassageId: { _id: 'p-2-2', passageNumber: 2, displayReference: 'BG 2.2' },
                completedPassages: [],
                completedChapters: [],
              },
            ],
          },
        });
      }
      return Promise.resolve({ success: false });
    });
    api.post.mockResolvedValue({ success: true, data: { progress: {} } });

    const scrollSpy = jest.fn();
    Element.prototype.scrollIntoView = scrollSpy;
    window.history.replaceState({}, '', '/scriptures/bhagavad-gita/chapter/2#verse-2');

    const { unmount } = render(
      <ReaderProvider>
        <ScriptureDetailPage params={{ slug: 'bhagavad-gita' }} />
      </ReaderProvider>
    );

    const continueCta = await screen.findByRole('link', { name: /Continue Reading \(Ch\. 2 • Verse 2\)/i });
    expect(continueCta).toHaveAttribute('href', '/scriptures/bhagavad-gita/chapter/2#verse-2');
    expect(screen.getByText('Continue Here • Verse 2')).toBeInTheDocument();
    unmount();

    const { container } = render(
      <ReaderProvider>
        <ChapterReaderPage params={{ slug: 'bhagavad-gita', chapterNum: '2' }} />
      </ReaderProvider>
    );

    expect(await screen.findByText('0/2 verses read')).toBeInTheDocument();
    await waitFor(() => {
      expect(scrollSpy).toHaveBeenCalled();
    });

    // Simulate clicking Speak Shloka on verse 1 inside chapter reader to trigger silent checkpointOnly sync
    const speakButtons = container.querySelectorAll('button[title="Chant Sanskrit Shloka via Vāgdhenu"]');
    fireEvent.click(speakButtons[0]);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        '/user/progress',
        {
          scriptureId: 'sc-bg',
          chapterId: 'ch-2',
          passageId: 'p-2-1',
          checkpointOnly: true,
        },
        undefined
      );
    });
    expect(screen.getByText('0/2 verses read')).toBeInTheDocument();
    window.history.replaceState({}, '', '/');
  });
});
