import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import AdminIngestionPage from '@/app/admin/ingestion/page';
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

describe('AdminIngestionPage UI Integration', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('denies standard user access without fetching sources or batches', () => {
    useAuth.mockReturnValue({
      user: { name: 'Arjun', email: 'user@example.com', role: 'user' },
      loading: false,
    });

    render(<AdminIngestionPage />);
    expect(screen.getByText(/Ingestion Permission Required/i)).toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalled();
  });

  test('loads Source Registry license gates and batch history for authorized editor', async () => {
    useAuth.mockReturnValue({
      user: { name: 'Pandit Editor', email: 'editor@sanatana-dharma.org', role: 'editor' },
      loading: false,
    });

    api.get.mockImplementation(async (endpoint) => {
      if (endpoint === '/admin/sources') {
        return {
          success: true,
          data: {
            sources: [
              {
                _id: 'src-approved',
                sourceKey: 'swarupananda-1909-gita',
                sourceTitle: 'Swami Swarupananda 1909',
                license: 'Public Domain',
                spdxLicenseId: 'CC-PD-Mark',
                commercialUseAllowed: true,
                attributionRequired: true,
                shareAlikeRequired: false,
                verificationStatus: 'APPROVED',
                ingestionAllowed: true,
              },
              {
                _id: 'src-blocked',
                sourceKey: 'gretil-bori-gita',
                sourceTitle: 'GRETIL BORI',
                license: 'Reference Only',
                commercialUseAllowed: false,
                verificationStatus: 'REJECTED',
                ingestionAllowed: false,
                restrictionNotes: 'Reference purposes only',
              },
            ],
          },
        };
      }
      if (endpoint === '/admin/ingestion/batches') {
        return {
          success: true,
          data: {
            batches: [
              {
                _id: 'batch-1',
                batchCode: 'BG-PILOT-1',
                batchLabel: 'BG-Ch01-Controlled-Pilot',
                targetChapters: [1],
                numberingConvention: '700',
                status: 'VALIDATED',
                stagedPassageIds: ['p1'],
                stagedTranslationIds: ['t1'],
                sourceId: { sourceKey: 'swarupananda-1909-gita' },
              },
            ],
          },
        };
      }
      if (endpoint.startsWith('/scriptures')) {
        return {
          success: true,
          data: {
            scriptures: [{ _id: 'scr-bg', title: 'Bhagavad Gita', slug: 'bhagavad-gita' }],
          },
        };
      }
      return { success: false };
    });

    render(<AdminIngestionPage />);

    await waitFor(() => {
      expect(screen.getByText(/APPROVED — COMMERCIAL OK/i)).toBeInTheDocument();
      expect(screen.getByText(/BG-Ch01-Controlled-Pilot/i)).toBeInTheDocument();
      expect(screen.getByText(/License Gate Passed/i)).toBeInTheDocument();
    });
  });
});
