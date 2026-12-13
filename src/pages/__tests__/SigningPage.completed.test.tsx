import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Ticket #33: when the last signature lands, complete-signature assembles
// the final signed PDF (process-pdf) and the signer gets a download link —
// previously the assembled document existed nowhere the user could reach.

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
        throw new Error('anon signers must not touch storage directly');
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

// The real SignaturePad needs a canvas; the flow under test is what
// happens AFTER onSave fires.
vi.mock('@/components/SignaturePad', () => ({
  SignaturePad: ({ onSave }: { onSave: (data: string) => void }) => (
    <button onClick={() => onSave('data:image/png;base64,stub')}>mock save</button>
  ),
}));

import SigningPage from '../SigningPage';

const context = {
  recipient: {
    id: 'ffffffff-0000-0000-0000-000000000004',
    name: 'Dave',
    email: 'dave@example.com',
    role: 'signer',
    status: 'pending',
    signed_at: null,
    viewed_at: null,
  },
  request: {
    id: 'eeeeeeee-0000-0000-0000-000000000003',
    title: 'Final Contract',
    message: null,
    sender_id: '11111111-1111-1111-1111-111111111111',
    status: 'sent',
    expires_at: null,
    created_at: '2026-01-01T00:00:00Z',
  },
  document: {
    id: 'dddddddd-0000-0000-0000-000000000001',
    title: 'Final Contract',
    file_path: 'sender/contract.pdf',
  },
};

describe('SigningPage completed-document download (ticket #33)', () => {
  beforeEach(() => {
    rpcMock.mockReset();
    invokeMock.mockReset();
    rpcMock.mockResolvedValue({ data: context, error: null });
    invokeMock.mockResolvedValue({ data: {}, error: null });
  });

  it('offers a download for the assembled document when complete-signature returns one', async () => {
    invokeMock.mockImplementation((fn: string) =>
      fn === 'complete-signature'
        ? Promise.resolve({
            data: { completed: true, completedDocumentUrl: 'https://cdn.example/completed.pdf' },
            error: null,
          })
        : Promise.resolve({ data: { url: 'https://cdn.example/preview.pdf' }, error: null })
    );

    render(<SigningPage />);
    await screen.findByText('Final Contract');

    await userEvent.click(screen.getByRole('button', { name: 'Sign Document' }));
    await userEvent.click(await screen.findByRole('button', { name: 'mock save' }));

    expect(await screen.findByText('Document Signed!')).toBeInTheDocument();
    const download = await screen.findByRole('button', { name: 'Download completed document' });
    expect(download).toBeInTheDocument();
  });

  it('shows no download button when the assembly returned no URL', async () => {
    invokeMock.mockImplementation((fn: string) =>
      fn === 'complete-signature'
        ? Promise.resolve({ data: { completed: true }, error: null })
        : Promise.resolve({ data: { url: 'https://cdn.example/preview.pdf' }, error: null })
    );

    render(<SigningPage />);
    await screen.findByText('Final Contract');

    await userEvent.click(screen.getByRole('button', { name: 'Sign Document' }));
    await userEvent.click(await screen.findByRole('button', { name: 'mock save' }));

    expect(await screen.findByText('Document Signed!')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Download completed document' })).toBeNull()
    );
  });
});
