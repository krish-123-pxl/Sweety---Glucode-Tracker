import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { SessionControls } from './SessionControls';

const profile = {
  id: 'c31b605c-2e6d-4bf1-bb73-c4ad9de5ff70',
  name: 'Jamie',
  email: 'jamie@example.test',
};

const profileResponse = { ok: true, json: async () => ({ data: profile }) };

afterEach(() => vi.unstubAllGlobals());

test('signs out using the cookie and hides the signed-in state after success', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(profileResponse)
    .mockResolvedValueOnce({ status: 204 });
  vi.stubGlobal('fetch', fetchMock);

  render(<SessionControls />);
  fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));

  expect(screen.getByRole('button', { name: 'Signing out…' })).toBeDisabled();
  expect(await screen.findByText('Signed out.')).toBeInTheDocument();
  expect(screen.queryByText('Signed in as Jamie')).not.toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledWith(
    '/api/auth/logout',
    expect.objectContaining({ method: 'POST', credentials: 'include' }),
  );
});

test('keeps the signed-in state and lets the user retry when sign-out fails', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(profileResponse)
      .mockRejectedValueOnce(new Error('offline')),
  );

  render(<SessionControls />);
  fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Could not sign out',
  );
  expect(screen.getByText('Signed in as Jamie')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Sign out' })).toBeEnabled();
});
