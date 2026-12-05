import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  errorMessage,
  getCurrentUser,
  logout,
  requestData,
  sendData,
  type UserProfile,
} from './api';
import { Dashboard, DoctorDashboard, type Notify } from './Dashboard';
import { login, registration } from './form-validation';

function AuthForm({
  register,
  onSuccess,
  setToast,
}: {
  register: boolean;
  setToast: Notify;
  onSuccess: (user: UserProfile) => void;
}) {
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const result = (register ? registration : login).safeParse(fields);
    if (!result.success) {
      const issue = result.error.issues[0]!;
      setToast({ kind: 'error', message: issue.message });
      const field = event.currentTarget.elements.namedItem(
        String(issue.path[0]),
      );
      if (field instanceof HTMLInputElement) field.focus();
      return;
    }
    setPending(true);
    setToast(null);
    try {
      const profile = await requestData<UserProfile>(
        register ? '/auth/register' : '/auth/login',
        sendData('POST', result.data),
      );
      onSuccess(profile);
    } catch (e) {
      setToast({ kind: 'error', message: errorMessage(e) });
    } finally {
      setPending(false);
    }
  }
  return (
    <main className="auth">
      <section className="panel auth-panel">
        <h1>{register ? 'Create an account' : 'Sign in to Sweety'}</h1>
        <p className="muted">
          {register
            ? 'Start your personal glucose log.'
            : 'Access your readings and reports.'}
        </p>
        <form noValidate onSubmit={submit}>
          <fieldset disabled={pending}>
            {register && (
              <label>
                Name
                <input name="name" autoComplete="name" aria-required="true" />
              </label>
            )}
            <label>
              Email address
              <input
                name="email"
                type="email"
                autoComplete="email"
                aria-required="true"
              />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                autoComplete={register ? 'new-password' : 'current-password'}
                aria-required="true"
              />
            </label>
            {register && <small>Use at least 8 characters.</small>}

            <button className="primary">
              {pending
                ? 'Please wait…'
                : register
                  ? 'Create account'
                  : 'Sign in'}
            </button>
          </fieldset>
        </form>
        <p>
          {register ? 'Already have an account?' : 'New to Sweety?'}{' '}
          <a href={register ? '#/login' : '#/register'}>
            {register ? 'Sign in' : 'Create an account'}
          </a>
        </p>
      </section>
    </main>
  );
}

export function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [session, setSession] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  );
  const [attempt, retry] = useState(0);
  const [hash, setHash] = useState(window.location.hash);
  const [toast, setToast] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  const [signingOut, setSigningOut] = useState(false);
  useEffect(() => {
    const update = () => setHash(window.location.hash);
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    getCurrentUser(
      AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
    )
      .then((profile) => {
        if (active) {
          setUser(profile);
          setSession('ready');
        }
      })
      .catch(() => {
        if (active) setSession('error');
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt]);
  const expired = useCallback(() => {
    setUser(null);
    setToast({
      kind: 'error',
      message: 'Your session expired. Please sign in again.',
    });
    window.location.hash = '/login';
  }, []);
  async function signOut() {
    setSigningOut(true);
    try {
      await logout();
      setUser(null);
      setToast({ kind: 'success', message: 'Signed out.' });
      window.location.hash = '/login';
    } catch {
      setToast({
        kind: 'error',
        message: 'Could not sign out. Please try again.',
      });
    } finally {
      setSigningOut(false);
    }
  }
  return (
    <>
      <header className="top">
        <div className="shell mast">
          <div className="brand">
            <span aria-hidden="true" className="mark">
              s
            </span>
            sweety<span className="brand-dot">.</span>
          </div>
          {user && (
            <div className="account">
              <span>{user.name}</span>
              <button disabled={signingOut} onClick={signOut}>
                {signingOut ? 'Signing out…' : 'Sign out'}
              </button>
            </div>
          )}
        </div>
      </header>
      {toast && (
        <div className={`reading-toast reading-toast--${toast.kind}`}>
          <p role={toast.kind === 'error' ? 'alert' : 'status'}>
            {toast.message}
          </p>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setToast(null)}
          >
            ×
          </button>
        </div>
      )}
      {session === 'loading' ? (
        <main className="shell">
          <p role="status">Loading your session…</p>
        </main>
      ) : session === 'error' ? (
        <main className="shell">
          <p role="alert">Could not load your session.</p>
          <button
            onClick={() => {
              setSession('loading');
              retry((n) => n + 1);
            }}
          >
            Try again
          </button>
        </main>
      ) : user ? (
        user.role === 'DOCTOR' ? (
          <DoctorDashboard key={user.id} onExpired={expired} />
        ) : (
          <Dashboard setToast={setToast} key={user.id} onExpired={expired} />
        )
      ) : (
        <AuthForm
          setToast={setToast}
          key={hash === '#/register' ? 'register' : 'login'}
          register={hash === '#/register'}
          onSuccess={(profile) => {
            setToast({
              kind: 'success',
              message:
                hash === '#/register' ? 'Account created.' : 'Signed in.',
            });
            setUser(profile);
            window.location.hash = '/dashboard';
          }}
        />
      )}
    </>
  );
}
