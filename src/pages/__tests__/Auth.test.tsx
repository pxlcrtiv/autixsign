import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Ticket #24: the signup gate must use the shared schemas (ADR-0001 — the
// same PASSWORD_POLICY drives the gate and the meter), and the strength
// meter must actually appear in the UI.

const { signInMock, signUpMock, resetPasswordMock } = vi.hoisted(() => ({
  signInMock: vi.fn().mockResolvedValue({ error: null }),
  signUpMock: vi.fn().mockResolvedValue({ error: null }),
  resetPasswordMock: vi.fn().mockResolvedValue({ error: null }),
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    signIn: signInMock,
    signUp: signUpMock,
    resetPassword: resetPasswordMock,
    user: null,
    loading: false,
  }),
}));

vi.mock('react-router-dom', () => ({
  Navigate: () => null,
  useLocation: () => ({ pathname: '/auth' }),
  useSearchParams: () => [{ get: () => null }],
}));

import Auth from '../Auth';

const fillSignup = async () => {
  await userEvent.click(screen.getByRole('tab', { name: 'Sign Up' }));
  await userEvent.type(screen.getByLabelText('Full Name'), 'Test User');
  await userEvent.type(screen.getByLabelText('Email'), 'user@example.com');
};

describe('Auth signup gate (ADR-0001)', () => {
  beforeEach(() => {
    signInMock.mockClear();
    signUpMock.mockClear();
    resetPasswordMock.mockClear();
  });

  it('blocks a weak password client-side with the policy message', async () => {
    render(<Auth />);
    await fillSignup();
    await userEvent.type(screen.getByLabelText('Password'), 'weak');
    await userEvent.click(screen.getByRole('button', { name: 'Create Account' }));

    await waitFor(() =>
      expect(
        within(screen.getByRole('alert')).getByText(/at least 8 characters/i)
      ).toBeInTheDocument()
    );
    expect(signUpMock).not.toHaveBeenCalled();
  });

  it('blocks a password missing the special character (ADR-0001 gate)', async () => {
    render(<Auth />);
    await fillSignup();
    await userEvent.type(screen.getByLabelText('Password'), 'Str0ngPass');
    await userEvent.click(screen.getByRole('button', { name: 'Create Account' }));

    await waitFor(() =>
      expect(
        within(screen.getByRole('alert')).getByText(/special character/i)
      ).toBeInTheDocument()
    );
    expect(signUpMock).not.toHaveBeenCalled();
  });

  it('submits valid credentials to signUp', async () => {
    render(<Auth />);
    await fillSignup();
    await userEvent.type(screen.getByLabelText('Password'), 'Str0ngP@ss');
    await userEvent.click(screen.getByRole('button', { name: 'Create Account' }));

    await waitFor(() => expect(signUpMock).toHaveBeenCalledTimes(1));
    expect(signUpMock).toHaveBeenCalledWith(
      'user@example.com',
      'Str0ngP@ss',
      'Test User'
    );
  });

  it('shows live strength feedback while typing the password', async () => {
    render(<Auth />);
    await userEvent.click(screen.getByRole('tab', { name: 'Sign Up' }));
    const password = screen.getByLabelText('Password');

    await userEvent.type(password, 'weak');
    expect(screen.getByTestId('password-strength')).toHaveTextContent(/characters/i);

    await userEvent.clear(password);
    await userEvent.type(password, 'Str0ngP@ss');
    expect(screen.getByTestId('password-strength')).toHaveTextContent(/strong/i);
  });
});
