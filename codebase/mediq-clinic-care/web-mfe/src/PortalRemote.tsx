import { useEffect, useMemo, useState } from 'react';
import type { MfeContext, MfeRole } from './contract';
import './styles.css';

const roleMeta: Record<MfeRole, { title: string; subtitle: string; route: string; actions: string[] }> = {
  patient: {
    title: 'Patient Care Portal',
    subtitle: 'Appointments, live queue, medicines, lab reports, and follow-ups.',
    route: '/patient',
    actions: ['Book an appointment', 'Track your queue', 'Review lab reports'],
  },
  doctor: {
    title: 'Doctor Console',
    subtitle: 'Daily consultations, queue control, prescriptions, and lab review.',
    route: '/doctor',
    actions: ["Manage today's queue", 'Create prescriptions', 'Review lab requests'],
  },
  staff: {
    title: 'Clinic Staff Desk',
    subtitle: 'Patient registration, arrivals, rescheduling, and laboratory workflows.',
    route: '/staff',
    actions: ['Register a patient', 'Manage arrivals', 'Process lab reports'],
  },
  admin: {
    title: 'Admin Operations',
    subtitle: 'Departments, users, access status, audit trail, and infrastructure health.',
    route: '/admin',
    actions: ['Manage departments', 'Review users', 'Inspect audit events'],
  },
};

export function PortalRemote({ context }: { context: MfeContext }) {
  const meta = roleMeta[context.role];
  const [health, setHealth] = useState<'checking' | 'healthy' | 'degraded'>('checking');

  useEffect(() => {
    let active = true;
    fetch(`${context.apiBaseUrl}/health`)
      .then((response) => {
        if (active) setHealth(response.ok ? 'healthy' : 'degraded');
      })
      .catch(() => {
        if (active) setHealth('degraded');
      });
    return () => {
      active = false;
    };
  }, [context.apiBaseUrl]);

  const healthLabel = useMemo(
    () => (health === 'checking' ? 'Checking BFF' : health === 'healthy' ? 'BFF online' : 'BFF unavailable'),
    [health]
  );

  return (
    <main className="mfe-portal">
      <div className="mfe-eyebrow">MediQ independently deployed web microfrontend</div>
      <div className="mfe-heading-row">
        <div>
          <h1>{meta.title}</h1>
          <p>{meta.subtitle}</p>
        </div>
        <span className={`mfe-health mfe-health-${health}`}>{healthLabel}</span>
      </div>
      <section className="mfe-card">
        <div className="mfe-card-kicker">Remote module loaded</div>
        <h2>Role workspace</h2>
        <ul>
          {meta.actions.map((action) => <li key={action}>{action}</li>)}
        </ul>
        <a className="mfe-primary" href={`${context.fullAppUrl}${meta.route}`}>
          Open full MediQ workspace
        </a>
      </section>
    </main>
  );
}
