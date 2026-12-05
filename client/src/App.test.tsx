import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { App } from './App';
import type { Reading } from './readings';

const profile = {
  role: 'PATIENT',
  id: 'c31b605c-2e6d-4bf1-bb73-c4ad9de5ff70',
  name: 'Jamie',
  email: 'jamie@example.test',
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify({ data }), { status });
afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

test('a protected dashboard requires login and displays the backend validation message', async () => {
  window.location.hash = '/dashboard';
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(json(null, 401))
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { message: 'Email or password is incorrect.' },
        }),
        { status: 401 },
      ),
    );
  vi.stubGlobal('fetch', fetchMock);
  render(<App />);
  fireEvent.change(await screen.findByLabelText('Email address'), {
    target: { value: profile.email },
  });
  fireEvent.change(screen.getByLabelText('Password'), {
    target: { value: 'wrong password' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Email or password is incorrect.',
  );
  expect(screen.queryByText('Reading history')).toBeNull();
});

test('registration opens the dashboard, reading changes refresh history, and logout clears it', async () => {
  window.location.hash = '/register';
  let rows: Reading[] = [];
  const fetchMock = vi.fn(async (url: string, options: RequestInit) => {
    expect(options.credentials).toBe('include');
    if (url.endsWith('/auth/me')) return json(null, 401);
    if (url.endsWith('/auth/register')) return json(profile, 201);
    if (url.endsWith('/auth/logout'))
      return new Response(null, { status: 204 });
    if (url.includes('/reports/'))
      return json({
        startDate: '2024-02-01',
        endDate: '2024-02-01',
        count: rows.length,
        average: rows[0]?.glucoseValue ?? null,
        lowest: rows[0]?.glucoseValue ?? null,
        highest: rows[0]?.glucoseValue ?? null,
        readings: rows,
      });
    if (options.method === 'DELETE') {
      rows = [];
      return new Response(null, { status: 204 });
    }
    if (options.method === 'POST' || options.method === 'PUT') {
      rows = [{ id: 'reading-1', ...JSON.parse(String(options.body)) }];
      return json(rows[0]);
    }
    return new Response(
      JSON.stringify({
        data: rows,
        pagination: {
          page: 1,
          limit: 20,
          total: rows.length,
          totalPages: rows.length ? 1 : 0,
        },
      }),
    );
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<App />);
  fireEvent.change(await screen.findByLabelText('Name'), {
    target: { value: profile.name },
  });
  fireEvent.change(screen.getByLabelText('Email address'), {
    target: { value: profile.email },
  });
  fireEvent.change(screen.getByLabelText('Password'), {
    target: { value: 'sample password' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
  expect(await screen.findByText('No readings for this period.')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Reading date'), {
    target: { value: '2024-02-01' },
  });
  fireEvent.change(screen.getByLabelText('Glucose (mg/dL)'), {
    target: { value: '111' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save reading' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
  expect(screen.getByLabelText('Glucose (mg/dL)')).toHaveValue('111');
  fireEvent.change(screen.getByLabelText('Glucose (mg/dL)'), {
    target: { value: '123' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(await screen.findByText('Reading updated.')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
  await waitFor(() =>
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/reports/monthly?date=2024-02-01&include=readings',
      expect.anything(),
    ),
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
  expect(rows).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Confirm delete' }));
  expect(
    await screen.findByText('Your saved readings will appear here.'),
  ).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
  expect(
    await screen.findByRole('heading', { name: 'Sign in to Sweety' }),
  ).toBeVisible();
  expect(screen.queryByText('Glucose dashboard')).toBeNull();
});

test('moves between reading history pages', async () => {
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/auth/me')) return json(profile);
    if (url.includes('/reports/')) return json(null);
    const page = Number(
      new URL(url, 'http://localhost').searchParams.get('page'),
    );
    return new Response(
      JSON.stringify({
        data: [
          {
            id: String(page),
            readingDate: '2024-02-01',
            timeSlot: 'AFTER_LUNCH',
            glucoseValue: 100 + page,
          },
        ],
        pagination: { page, totalPages: 2, limit: 20, total: 21 },
      }),
    );
  });
  render(<App />);
  expect(
    await screen.findByRole('button', { name: 'Previous' }),
  ).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(await screen.findByText('102 mg/dL')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
  expect(await screen.findByText('101 mg/dL')).toBeVisible();
});

test('expired sessions hide private data and return to login', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(json(profile))
      .mockImplementation(async () => json(null, 401)),
  );
  render(<App />);
  expect(
    await screen.findByText('Your session expired. Please sign in again.'),
  ).toBeVisible();
  expect(screen.queryByText('Reading history')).toBeNull();
});

test('doctor dashboard loads the selected patient report and offers read-only controls', async () => {
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    calls.push(url);
    if (url.endsWith('/auth/me')) return json({ ...profile, role: 'DOCTOR' });
    if (url.endsWith('/doctor/patients'))
      return json([
        { id: 'one', name: 'Patient One' },
        { id: 'two', name: 'Patient Two' },
      ]);
    return json({
      startDate: '2024-02-01',
      endDate: '2024-02-01',
      count: 0,
      highest: null,
      lowest: null,
      average: null,
    });
  });
  render(<App />);
  const select = await screen.findByLabelText('Patient');
  fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
  fireEvent.change(select, { target: { value: 'two' } });
  await waitFor(() =>
    expect(
      calls.some((url) =>
        url.includes('/doctor/patients/two/reports/monthly?'),
      ),
    ).toBe(true),
  );
  expect(screen.queryByText('Add a reading')).toBeNull();
  expect(screen.queryByText('Reading history')).toBeNull();
});

test('a failed session check can be retried', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(json(null, 401)),
  );
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('button', { name: 'Sign in' })).toBeVisible();
});

test.each([
  ['/register', '', '', '', 'Enter your name.'],
  ['/register', 'Jamie', 'invalid', 'password', 'Enter a valid email address.'],
  ['/register', 'Jamie', profile.email, 'short', 'Use at least 8 characters'],
  ['/login', '', profile.email, '', 'Enter your password.'],
])(
  'validates %s in the browser: %s %s %s',
  async (route, name, email, password, message) => {
    window.location.hash = route!;
    const fetchMock = vi.fn().mockResolvedValueOnce(json(null, 401));
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    const emailField = await screen.findByLabelText('Email address');
    if (name)
      fireEvent.change(screen.getByLabelText('Name'), {
        target: { value: name },
      });
    fireEvent.change(emailField, { target: { value: email } });
    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: password },
    });
    fireEvent.click(
      screen.getByRole('button', {
        name: route === '/register' ? 'Create account' : 'Sign in',
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(message!);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  },
);

function openReadingForm(save = vi.fn()) {
  vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
    if (url.endsWith('/auth/me')) return json(profile);
    if (url.includes('/reports/')) return json(null);
    if (options.method === 'POST') return save();
    return Response.json({ data: [], pagination: { page: 1, totalPages: 0 } });
  });
  render(<App />);
  return save;
}

