import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  errorMessage,
  getCurrentUser,
  logout,
  requestData,
  sendData,
  type UserProfile,
} from './api';
import { Dashboard } from './Dashboard';

function AuthForm({
  register,
  onSuccess,
}: {
  register: boolean;
  onSuccess: (user: UserProfile) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    setError('');
    try {
      const profile = await requestData<UserProfile>(
        register ? '/auth/register' : '/auth/login',
        sendData('POST', fields),
      );
      onSuccess(profile);
    } catch (e) {
      setError(errorMessage(e));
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
        <form onSubmit={submit}>
          <fieldset disabled={pending}>
            {register && (
              <label>
                Name
                <input
                  name="name"
                  autoComplete="name"
                  required
                  maxLength={100}
                />
              </label>
            )}
            <label>
              Email address
              <input
                name="email"
                type="email"
                autoComplete="email"
                required
                maxLength={254}
              />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                autoComplete={register ? 'new-password' : 'current-password'}
                required
                minLength={register ? 8 : 1}
              />
            </label>
            {register && <small>Use at least 8 characters.</small>}
            {error && <p role="alert">{error}</p>}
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
  const [message, setMessage] = useState('');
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
    setMessage('Your session expired. Please sign in again.');
    window.location.hash = '/login';
  }, []);
  async function signOut() {
    setSigningOut(true);
    try {
      await logout();
      setUser(null);
      setMessage('Signed out.');
      window.location.hash = '/login';
    } catch {
      setMessage('Could not sign out. Please try again.');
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
      {message && (
        <p role="status" className="shell notice">
          {message}
        </p>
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
        <Dashboard key={user.id} onExpired={expired} />
      ) : (
        <AuthForm
          key={hash === '#/register' ? 'register' : 'login'}
          register={hash === '#/register'}
          onSuccess={(profile) => {
            setMessage('');
            setUser(profile);
            window.location.hash = '/dashboard';
          }}
        />
      )}
    </>
  );
}
