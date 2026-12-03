import { useEffect, useState } from 'react';
import { getCurrentUser, logout, type UserProfile } from './api';

export function SessionControls() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [status, setStatus] = useState<
    'idle' | 'signing-out' | 'failed' | 'signed-out'
  >('idle');

  useEffect(() => {
    const controller = new AbortController();
    getCurrentUser(controller.signal)
      .then((profile) => {
        if (!controller.signal.aborted) setUser(profile);
      })
      .catch(() => {
        if (!controller.signal.aborted) setUser(null);
      });
    return () => controller.abort();
  }, []);

  async function handleLogout() {
    setStatus('signing-out');
    try {
      await logout();
      setUser(null);
      setStatus('signed-out');
    } catch {
      setStatus('failed');
    }
  }

  if (status === 'signed-out') {
    return (
      <p role="status" className="mt-4 text-sm text-slate-600">
        Signed out.
      </p>
    );
  }
  if (!user) return null;

  return (
    <div className="mt-4 border-t border-slate-100 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-700">Signed in as {user.name}</p>
        <button
          type="button"
          onClick={handleLogout}
          disabled={status === 'signing-out'}
          className="rounded-lg border border-teal-800 px-4 py-2 text-sm font-semibold text-teal-800 hover:bg-teal-50 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-teal-800 disabled:cursor-wait disabled:opacity-60"
        >
          {status === 'signing-out' ? 'Signing out…' : 'Sign out'}
        </button>
      </div>
      {status === 'failed' && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          Could not sign out. Please try again.
        </p>
      )}
    </div>
  );
}
