import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

// Ticket #25 half A: Dashboard.tsx was split into a data hook
// (useDashboardData) and per-tab components. This smoke test covers the
// composition the refactor changed: the page orchestrates the controller
// and switches between the extracted tab sections.

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'user-1', email: 'tester@example.com' },
    signOut: vi.fn(),
    loading: false,
  }),
}));

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

// The hook owns ALL of the page's state, including activeTab, so the fixture
// keeps a live useState for the tab — otherwise clicking the dock could never
// re-render into another section.
vi.mock('@/hooks/useDashboardData', async () => {
  const { useState } = await import('react');
  return {
    useDashboardData: () => {
      const [activeTab, setActiveTab] = useState<'documents' | 'requests' | 'activity' | 'settings'>('documents');
      return {
        data: {
          user: { id: 'user-1', email: 'tester@example.com' },
          profile: null,
          documents: [],
          totalDocuments: 0,
          currentPage: 1,
          pageSize: 10,
          totalPages: 0,
          signatureRequests: [],
          loading: false,
        },
        filters: {
          searchQuery: '',
          setSearchQuery: vi.fn(),
          statusFilter: 'all',
          setStatusFilter: vi.fn(),
        },
        ui: {
          activeTab,
          setActiveTab,
          editDialogOpen: false,
          setEditDialogOpen: vi.fn(),
          editForm: { full_name: '', company: '' },
          setEditForm: vi.fn(),
          previewModalOpen: false,
          setPreviewModalOpen: vi.fn(),
          selectedDocument: null,
          setSelectedDocument: vi.fn(),
        },
        certificate: {
          certificateModalOpen: false,
          setCertificateModalOpen: vi.fn(),
          selectedCertificate: null,
          verifying: false,
          handleVerifyCertificate: vi.fn(),
        },
        actions: {
          handlePageChange: vi.fn(),
          handleDownloadDocument: vi.fn(),
          handleEditProfile: vi.fn(),
          handleSignOut: vi.fn(),
          handleResendRequest: vi.fn(),
          handleVoidRequest: vi.fn(),
          handleValidateSignature: vi.fn(),
          getSubscriptionProgress: () => 0,
          getDocumentPreviewUrl: () => '',
        },
      };
    },
  };
});

// The real Dock renders icons with no accessible name until hovered; render
// each item as a plain labelled button so the nav can be clicked in jsdom.
vi.mock('@/components/Dock', () => ({
  default: ({ items, onItemClick }: {
    items: Array<{ id: string; label: string }>;
    onItemClick: (id: string) => void;
  }) => (
    <div>
      {items.map((item) => (
        <button key={item.id} type="button" onClick={() => onItemClick(item.id)}>
          {item.label}
        </button>
      ))}
    </div>
  ),
  getDockItemIcon: () => null,
}));

import Dashboard from '../Dashboard';

describe('Dashboard composition (ticket #25)', () => {
  it('renders the documents section by default', () => {
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { level: 2, name: 'Documents' })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { level: 2, name: 'Signature Requests' })
    ).not.toBeInTheDocument();
  });

  it('switches to the requests section when the Requests nav item is clicked', () => {
    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Signature Requests' }));

    expect(
      screen.getByRole('heading', { level: 2, name: 'Signature Requests' })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { level: 2, name: 'Documents' })
    ).not.toBeInTheDocument();
  });
});
