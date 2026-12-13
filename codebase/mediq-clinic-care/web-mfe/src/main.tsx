import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { mfeFetch } from './api';
import type { MfeContext, MfeId, MfeModule, MfeUser } from './contract';
import { remoteUrl } from './remoteUrls';
import './styles.css';

const mfeTabs: Array<{ id: MfeId; label: string; group: string }> = [
  { id: 'queue-booking', label: 'Queue & Booking MFE', group: 'Clinical' },
  { id: 'prescriptions', label: 'Prescriptions MFE', group: 'Clinical' },
  { id: 'labs', label: 'Lab Reports MFE', group: 'Clinical' },
  { id: 'patient', label: 'Patient', group: 'Role' },
  { id: 'doctor', label: 'Doctor', group: 'Role' },
  { id: 'staff', label: 'Clinic Staff', group: 'Role' },
  { id: 'admin', label: 'Admin', group: 'Role' },
];

const sampleAccounts = [
  { label: 'Patient', email: 'ananya.sharma@mediq.demo' },
  { label: 'Doctor', email: 'priya.nair@mediq.demo' },
  { label: 'Staff', email: 'staff@mediq.demo' },
  { label: 'Admin', email: 'admin@mediq.demo' },
];

const contextBase = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1',
  fullAppUrl: import.meta.env.VITE_FULL_APP_URL || 'http://localhost:8081',
};

function App() {
  const [activeMfe, setActiveMfe] = useState<MfeId>('queue-booking');
  const [authToken, setAuthToken] = useState<string | null>(() =>
    typeof window !== 'undefined' ? window.sessionStorage.getItem('mediq_mfe_token') : null
  );
  const [user, setUser] = useState<MfeUser | null>(() => {
    if (typeof window === 'undefined') return null;
    const raw = window.sessionStorage.getItem('mediq_mfe_user');
    return raw ? (JSON.parse(raw) as MfeUser) : null;
  });
  const [email, setEmail] = useState('ananya.sharma@mediq.demo');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const mountPoint = useRef<HTMLDivElement>(null);
  const currentMount = useRef<(() => void) | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    currentMount.current?.();

    import(/* @vite-ignore */ remoteUrl(activeMfe))
      .then((remote) => {
        if (!active || !mountPoint.current) return;
        const context: MfeContext = {
          ...contextBase,
          role: activeMfe,
          authToken,
          user,
        };
        const mounted = (remote as MfeModule).mount(mountPoint.current, context);
        currentMount.current = mounted.unmount;
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setLoading(false);
        setError(`Unable to load the ${activeMfe} remote. Run "npm run build" and "npm run preview" inside web-mfe.`);
      });

    return () => {
      active = false;
      currentMount.current?.();
      currentMount.current = null;
    };
  }, [activeMfe, authToken, user]);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await mfeFetch<{ accessToken: string; user: MfeUser }>(
        contextBase.apiBaseUrl,
        '/auth/login',
        null,
        {
          method: 'POST',
          body: JSON.stringify({ identifier: email.trim(), password }),
        }
      );
      setAuthToken(res.accessToken);
      setUser(res.user);
      setPassword('');
      window.sessionStorage.setItem('mediq_mfe_token', res.accessToken);
      window.sessionStorage.setItem('mediq_mfe_user', JSON.stringify(res.user));
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = () => {
    setAuthToken(null);
    setUser(null);
    window.sessionStorage.removeItem('mediq_mfe_token');
    window.sessionStorage.removeItem('mediq_mfe_user');
  };

  const activeLabel = useMemo(() => mfeTabs.find((item) => item.id === activeMfe)?.label, [activeMfe]);

  return (
    <div className="mfe-shell">
      <header className="mfe-shell-header">
        <div className="mfe-brand">
          <span className="mfe-brand-mark">M</span>
          <span>MediQ</span>
        </div>
        <div className="mfe-header-right">
          {user ? (
            <div className="mfe-session-pill">
              <span>
                {user.fullName} ({user.role})
              </span>
              <button type="button" className="mfe-chip" onClick={handleSignOut}>
                Sign Out
              </button>
            </div>
          ) : (
            <form className="mfe-auth-bar" onSubmit={handleSignIn}>
              <div className="mfe-sample-pills">
                {sampleAccounts.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    className={email === acc.email ? 'mfe-chip mfe-chip-active' : 'mfe-chip'}
                    onClick={() => setEmail(acc.email)}
                  >
                    {acc.label}
                  </button>
                ))}
              </div>
              <input
                aria-label="Account email"
                placeholder="Email or phone"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <input
                aria-label="Password"
                type="password"
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button type="submit" className="mfe-primary-sm" disabled={authBusy}>
                {authBusy ? 'Signing in…' : 'Sign In'}
              </button>
            </form>
          )}
          <span className="mfe-shell-badge">Federated MFE + BFF</span>
        </div>
      </header>

      {authError ? (
        <div className="mfe-shell-alert" role="alert">
          {authError}
        </div>
      ) : null}

      <nav className="mfe-nav" aria-label="MediQ microfrontends">
        {mfeTabs.map((item) => (
          <button
            className={item.id === activeMfe ? 'mfe-nav-active' : ''}
            key={item.id}
            onClick={() => setActiveMfe(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <div className="mfe-main">
        <div className="mfe-runtime-status">
          <span>Active Remote: {activeLabel}</span>
          <code>{remoteUrl(activeMfe)}</code>
        </div>
        {loading && <div className="mfe-loading">Loading federated remote module…</div>}
        {error && (
          <div className="mfe-error" role="alert">
            {error}
          </div>
        )}
        <div ref={mountPoint} />
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
