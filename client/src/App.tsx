import { useEffect, useState } from 'react';
import { getHealth } from './api';
import { SessionControls } from './SessionControls';

export function App() {
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<'loading' | 'online' | 'offline'>(
    'loading',
  );

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    let active = true;
    getHealth(controller.signal)
      .then(() => {
        if (active) setStatus('online');
      })
      .catch(() => {
        if (active) setStatus('offline');
      })
      .finally(() => window.clearTimeout(timeout));
    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [attempt]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-6 py-6">
          <span
            aria-hidden="true"
            className="grid h-11 w-11 place-items-center rounded-2xl bg-teal-800 text-xl font-bold text-white"
          >
            s
          </span>
          <span className="text-2xl font-semibold tracking-tight">
            sweety<span className="text-teal-700">.</span>
          </span>
          <span className="ml-auto text-sm text-slate-500">
            Blood glucose tracker
          </span>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-6 py-16 sm:py-24">
        <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-teal-800">
          Your daily record
        </p>
        <h1 className="max-w-2xl text-4xl leading-tight font-semibold tracking-tight sm:text-6xl">
          A little clarity,
          <br />
          every day.
        </h1>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-600">
          A simple place to keep your blood glucose readings together, one day
          at a time.
        </p>
        <section
          aria-labelledby="setup-title"
          className="mt-12 max-w-2xl rounded-3xl border border-slate-200 bg-white p-6 sm:p-8"
        >
          <h2 id="setup-title" className="text-xl font-semibold">
            Getting things ready
          </h2>
          <p className="mt-3 leading-relaxed text-slate-600">
            Reading entry and reports will be available in a later update.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-5">
            <p role="status" className="text-sm text-slate-600">
              {status === 'loading' && 'Connecting to the service…'}
              {status === 'online' && 'Service connected'}
              {status === 'offline' && 'Unable to connect to the service.'}
            </p>
            {status === 'offline' && (
              <button
                type="button"
                onClick={() => {
                  setStatus('loading');
                  setAttempt((value) => value + 1);
                }}
                className="rounded-lg bg-teal-800 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-teal-800"
              >
                Try again
              </button>
            )}
          </div>
          {status === 'online' && <SessionControls />}
        </section>
      </main>
      <footer className="mx-auto max-w-5xl px-6 pb-8 text-sm text-slate-500">
        For personal record keeping. Sweety does not provide medical advice.
      </footer>
    </div>
  );
}
