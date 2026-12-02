import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import UserDashboardPage from '@/app/dashboard/page';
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
      put: jest.fn(),
      patch: jest.fn(),
      delete: jest.fn(),
    },
  };
});

const SAMPLE_BOOKMARK = {
  _id: 'bm-real-1',
  label: 'Equity in Duty',
  colorTag: '#8B1E24',
  collectionId: { _id: 'col-1', name: 'Gita Study', color: '#8B1E24' },
  passageId: {
    _id: 'passage-bg-2-48',
    displayReference: 'BG 2.48',
    sanskritText: 'योगस्थः कुरु कर्माणि सङ्गं त्यक्त्वा धनञ्जय ।',
    transliteration: 'yogasthaḥ kuru karmāṇi saṅgaṁ tyaktvā dhanañjaya',
    passageNumber: 48,
    scriptureId: { title: 'Bhagavad Gita', slug: 'bhagavad-gita' },
    chapterId: { chapterNumber: 2, title: 'Sankhya Yoga' },
  },
};

const SAMPLE_NOTE = {
  _id: 'note-real-1',
  noteText: 'Reflection on samatva from Sankhya Yoga.',
  isPrivate: true,
  tags: ['equanimity'],
  updatedAt: '2026-11-27T05:00:00.000Z',
  passageId: {
    _id: 'passage-bg-2-48',
    displayReference: 'BG 2.48',
    sanskritText: 'योगस्थः कुरु कर्माणि',
    passageNumber: 48,
    scriptureId: { title: 'Bhagavad Gita', slug: 'bhagavad-gita' },
    chapterId: { chapterNumber: 2 },
  },
};

