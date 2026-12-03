import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import AdminCmsPage from '@/app/admin/page';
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

const SAMPLE_REVIEW = {
  _id: 'rev-backend-1',
  entityType: 'Translation',
  entityId: 'tr-1',
  status: 'PENDING',
  comments: 'Submitted from editorial bench.',
  sourceVerified: false,
  orthographyVerified: false,
  submittedBy: { name: 'Acharya Ramanathan', role: 'reviewer' },
  entitySummary: {
    reference: 'Isha Up. 9',
    title: 'Isha Upanishad',
    language: 'English',
    authorOrTranslator: 'Swami Vivekananda',
    sourceAttribution: 'Complete Works Vol. II',
    previewText: 'Into blind darkness enter those who worship ignorance...',
  },
};

describe('AdminCmsPage UI Integration', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.alert = jest.fn();
  });

  test('blocks standard user role cleanly without exposing fake review or metric data', () => {
    useAuth.mockReturnValue({
      user: { name: 'Arjun', email: 'arjun@example.com', role: 'user' },
      loading: false,
    });

    render(<AdminCmsPage />);

    expect(screen.getByText(/Editorial Permission Required/i)).toBeInTheDocument();
    expect(screen.queryByText('11270')).not.toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalled();
  });

  test('fetches pending reviews and audit logs, validates comments, approves, and refreshes queue without browser alerts', async () => {
    useAuth.mockReturnValue({
      user: { name: 'Dr. Vidya Bhushan', email: 'admin@sanatana-dharma.org', role: 'admin' },
      loading: false,
    });

    let approvedOnce = false;
    api.get.mockImplementation(async (endpoint) => {
      if (endpoint === '/admin/analytics') {
        return {
          success: true,
          data: {
            serverMeta: { role: 'admin-server', port: 5001, pid: 9999 },
            metrics: {
              totalScriptures: 3,
              totalPassages: 29,
              totalTranslations: approvedOnce ? 88 : 87,
              pendingReviews: approvedOnce ? 0 : 1,
              totalUsers: 154,
              premiumUsers: 18,
              standardUsers: 132,
              editorialUsers: 3,
              adminUsers: 1,
              activeUsers7d: 42,
              newUsers7d: 9,
              openBookSuggestions: 2,
              totalBookSuggestions: 5,
            },
            recentAuditLogs: [],
          },
        };
      }
      if (endpoint.startsWith('/admin/suggestions')) {
        return {
          success: true,
          data: {
            countsByStatus: { NEW: 1, UNDER_REVIEW: 0, PLANNED: 0, ADDED: 0, DECLINED: 0, total: 1 },
            suggestions: [
              {
                _id: 'sug-backend-1',
                bookTitle: 'Vivekachudamani',
                authorOrTradition: 'Adi Shankaracharya',
                preferredLanguage: 'te',
                category: 'Darshana / Philosophy',
                reason: 'Need Telugu translation alongside Sanskrit text.',
                submitterName: 'Suresh',
                submitterEmail: 'suresh@example.com',
                status: 'NEW',
              },
            ],
          },
        };
      }
      if (endpoint.startsWith('/admin/reviews')) {
        return {
          success: true,
          data: {
            reviews: approvedOnce ? [] : [SAMPLE_REVIEW],
          },
        };
      }
      if (endpoint.startsWith('/admin/audit-logs')) {
        return {
          success: true,
          data: {
            logs: approvedOnce
              ? [
                  {
                    _id: 'audit-1',
                    action: 'REVIEW_APPROVED',
                    targetEntity: 'Translation',
                    targetId: 'tr-1',
                    userId: { name: 'Dr. Vidya Bhushan', role: 'admin' },
                    metadata: { comments: 'Verified against Kanva edition.' },
                    createdAt: '2026-11-27T06:00:00.000Z',
                  },
                ]
              : [],
          },
        };
      }
      return { success: false, status: 404, error: { message: 'Unknown endpoint' } };
    });

    api.post.mockImplementation(async () => {
      approvedOnce = true;
      return { success: true, data: { review: { ...SAMPLE_REVIEW, status: 'APPROVED' } } };
    });

    render(<AdminCmsPage />);

    await waitFor(() => {
      expect(screen.getByText('Isha Up. 9')).toBeInTheDocument();
      expect(screen.getByText(/Swami Vivekananda/)).toBeInTheDocument();
      expect(screen.getByText('29')).toBeInTheDocument();
      expect(screen.getByText('154')).toBeInTheDocument();
      expect(screen.getByText(/Dedicated Admin Server :5001/i)).toBeInTheDocument();
      expect(screen.getByText('Vivekachudamani')).toBeInTheDocument();
    });

    // Reject without comments triggers inline validation message cleanly without API call or alert()
    fireEvent.click(screen.getByRole('button', { name: /^Reject$/i }));
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/Please enter reviewer comments/i);
    });
    expect(api.post).not.toHaveBeenCalled();

    // Provide reviewer comments, toggle verification checkboxes, approve submission, and verify refresh
    fireEvent.click(screen.getByLabelText(/Source Edition Verified/i));
    fireEvent.change(screen.getByLabelText(/Reviewer Comments/i), {
      target: { value: 'Verified against Kanva edition.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Approve & Publish/i }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        '/admin/reviews/rev-backend-1/decide',
        expect.objectContaining({
          decision: 'APPROVED',
          comments: 'Verified against Kanva edition.',
          sourceVerified: true,
        })
      );
      expect(screen.getByText('REVIEW_APPROVED')).toBeInTheDocument();
      expect(screen.queryByText('Isha Up. 9')).not.toBeInTheDocument();
    });

    expect(window.alert).not.toHaveBeenCalled();
  });

  test('reviewer role sees editorial analytics & review queue without requesting admin-only /audit-logs', async () => {
    useAuth.mockReturnValue({
      user: { name: 'Acharya Ramanathan', email: 'reviewer@sanatana-dharma.org', role: 'reviewer' },
      loading: false,
    });

    api.get.mockImplementation(async (endpoint) => {
      if (endpoint === '/admin/analytics') {
        return {
          success: true,
          data: {
            metrics: { totalScriptures: 3, totalPassages: 29, totalTranslations: 87, pendingReviews: 1 },
            recentAuditLogs: [
              {
                _id: 'ed-log-1',
                action: 'REVIEW_CHANGES_REQUESTED',
                targetEntity: 'Passage',
                targetId: 'p-1',
                userId: { name: 'Acharya Ramanathan', role: 'reviewer' },
                metadata: { comments: 'Check danda.' },
                createdAt: '2026-11-27T06:00:00.000Z',
              },
            ],
          },
        };
      }
      if (endpoint.startsWith('/admin/reviews')) {
        return { success: true, data: { reviews: [SAMPLE_REVIEW] } };
      }
      return { success: false };
    });

    render(<AdminCmsPage />);

    await waitFor(() => {
      expect(screen.getByText('Isha Up. 9')).toBeInTheDocument();
      expect(screen.getByText('Editorial Review Audit History')).toBeInTheDocument();
      expect(screen.getByText('REVIEW_CHANGES_REQUESTED')).toBeInTheDocument();
    });

    expect(api.get).not.toHaveBeenCalledWith(expect.stringContaining('/admin/audit-logs'));
  });

  test('renders staged ingestion batches for 1-click batch approval inside Admin CMS', async () => {
    useAuth.mockReturnValue({
      user: { name: 'Arjun', email: 'arjunrathod7993@gmail.com', role: 'admin' },
      loading: false,
    });

    api.get.mockImplementation(async (endpoint) => {
      if (endpoint === '/admin/analytics') {
        return {
          success: true,
          data: {
            metrics: { totalScriptures: 3, totalPassages: 10, totalTranslations: 30, pendingReviews: 2625 },
            recentAuditLogs: [],
          },
        };
      }
      if (endpoint.startsWith('/admin/reviews')) {
        return { success: true, data: { reviews: [] } };
      }
      if (endpoint === '/admin/ingestion/batches') {
        return {
          success: true,
          data: {
            batches: [
              {
                _id: 'batch-ch1',
                batchCode: 'BG-PILOT-1',
                batchLabel: 'BG-Ch01-Controlled-Pilot-47-Verses',
                status: 'REVIEW_SUBMITTED',
                stagedPassageIds: ['p1'],
                stagedTranslationIds: ['t1'],
              },
            ],
          },
        };
      }
      if (endpoint.startsWith('/admin/audit-logs')) {
        return { success: true, data: { logs: [] } };
      }
      return { success: false };
    });

    api.post.mockResolvedValue({
      success: true,
      data: { passagesPublished: 47, translationsPublished: 179 },
    });

    render(<AdminCmsPage />);

    await waitFor(() => {
      expect(screen.getByText(/Staged Ingestion Batches/i)).toBeInTheDocument();
      expect(screen.getByText(/BG-Ch01-Controlled-Pilot-47-Verses/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByLabelText(/Confirm preview & licenses verified/i));
    fireEvent.click(screen.getByRole('button', { name: /Approve Batch & Publish/i }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        '/admin/ingestion/batch-ch1/approve-batch',
        expect.objectContaining({
          confirmApprove: true,
          consolidateGitaPrimaryEdition: true,
        }),
        expect.objectContaining({ timeoutMs: 60000 })
      );
    });
  });
});
