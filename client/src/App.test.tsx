import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { App } from './App';

afterEach(() => vi.unstubAllGlobals());

test('shows a loading state followed by a successful service connection', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue({ status: 401 })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { status: 'ok' } }),
      }),
  );
  render(<App />);
  expect(screen.getByRole('status')).toHaveTextContent('Connecting');
  expect(await screen.findByText('Service connected')).toBeInTheDocument();
});

test('offers a working retry after a failed connection', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValue({ status: 401 })
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: { status: 'ok' } }),
    });
  vi.stubGlobal('fetch', fetchMock);
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('Service connected')).toBeInTheDocument();
  expect(
    fetchMock.mock.calls.filter(([url]) => url === '/api/health'),
  ).toHaveLength(2);
});
