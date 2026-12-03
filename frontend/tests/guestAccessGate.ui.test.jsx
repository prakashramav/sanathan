import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import HomePage from '@/app/page';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import RouteAccessGuard from '@/components/auth/RouteAccessGuard';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/services/api';

const mockReplace = jest.fn();
let mockPathname = '/';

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
  usePathname: () => mockPathname,
  useRouter: () => ({ replace: mockReplace, push: jest.fn() }),
}));

jest.mock('@/context/AuthContext', () => ({
  useAuth: jest.fn(),
}));

jest.mock('@/context/ReaderContext', () => ({
  useOptionalReader: () => ({ setCurrentAudio: jest.fn() }),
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

describe('Guest Access Gating (Landing Page Only Until Sign In)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPathname = '/';
  });

  test('HomePage hides scripture books, search, and Daily Shloka for logged-out visitors', () => {
    useAuth.mockReturnValue({ user: null, loading: false });

    render(<HomePage />);

    expect(api.get).not.toHaveBeenCalled();
    expect(screen.getByText(/Discover the Wisdom/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Sign In to Explore/i })).toHaveAttribute('href', '/auth/login');
    expect(screen.getAllByRole('link', { name: /Create Free Account/i }).length).toBeGreaterThan(0);

    expect(screen.getByText(/334 Sacred Books Across 15 Categories/i)).toBeInTheDocument();
    expect(screen.getByText(/Platform Features & Study Capabilities/i)).toBeInTheDocument();
    expect(screen.getByText(/Humble Disclaimer — Available Scripts Only & Sincere Apologies/i)).toBeInTheDocument();
    expect(screen.getByText(/sincerely apologize/i)).toBeInTheDocument();
    expect(screen.getAllByText(/1,149,774\+/i).length).toBeGreaterThan(0);

    expect(screen.queryByText(/Browse All Scriptures/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Featured Scriptures/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Daily Authentic Shloka/i)).not.toBeInTheDocument();
  });

  test('HomePage loads categories and Featured Scriptures without Daily Shloka when logged in', async () => {
    useAuth.mockReturnValue({ user: { _id: 'u1', name: 'Asha', role: 'user' }, loading: false });
    api.get.mockImplementation(async (endpoint) => {
      if (endpoint === '/categories') {
        return { success: true, data: { categories: [{ _id: 'c1', slug: 'vedas', name: 'Vedas', sanskritName: 'वेदाः', traditionalClassification: 'Shruti', description: 'Vedic hymns' }] } };
      }
      if (endpoint === '/scriptures/featured') {
        return { success: true, data: { scriptures: [{ _id: 's1', slug: 'bhagavad-gita', title: 'Bhagavad Gita', sanskritTitle: 'भगवद्गीता', transliteratedTitle: 'Bhagavadgītā', description: 'Sacred dialogue', totalChapters: 18, totalPassages: 700, categoryId: { name: 'Itihasas' } }] } };
      }
      return { success: false };
    });

    render(<HomePage />);

    await waitFor(() => {
      expect(screen.getByText('Featured Scriptures')).toBeInTheDocument();
      expect(screen.getByText('Bhagavad Gita')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /Browse All Scriptures/i })).toBeInTheDocument();
    });
    expect(screen.queryByText(/Daily Authentic Shloka/i)).not.toBeInTheDocument();
  });

  test('Navbar and Footer hide Library, Search, Daily Shloka, and Dharma AI when logged out', () => {
    useAuth.mockReturnValue({
      user: null,
      loading: false,
      logout: jest.fn(),
      isPremium: false,
      isAdmin: false,
    });

    render(
      <>
        <Navbar />
        <Footer />
      </>
    );

    expect(screen.queryByText('Library')).not.toBeInTheDocument();
    expect(screen.queryByText('Daily Shloka')).not.toBeInTheDocument();
    expect(screen.queryByText('Dharma AI')).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/Search Sanskrit verses/i)).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Sign In/i }).length).toBeGreaterThan(0);
  });

  test('Navbar and Footer keep Daily Shloka and Dharma AI removed when logged in', () => {
    useAuth.mockReturnValue({
      user: { _id: 'u1', name: 'Asha', role: 'user' },
      loading: false,
      logout: jest.fn(),
      isPremium: false,
      isAdmin: false,
    });

    render(
      <>
        <Navbar />
        <Footer />
      </>
    );

    expect(screen.getByText('Library')).toBeInTheDocument();
    expect(screen.queryByText('Daily Shloka')).not.toBeInTheDocument();
    expect(screen.queryByText('Dharma AI')).not.toBeInTheDocument();

    // Verify tablet/mobile responsive drawer toggles cleanly
    const menuBtn = screen.getByRole('button', { name: /Toggle navigation menu/i });
    fireEvent.click(menuBtn);
    expect(screen.getByText('Scripture Library')).toBeInTheDocument();
    expect(screen.getByText('Membership & Pricing')).toBeInTheDocument();
  });

  test('RouteAccessGuard redirects unauthenticated visitors away from /scriptures/* to Sign In', async () => {
    mockPathname = '/scriptures/bhagavad-gita';
    useAuth.mockReturnValue({ user: null, loading: false });

    render(
      <RouteAccessGuard>
        <div data-testid="protected-book">Secret Book Chapter</div>
      </RouteAccessGuard>
    );

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith(expect.stringMatching(/^\/auth\/login\?next=%2Fscriptures%2Fbhagavad-gita/));
    });
    expect(screen.queryByTestId('protected-book')).not.toBeInTheDocument();
    expect(screen.getByText('Sign In Required')).toBeInTheDocument();
  });

  test('RouteAccessGuard renders protected scripture content once user is logged in', () => {
    mockPathname = '/scriptures/bhagavad-gita';
    useAuth.mockReturnValue({ user: { _id: 'u1', name: 'Asha' }, loading: false });

    render(
      <RouteAccessGuard>
        <div data-testid="protected-book">Protected Scripture Content</div>
      </RouteAccessGuard>
    );

    expect(mockReplace).not.toHaveBeenCalled();
    expect(screen.getByTestId('protected-book')).toBeInTheDocument();
  });
});
