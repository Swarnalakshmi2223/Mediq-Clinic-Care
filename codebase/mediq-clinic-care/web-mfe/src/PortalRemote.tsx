import { useEffect, useMemo, useState } from 'react';
import { mfeFetch } from './api';
import type { MfeContext, MfeId } from './contract';
import { LabsMfe } from './LabsMfe';
import { PrescriptionsMfe } from './PrescriptionsMfe';
import { QueueBookingMfe } from './QueueBookingMfe';
import './styles.css';

interface HealthResponse {
  status: string;
  dependencies: {
    postgres: { status: string };
    mongodb: { status: string };
    redis: { status: string };
    kafka: { status: string };
    ai: { status?: string; provider: string; configured: boolean };
  };
}

interface AdminOverview {
  metrics: {
    totalPatients: number;
    totalDoctors: number;
    totalStaff: number;
    todayAppointments: number;
    pendingLabRequests: number;
    outboxPending: number;
  };
}

const metaById: Record<MfeId, { title: string; subtitle: string; route: string; eyebrow: string }> = {
  'queue-booking': {
    eyebrow: 'Clinical Microfrontend 1 of 3',
    title: 'Queue & Booking MFE',
    subtitle: 'Search doctors, view live slots, generate atomic queue tokens, and track wait estimates via the BFF.',
    route: '/patient/doctors',
  },
  prescriptions: {
    eyebrow: 'Clinical Microfrontend 2 of 3',
    title: 'Prescriptions & Pill Reminders MFE',
    subtitle: 'Manage Morning, Afternoon, and Night medication schedules, low-stock refill warnings, and adherence logs.',
    route: '/patient/prescriptions',
  },
  labs: {
    eyebrow: 'Clinical Microfrontend 3 of 3',
    title: 'Lab Reports & AI Summary MFE',
    subtitle: 'Track lab statuses, inspect highlighted out-of-range biomarkers, and generate plain-language summaries.',
    route: '/patient/labs',
  },
  patient: {
    eyebrow: 'Role Portal Remote • Patient',
    title: 'Patient Care Portal',
    subtitle: 'Live appointments, queue tokens, medication schedules, lab reports, and follow-up bookings.',
    route: '/patient',
  },
  doctor: {
    eyebrow: 'Role Portal Remote • Doctor',
    title: 'Doctor Console',
    subtitle: 'Daily consultations, live queue flow, digital prescriptions, break controls, and lab report review.',
    route: '/doctor',
  },
  staff: {
    eyebrow: 'Role Portal Remote • Clinic Staff',
    title: 'Clinic Staff Desk',
    subtitle: 'Walk-in check-ins, front-desk queue arrivals, rescheduling assistance, and laboratory report uploads.',
    route: '/staff',
  },
  admin: {
    eyebrow: 'Role Portal Remote • Admin',
    title: 'Admin Operations',
    subtitle: 'Directory governance, departments, infrastructure dependency status, CDC/outbox telemetry, and audit logs.',
    route: '/admin',
  },
};

