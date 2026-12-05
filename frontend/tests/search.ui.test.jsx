import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import SearchPage from '@/app/search/page';
import Navbar from '@/components/layout/Navbar';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/services/api';

const mockPush = jest.fn();
let mockSearchQuery = 'Ramayana';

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
  useSearchParams: () => ({
    get: (key) => (key === 'q' ? mockSearchQuery : null),
  }),
}));

jest.mock('@/context/AuthContext', () => ({
  useAuth: jest.fn(() => ({
    user: { _id: 'u1', name: 'Arjun', role: 'user' },
    loading: false,
    logout: jest.fn(),
    isPremium: false,
    isAdmin: false,
  })),
}));

jest.mock('@/context/ReaderContext', () => ({
  useOptionalReader: jest.fn(() => ({
    scriptMode: 'devanagari',
    setCurrentAudio: jest.fn(),
  })),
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

describe('Multilingual Scripture & Book Search UI', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSearchQuery = 'Ramayana';
  });

  test('renders matching books, chapters, verses, and supports Retry on server error', async () => {
    api.get
      .mockResolvedValueOnce({
        success: false,
        error: { message: 'Temporary timeout' },
      })
      .mockResolvedValueOnce({
        success: true,
        data: {
          scriptures: [
            {
              _id: 'sc-vr',
              slug: 'valmiki-ramayana',
              title: 'Valmiki Ramayana',
              transliteratedTitle: 'Vālmīki Rāmāyaṇa',
              sanskritTitle: 'श्रीमद्वाल्मीकिरामायणम्',
              traditionalAuthor: 'Maharshi Valmiki',
              totalChapters: 606,
            },
          ],
          chapters: [
            {
              _id: 'ch-vr-1',
              chapterNumber: 1,
              title: 'Balakanda — Sarga 1',
              scriptureId: { slug: 'valmiki-ramayana', title: 'Valmiki Ramayana' },
            },
          ],
          passages: [
            {
              _id: 'p-vr-1',
              displayReference: 'VR 1.1.1',
              passageNumber: 1,
              sanskritText: 'तपःस्वाध्यायनिरतं तपस्वी वाग्विदां वरम्',
              transliteration: 'tapaḥsvādhyāyanirataṃ tapasvī vāgvidāṃ varam',
              scriptureId: { slug: 'valmiki-ramayana', title: 'Valmiki Ramayana' },
              chapterId: { chapterNumber: 1 },
            },
          ],
          translations: [],
        },
      });

    render(<SearchPage />);

    await waitFor(() => {
      expect(screen.getByText('Temporary timeout')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));

    await waitFor(() => {
      expect(screen.getByText('Matching Books & Scriptures (1)')).toBeInTheDocument();
      expect(screen.getAllByText('Valmiki Ramayana').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('Balakanda — Sarga 1')).toBeInTheDocument();
      expect(screen.getByText('VR 1.1.1')).toBeInTheDocument();
    });
  });

  test('Navbar fetches book suggestions while typing and navigates cleanly on submit', async () => {
    api.get.mockResolvedValueOnce({
      success: true,
      data: {
        suggestions: [
          {
            type: 'scripture',
            label: 'Valmiki Ramayana',
            sanskritTitle: 'श्रीमद्वाल्मीकिरामायणम्',
            slug: 'valmiki-ramayana',
          },
        ],
      },
    });

    render(<Navbar />);
    const input = screen.getByPlaceholderText(/Search Sanskrit verses/i);
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Rama' } });

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith('/search/suggestions?q=Rama', expect.any(Object));
      expect(screen.getByText('Valmiki Ramayana')).toBeInTheDocument();
    });

    fireEvent.submit(input.closest('form'));
    expect(mockPush).toHaveBeenCalledWith('/search?q=Rama');
  });
});
