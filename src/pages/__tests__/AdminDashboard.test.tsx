import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

// Ticket #25: AdminDashboard is a thin orchestrator over useAdminData and the
// src/components/admin/* tab sections — the smoke test mocks the controller
// and checks each section renders on its own tab.

const { controllerFixture } = vi.hoisted(() => ({
  controllerFixture: {
    data: {
      user: { email: 'admin@example.com' },
      stats: {
        totalUsers: 0,
        totalDocuments: 0,
        activeSubscriptions: 0,
        revenueThisMonth: {},
      },
      loading: false,
      loadingLogs: false,
      users: [],
      documents: [],
      auditLogs: [],
      requestIds: [] as Array<{ id: string; title: string }>,
      analyticsData: null,
    },
    filters: {
      logFilter: 'all',
      searchQuery: '',
      dateRange: '7d',
      selectedRequestId: '',
      setLogFilter: vi.fn(),
      setSearchQuery: vi.fn(),
      setDateRange: vi.fn(),
      setSelectedRequestId: vi.fn(),
      resetFilters: vi.fn(),
    },
    ui: {
      selectedUser: null,
      isRoleChangeDialogOpen: false,
      isSubChangeDialogOpen: false,
      newRole: '',
      newSubStatus: '',
      setSelectedUser: vi.fn(),
      setNewRole: vi.fn(),
      setIsRoleChangeDialogOpen: vi.fn(),
      setNewSubStatus: vi.fn(),
      setIsSubChangeDialogOpen: vi.fn(),
    },
    certificate: {
      selectedCertificate: null,
      verifying: false,
      certificateModalOpen: false,
      setCertificateModalOpen: vi.fn(),
      handleVerifyCertificate: vi.fn(),
    },
    actions: {
      handleSubscriptionChange: vi.fn(),
      handleRoleChange: vi.fn(),
      fetchAdminData: vi.fn(),
      fetchAnalyticsData: vi.fn(),
      fetchAuditLogs: vi.fn(),
      handleViewCertificate: vi.fn(),
      formatDate: vi.fn(),
      handleSignOut: vi.fn(),
      handleGenerateAuditTrail: vi.fn().mockResolvedValue('https://cdn.example/audit.pdf'),
    },
  },
}));

vi.mock('@/hooks/useAdminData', async () => {
  const { useState } = await import('react');
  return {
    useAdminData: () => {
      const [activeTab, setActiveTab] = useState('users');
      return { ...controllerFixture, ui: { ...controllerFixture.ui, activeTab, setActiveTab } };
    },
  };
});

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: null,
    session: null,
    loading: false,
    signOut: vi.fn(),
  }),
}));

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

import AdminDashboard from '../AdminDashboard';

const renderPage = () =>
  render(
    <MemoryRouter>
      <AdminDashboard />
    </MemoryRouter>
  );

describe('AdminDashboard sections (ticket #25)', () => {
  it('renders the default users section', () => {
    renderPage();

    expect(screen.getByText('User Management')).toBeInTheDocument();
    expect(screen.getByText('No users found')).toBeInTheDocument();
    expect(screen.queryByText('Document Management')).not.toBeInTheDocument();
  });

  it('switches to the documents section from the tab nav', async () => {
    renderPage();

    await userEvent.click(screen.getByRole('tab', { name: 'Documents' }));

    expect(await screen.findByText('Document Management')).toBeInTheDocument();
    expect(screen.getByText('No documents found')).toBeInTheDocument();
    expect(screen.queryByText('User Management')).not.toBeInTheDocument();
  });

  it('switches to the analytics section from the tab nav', async () => {
    renderPage();

    await userEvent.click(screen.getByRole('tab', { name: 'Analytics' }));

    expect(await screen.findByText('Analytics & Reports')).toBeInTheDocument();
    expect(screen.queryByText('User Management')).not.toBeInTheDocument();
  });

  it('renders the audit trail section (crashed before ticket #25: empty SelectItem value)', async () => {
    renderPage();

    await userEvent.click(screen.getByRole('tab', { name: 'Audit Trail' }));

    expect(await screen.findByText('Audit Trail Viewer')).toBeInTheDocument();
    expect(screen.getByText('All requests')).toBeInTheDocument();
    expect(screen.queryByText('User Management')).not.toBeInTheDocument();
  });

  it('exports an audit trail PDF for the selected request (ticket #41)', async () => {
    const fakeWin = { location: { href: '' }, close: vi.fn() };
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => fakeWin as unknown as Window);
    const previousRequest = controllerFixture.filters.selectedRequestId;
    const previousIds = controllerFixture.data.requestIds;
    controllerFixture.filters.selectedRequestId = 'req-1';
    controllerFixture.data.requestIds = [{ id: 'req-1', title: 'Contract' }];
    controllerFixture.actions.handleGenerateAuditTrail.mockClear();

    try {
      renderPage();
      await userEvent.click(screen.getByRole('tab', { name: 'Audit Trail' }));

      await userEvent.click(
        await screen.findByRole('button', { name: 'Export audit trail PDF' })
      );

      await waitFor(() =>
        expect(controllerFixture.actions.handleGenerateAuditTrail).toHaveBeenCalledWith('req-1')
      );
      expect(openSpy).toHaveBeenCalledWith('', '_blank', 'noopener');
      await waitFor(() => expect(fakeWin.location.href).toBe('https://cdn.example/audit.pdf'));
    } finally {
      controllerFixture.filters.selectedRequestId = previousRequest;
      controllerFixture.data.requestIds = previousIds;
      openSpy.mockRestore();
    }
  });
});