export function PortalRemote({ context }: { context: MfeContext }) {
  const meta = metaById[context.role];
  const [health, setHealth] = useState<'checking' | 'healthy' | 'degraded'>('checking');
  const [deps, setDeps] = useState<HealthResponse['dependencies'] | null>(null);
  const [adminOverview, setAdminOverview] = useState<AdminOverview['metrics'] | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`${context.apiBaseUrl}/health`)
      .then(async (response) => {
        const payload = (await response.json().catch(() => null)) as HealthResponse | null;
        if (!active) return;
        setHealth(response.ok ? 'healthy' : 'degraded');
        if (payload?.dependencies) setDeps(payload.dependencies);
      })
      .catch(() => {
        if (active) setHealth('degraded');
      });
    return () => {
      active = false;
    };
  }, [context.apiBaseUrl]);

  useEffect(() => {
    if (context.role !== 'admin' || !context.authToken || context.user?.role !== 'ADMIN') {
      setAdminOverview(null);
      return;
    }
    let active = true;
    mfeFetch<AdminOverview>(context.apiBaseUrl, '/admin/overview', context.authToken)
      .then((res) => {
        if (active) setAdminOverview(res.metrics);
      })
      .catch(() => {
        if (active) setAdminOverview(null);
      });
    return () => {
      active = false;
    };
  }, [context.apiBaseUrl, context.authToken, context.role, context.user?.role]);

  const healthLabel = useMemo(
    () => (health === 'checking' ? 'Checking BFF' : health === 'healthy' ? 'BFF online' : 'BFF unavailable'),
    [health]
  );

  return (
    <main className="mfe-portal">
      <div className="mfe-eyebrow">{meta.eyebrow}</div>
      <div className="mfe-heading-row">
        <div>
          <h1>{meta.title}</h1>
          <p>{meta.subtitle}</p>
        </div>
        <div className="mfe-heading-actions">
          <span className={`mfe-health mfe-health-${health}`}>{healthLabel}</span>
          <a className="mfe-secondary-btn" href={`${context.fullAppUrl}${meta.route}`}>
            Open full Expo screen
          </a>
        </div>
      </div>

      {context.role === 'queue-booking' ? <QueueBookingMfe context={context} /> : null}
      {context.role === 'prescriptions' ? <PrescriptionsMfe context={context} /> : null}
      {context.role === 'labs' ? <LabsMfe context={context} /> : null}

      {context.role === 'patient' ? (
        <div className="mfe-stack">
          <QueueBookingMfe context={context} />
          <PrescriptionsMfe context={context} />
        </div>
      ) : null}

      {context.role === 'doctor' || context.role === 'staff' ? <LabsMfe context={context} /> : null}

      {context.role === 'admin' ? (
        <div className="mfe-grid">
          <section className="mfe-card">
            <div className="mfe-card-kicker">Polyglot + Streaming Infrastructure</div>
            <h2>Live BFF Dependency Health</h2>
            {!deps ? (
              <p className="mfe-muted">Checking PostgreSQL, MongoDB, Redis, Kafka/Redpanda, and AI…</p>
            ) : (
              <div className="mfe-list-stack">
                <div className="mfe-row-card">
                  <span>PostgreSQL (SQL Core)</span>
                  <span className="mfe-badge mfe-badge-ok">{deps.postgres.status}</span>
                </div>
                <div className="mfe-row-card">
                  <span>MongoDB (NoSQL Docs &amp; Logs)</span>
                  <span className="mfe-badge mfe-badge-ok">{deps.mongodb.status}</span>
                </div>
                <div className="mfe-row-card">
                  <span>Redis (Queue &amp; Slot Cache)</span>
                  <span className="mfe-badge mfe-badge-info">{deps.redis.status}</span>
                </div>
                <div className="mfe-row-card">
                  <span>Redpanda / Kafka (Events &amp; CDC)</span>
                  <span className="mfe-badge mfe-badge-info">{deps.kafka.status}</span>
                </div>
                <div className="mfe-row-card">
                  <span>AI Lab Summary ({deps.ai.provider})</span>
                  <span className="mfe-badge">{deps.ai.status || (deps.ai.configured ? 'UP' : 'NOT_CONFIGURED')}</span>
                </div>
              </div>
            )}
          </section>

          <section className="mfe-card">
            <div className="mfe-card-kicker">Admin KPI Telemetry</div>
            <h2>Clinic Operations Snapshot</h2>
            {!adminOverview ? (
              <p className="mfe-muted">Sign in above as Admin to view live clinical counts and outbox depth.</p>
            ) : (
              <div className="mfe-stat-grid">
                <div className="mfe-stat-tile">
                  <span className="mfe-muted">Patients</span>
                  <strong>{adminOverview.totalPatients}</strong>
                </div>
                <div className="mfe-stat-tile">
                  <span className="mfe-muted">Doctors</span>
                  <strong>{adminOverview.totalDoctors}</strong>
                </div>
                <div className="mfe-stat-tile">
                  <span className="mfe-muted">Today&apos;s Visits</span>
                  <strong>{adminOverview.todayAppointments}</strong>
                </div>
                <div className="mfe-stat-tile">
                  <span className="mfe-muted">Pending Labs</span>
                  <strong>{adminOverview.pendingLabRequests}</strong>
                </div>
                <div className="mfe-stat-tile">
                  <span className="mfe-muted">Outbox Backlog</span>
                  <strong>{adminOverview.outboxPending}</strong>
                </div>
              </div>
            )}
          </section>
        </div>
      ) : null}
    </main>
  );
}
