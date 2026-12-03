import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import SuggestBookForm from '@/components/scriptures/SuggestBookForm';
import { ReaderProvider } from '@/context/ReaderContext';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/services/api';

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

describe('Reader Suggest Book Form', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('submits a book suggestion for the Admin queue and shows confirmation', async () => {
    useAuth.mockReturnValue({
      user: { _id: 'u-1', name: 'Meera', email: 'meera@example.com', preferences: { preferredLanguage: 'te' } },
    });

    api.post.mockResolvedValueOnce({
      success: true,
      data: {
        suggestion: {
          _id: 'sug-99',
          bookTitle: 'Avadhuta Gita',
          status: 'NEW',
        },
      },
    });

    render(
      <ReaderProvider>
        <SuggestBookForm />
      </ReaderProvider>
    );

    fireEvent.change(screen.getByLabelText(/Book \/ Scripture Title/i), {
      target: { value: 'Avadhuta Gita' },
    });
    fireEvent.change(screen.getByLabelText(/Rishi \/ Author \/ Tradition/i), {
      target: { value: 'Dattatreya' },
    });
    fireEvent.change(screen.getByLabelText(/Notes for Admin/i), {
      target: { value: 'Would love Telugu and English meanings.' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Submit Book Suggestion/i }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        '/suggestions',
        expect.objectContaining({
          bookTitle: 'Avadhuta Gita',
          authorOrTradition: 'Dattatreya',
          preferredLanguage: 'te',
          reason: 'Would love Telugu and English meanings.',
        })
      );
      expect(screen.getByRole('status')).toHaveTextContent(/Avadhuta Gita/i);
    });
  });
});
