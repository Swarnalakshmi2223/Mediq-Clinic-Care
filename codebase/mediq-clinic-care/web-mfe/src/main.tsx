import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { MfeContext, MfeModule, MfeRole } from './contract';
import { remoteUrl } from './remoteUrls';
import './styles.css';

const roles: Array<{ role: MfeRole; label: string }> = [
  { role: 'patient', label: 'Patient' },
  { role: 'doctor', label: 'Doctor' },
  { role: 'staff', label: 'Clinic Staff' },
  { role: 'admin', label: 'Admin' },
];

const contextBase = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1',
  fullAppUrl: import.meta.env.VITE_FULL_APP_URL || 'http://localhost:8081',
};

function App() {
  const [role, setRole] = useState<MfeRole>('patient');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const mountPoint = useRef<HTMLDivElement>(null);
  const currentMount = useRef<(() => void) | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    currentMount.current?.();

    import(/* @vite-ignore */ remoteUrl(role))
      .then((remote) => {
        if (!active || !mountPoint.current) return;
        const context: MfeContext = { ...contextBase, role };
        const mounted = (remote as MfeModule).mount(mountPoint.current, context);
        currentMount.current = mounted.unmount;
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setLoading(false);
        setError(`Unable to load the ${role} remote. Start the MFE remote server or configure its URL.`);
      });

    return () => {
      active = false;
      currentMount.current?.();
      currentMount.current = null;
    };
  }, [role]);

  const activeLabel = useMemo(() => roles.find((item) => item.role === role)?.label, [role]);

  return (
    <div className="mfe-shell">
      <header className="mfe-shell-header">
        <div className="mfe-brand"><span className="mfe-brand-mark">M</span><span>MediQ</span></div>
        <span className="mfe-shell-badge">Federated web shell</span>
      </header>
      <nav className="mfe-nav" aria-label="MediQ remote portals">
        {roles.map((item) => (
          <button className={item.role === role ? 'mfe-nav-active' : ''} key={item.role} onClick={() => setRole(item.role)}>
            {item.label}
          </button>
        ))}
      </nav>
      <div className="mfe-main">
        <div className="mfe-runtime-status">
          <span>Remote: {activeLabel}</span>
          <code>{remoteUrl(role)}</code>
        </div>
        {loading && <div className="mfe-loading">Loading remote module…</div>}
        {error && <div className="mfe-error" role="alert">{error}</div>}
        <div ref={mountPoint} />
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
