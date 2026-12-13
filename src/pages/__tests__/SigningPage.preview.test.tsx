import { render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Ticket #42: anonymous signers get their preview through a token-validated
// edge function — the browser can't create storage signed URLs (storage RLS
// only lets users read their own folder), which is why recipients saw the
// "Document preview not available" fallback.

const { rpcMock, invokeMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  invokeMock: vi.fn(),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: (...args: unknown[]) => rpcMock(...args),
    from: vi.fn(() => {
      throw new Error('SigningPage must use token RPCs, not direct table access');
    }),
    storage: {
      from: vi.fn(() => {
        throw new Error('anon signers must not touch storage directly — use get-signing-preview');
      }),
    },
    functions: { invoke: (...args: unknown[]) => invokeMock(...args) },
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

describe('SigningPage document preview (ticket #42)', () => {
  beforeEach(() => {
    rpcMock.mockReset();
    invokeMock.mockReset();
    rpcMock.mockResolvedValue({ data: context, error: null });
    invokeMock.mockResolvedValue({
      data: { url: 'https://storage.example/signed/contract.pdf' },
      error: null,
    });
  });

  it('fetches the preview URL through get-signing-preview with the signing token', async () => {
    render(<SigningPage />);

    await waitFor(() =>
      expect(invokeMock).toHaveBeenCalledWith('get-signing-preview', {
        body: { token: 'tok-valid-1' },
      })
    );
  });

  it('renders the iframe with the returned signed URL', async () => {
    render(<SigningPage />);

    const iframe = await screen.findByTitle('Document Preview');
    await waitFor(() =>
      expect(iframe.getAttribute('src')).toBe('https://storage.example/signed/contract.pdf')
    );
  });

  it('keeps the honest fallback when the preview cannot be fetched', async () => {
    invokeMock.mockResolvedValue({ data: null, error: { message: 'nope' } });

    render(<SigningPage />);

    expect(await screen.findByText('Document preview not available')).toBeInTheDocument();
  });
});
