import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';

// The signing page must reach the database only through token-validated
// RPCs — direct table access is what made the old RLS hole exploitable.
const { rpcMock } = vi.hoisted(() => ({ rpcMock: vi.fn() }));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: (...args: unknown[]) => rpcMock(...args),
    from: vi.fn(() => {
      throw new Error('SigningPage must use token RPCs, not direct table access');
    }),
    storage: {
      from: vi.fn(() => ({
        createSignedUrl: vi
          .fn()
          .mockResolvedValue({ data: { signedUrl: '' }, error: null }),
      })),
    },
    functions: {
      invoke: vi.fn().mockResolvedValue({ data: {}, error: null }),
    },
  },
}));

vi.mock('react-router-dom', () => ({
  useParams: () => ({ token: 'tok-valid-1' }),
  useNavigate: () => vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

import SigningPage from '../SigningPage';

const context = {
  recipient: {
    id: 'ffffffff-0000-0000-0000-000000000001',
    name: 'Alice',
    email: 'alice@example.com',
    role: 'signer',
    status: 'pending',
    signed_at: null,
    viewed_at: null,
  },
  request: {
    id: 'eeeeeeee-0000-0000-0000-000000000001',
    title: 'Contract for Signing',
    message: 'Please sign by Friday',
    sender_id: '11111111-1111-1111-1111-111111111111',
    status: 'sent',
    expires_at: null,
    created_at: '2026-01-01T00:00:00Z',
  },
  document: {
    id: 'dddddddd-0000-0000-0000-000000000001',
    title: 'Contract for Signing',
    file_path: 'sender/contract.pdf',
  },
};

describe('SigningPage token RPCs', () => {
  beforeEach(() => {
    rpcMock.mockReset();
  });

  it('loads the signing context through get_signing_context and renders it', async () => {
    rpcMock.mockResolvedValue({ data: context, error: null });

    render(<SigningPage />);

    expect(await screen.findByText('Contract for Signing')).toBeInTheDocument();
    expect(screen.getByText('From: 11111111-1111-1111-1111-111111111111')).toBeInTheDocument();
    expect(rpcMock).toHaveBeenCalledWith('get_signing_context', {
      p_token: 'tok-valid-1',
    });
  });

  it('shows the invalid-request state when the token is unknown', async () => {
    rpcMock.mockResolvedValue({ data: null, error: null });

    render(<SigningPage />);

    expect(await screen.findByText('Invalid Request')).toBeInTheDocument();
    expect(rpcMock).toHaveBeenCalledWith('get_signing_context', {
      p_token: 'tok-valid-1',
    });
  });

  it('declines through decline_signing instead of updating the table', async () => {
    rpcMock.mockImplementation((name: string) =>
      name === 'get_signing_context'
        ? Promise.resolve({ data: context, error: null })
        : Promise.resolve({ data: true, error: null })
    );

    render(<SigningPage />);

    await screen.findByText('Contract for Signing');
    await userEvent.click(screen.getByRole('button', { name: 'Decline' }));

    const dialog = await screen.findByRole('dialog');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Decline' })
    );

    await waitFor(() =>
      expect(rpcMock).toHaveBeenCalledWith('decline_signing', {
        p_token: 'tok-valid-1',
      })
    );
  });
});