test.each([
  ['', '100', 'Choose a valid reading date.'],
  ['2024-02-01', '', 'Enter your glucose value.'],
  ['2024-02-01', 'abc', 'Enter a whole number'],
  ['2024-02-01', '100.5', 'Enter a whole number'],
  ['2024-02-01', '39', 'between 40 and 600'],
  ['2024-02-01', '601', 'between 40 and 600'],
  ['9999-01-01', '100', 'cannot be in the future'],
])(
  'shows a validation toast for date "%s" and glucose "%s"',
  async (date, glucose, message) => {
    const save = openReadingForm();
    fireEvent.change(await screen.findByLabelText('Reading date'), {
      target: { value: date },
    });
    fireEvent.change(screen.getByLabelText('Glucose (mg/dL)'), {
      target: { value: glucose },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save reading' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message!);
    expect(save).not.toHaveBeenCalled();
  },
);

test('disables save while pending and shows the duplicate-slot toast with the input preserved', async () => {
  let finish!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  const save = openReadingForm(vi.fn(() => pending));
  const glucose = await screen.findByLabelText('Glucose (mg/dL)');
  fireEvent.change(glucose, { target: { value: '120' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save reading' }));
  expect(screen.getByRole('button', { name: /Please wait/ })).toBeDisabled();
  expect(save).toHaveBeenCalledTimes(1);
  const message = 'You already have a Morning fasting reading for this date.';
  finish(
    Response.json(
      { error: { code: 'DUPLICATE_SLOT', message } },
      { status: 409 },
    ),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(message);
  expect(screen.getByRole('button', { name: 'Save reading' })).toBeEnabled();
  expect(glucose).toHaveValue('120');
});