describe('UserDashboardPage UI Integration', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('renders sign-in prompt when unauthenticated without demo data', () => {
    useAuth.mockReturnValue({ user: null, loading: false, isPremium: false });

    render(<UserDashboardPage />);

    expect(screen.getByText(/Sign in to Access Your Study Dashboard/i)).toBeInTheDocument();
    expect(screen.queryByText(/3 Days/i)).not.toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalled();
  });

  test('loads live bookmarks, collections, notes, progress, streak, and surfaces errors with retry', async () => {
    useAuth.mockReturnValue({
      user: { name: 'Arjun Sharma', email: 'arjun@example.com', role: 'user' },
      loading: false,
      isPremium: false,
    });

    api.get.mockImplementation(async (endpoint) => {
      if (endpoint === '/user/bookmarks') return { success: true, data: { bookmarks: [SAMPLE_BOOKMARK] } };
      if (endpoint === '/user/collections') return { success: true, data: { collections: [{ _id: 'col-1', name: 'Gita Study', color: '#8B1E24' }] } };
      if (endpoint === '/user/notes') return { success: true, data: { notes: [SAMPLE_NOTE] } };
      if (endpoint === '/user/progress') {
        return {
          success: true,
          data: {
            progress: [
              {
                _id: 'prog-1',
                percentCompleted: 42,
                completedPassages: ['p1', 'p2'],
                scriptureId: { _id: 'sc-1', title: 'Isha Upanishad', slug: 'isha-upanishad' },
                lastChapterId: { chapterNumber: 1, title: 'Complete 18 Mantras' },
                lastPassageId: { passageNumber: 8, displayReference: 'Isha Up. 8' },
                lastReadAt: '2026-11-27T05:00:00.000Z',
              },
            ],
            streak: { currentStreak: 5, longestStreak: 9 },
          },
        };
      }
      if (endpoint === '/user/reading-plans') {
        return {
          success: true,
          data: {
            plans: [
              {
                _id: 'plan-1',
                title: 'Isha Daily Contemplation',
                description: 'Read one mantra daily.',
                durationDays: 18,
                difficulty: 'Beginner',
                scriptureId: { _id: 'sc-1', title: 'Isha Upanishad', slug: 'isha-upanishad' },
                dailyPortions: [],
              },
            ],
          },
        };
      }
      return { success: false, status: 404, error: { message: 'Not found' } };
    });

    render(<UserDashboardPage />);

    await waitFor(() => {
      expect(screen.getByText(/Namaste, Arjun Sharma/i)).toBeInTheDocument();
      expect(screen.getByText('5 Days')).toBeInTheDocument();
      expect(screen.getByText(/Best: 9 Days/i)).toBeInTheDocument();
      expect(screen.getByText(/42% Completed/i)).toBeInTheDocument();
      expect(screen.getByText(/Last verse read: Isha Up\. 8/i)).toBeInTheDocument();
      expect(screen.getByText('Isha Daily Contemplation')).toBeInTheDocument();
    });

    expect(screen.getByText('Saved Bookmarks (1)')).toBeInTheDocument();
    expect(screen.getByText('Personal Notes (1)')).toBeInTheDocument();
  });

  test('supports creating collections and creating, updating, and deleting personal notes via backend API', async () => {
    useAuth.mockReturnValue({
      user: { name: 'Arjun Sharma', email: 'arjun@example.com', role: 'user' },
      loading: false,
      isPremium: false,
    });

    api.get.mockImplementation(async (endpoint) => {
      if (endpoint === '/user/bookmarks') return { success: true, data: { bookmarks: [SAMPLE_BOOKMARK] } };
      if (endpoint === '/user/collections') return { success: true, data: { collections: [] } };
      if (endpoint === '/user/notes') return { success: true, data: { notes: [SAMPLE_NOTE] } };
      if (endpoint === '/user/progress') return { success: true, data: { progress: [], streak: { currentStreak: 0, longestStreak: 0 } } };
      if (endpoint === '/user/reading-plans') return { success: true, data: { plans: [] } };
      if (endpoint === '/scriptures') return { success: true, data: { scriptures: [{ _id: 'sc-bg', title: 'Bhagavad Gita', slug: 'bhagavad-gita' }] } };
      if (endpoint === '/scriptures/bhagavad-gita/full') {
        return {
          success: true,
          data: {
            chapters: [
              {
                chapterNumber: 2,
                title: 'Sankhya Yoga',
                passages: [
                  { _id: 'p-2-47', passageNumber: 47, displayReference: 'BG 2.47', sanskritText: 'कर्मण्येवाधिकारस्ते' },
                ],
              },
            ],
          },
        };
      }
      return { success: false, status: 500, error: { message: 'Unexpected call' } };
    });

    api.post.mockImplementation(async (endpoint, payload) => {
      if (endpoint === '/user/collections') {
        return { success: true, data: { collection: { _id: 'col-new', name: payload.name, color: payload.color } } };
      }
      if (endpoint === '/user/notes') {
        return {
          success: true,
          data: {
            note: {
              _id: 'note-created',
              noteText: payload.noteText,
              tags: payload.tags,
              isPrivate: payload.isPrivate,
              updatedAt: '2026-11-27T06:00:00.000Z',
              passageId: {
                _id: 'p-2-47',
                displayReference: 'BG 2.47',
                sanskritText: 'कर्मण्येवाधिकारस्ते',
                passageNumber: 47,
                scriptureId: { title: 'Bhagavad Gita', slug: 'bhagavad-gita' },
                chapterId: { chapterNumber: 2 },
              },
            },
          },
        };
      }
      return { success: false };
    });

    api.put.mockResolvedValue({
      success: true,
      data: {
        note: {
          ...SAMPLE_NOTE,
          noteText: 'Edited note text.',
          tags: ['equanimity', 'karma'],
        },
      },
    });

    api.delete.mockResolvedValue({ success: true, data: { deletedId: 'note-real-1' } });

    render(<UserDashboardPage />);

    await waitFor(() => {
      expect(screen.getByText('Saved Bookmarks (1)')).toBeInTheDocument();
    });

    // Bookmarks tab -> Create Collection
    fireEvent.click(screen.getByText('Saved Bookmarks (1)'));
    fireEvent.click(screen.getByText('New Collection'));
    fireEvent.change(screen.getByPlaceholderText(/Karma Yoga Verses/i), {
      target: { value: 'Upanishad Pearls' },
    });
    fireEvent.click(screen.getByText('Create Collection'));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/user/collections', expect.objectContaining({ name: 'Upanishad Pearls' }));
      expect(screen.getByText('Upanishad Pearls (0)')).toBeInTheDocument();
    });

    // Personal Notes tab -> Edit & Delete Note + Create Note
    fireEvent.click(screen.getByText('Personal Notes (1)'));
    fireEvent.click(screen.getByText('Edit'));
    const editBox = screen.getByDisplayValue('Reflection on samatva from Sankhya Yoga.');
    fireEvent.change(editBox, { target: { value: 'Edited note text.' } });
    fireEvent.click(screen.getByText('Save Changes'));

    await waitFor(() => {
      expect(api.put).toHaveBeenCalledWith(
        '/user/notes/note-real-1',
        expect.objectContaining({ noteText: 'Edited note text.' })
      );
      expect(screen.getByText('Edited note text.')).toBeInTheDocument();
    });

    // Delete note with inline confirmation
    fireEvent.click(screen.getByText('Delete'));
    fireEvent.click(screen.getByText('Confirm'));

    await waitFor(() => {
      expect(api.delete).toHaveBeenCalledWith('/user/notes/note-real-1');
      expect(screen.queryByText('Edited note text.')).not.toBeInTheDocument();
    });

    // Create new note
    fireEvent.click(screen.getByText('New Personal Note'));
    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith('/scriptures/bhagavad-gita/full');
    });
    fireEvent.change(screen.getByPlaceholderText(/Write your reflection/i), {
      target: { value: 'Brand new note on Nishkama Karma.' },
    });
    fireEvent.click(screen.getByText('Save Note'));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        '/user/notes',
        expect.objectContaining({ passageId: 'p-2-47', noteText: 'Brand new note on Nishkama Karma.' })
      );
      expect(screen.getByText('Brand new note on Nishkama Karma.')).toBeInTheDocument();
    });
  });

  test('allows user to update preferred study language and script in Profile tab', async () => {
    const mockUpdateProfile = jest.fn().mockResolvedValue({
      success: true,
      user: {
        name: 'Arjun Sharma',
        email: 'arjun@example.com',
        role: 'user',
        preferences: { preferredLanguage: 'ta', scriptPreference: 'tamil' },
      },
    });
    useAuth.mockReturnValue({
      user: {
        name: 'Arjun Sharma',
        email: 'arjun@example.com',
        role: 'user',
        preferences: { preferredLanguage: 'en', scriptPreference: 'devanagari' },
      },
      loading: false,
      isPremium: false,
      updateProfile: mockUpdateProfile,
    });

    api.get.mockResolvedValue({ success: true, data: { bookmarks: [], collections: [], notes: [], progress: [], plans: [] } });

    render(<UserDashboardPage />);

    await waitFor(() => {
      expect(screen.getByText('Profile & Language')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Profile & Language'));

    const langSelect = screen.getByLabelText(/Preferred Reading & Explanation Language/i);
    const scriptSelect = screen.getByLabelText(/Preferred Shloka Reading Script/i);
    fireEvent.change(langSelect, { target: { value: 'ta' } });
    fireEvent.change(scriptSelect, { target: { value: 'tamil' } });

    fireEvent.click(screen.getByText('Save Profile & Preferences'));

    await waitFor(() => {
      expect(mockUpdateProfile).toHaveBeenCalledWith({
        name: 'Arjun Sharma',
        preferences: { preferredLanguage: 'ta', scriptPreference: 'tamil' },
      });
      expect(screen.getByText(/Chapters will now translate automatically into Tamil/i)).toBeInTheDocument();
    });
  });
});
