import { useCallback, useEffect, useState } from 'react';
import { dosePeriodLabel, mfeFetch, todayClinicDate } from './api';
import type { MfeContext } from './contract';

interface MedicineScheduleItem {
  id: string;
  medicineName: string;
  dosage: string;
  scheduledTimeLocal: string;
  instructions?: string | null;
  prescriptionItem?: {
    remainingStockDays?: number | null;
    route?: string;
    prescription?: { code: string };
  } | null;
  todayLog?: { status: 'TAKEN' | 'MISSED' | 'SKIPPED' } | null;
}

interface PrescriptionItem {
  id: string;
  code: string;
  doctor: { specialty: string; user: { fullName: string } };
  items: Array<{
    id: string;
    medicineName: string;
    dosage: string;
    frequencyPerDay: number;
    durationDays: number;
    remainingStockDays?: number | null;
  }>;
}

export function PrescriptionsMfe({ context }: { context: MfeContext }) {
  const [schedules, setSchedules] = useState<MedicineScheduleItem[]>([]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionItem[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const today = todayClinicDate();

  const loadData = useCallback(async () => {
    if (!context.authToken) {
      setSchedules([]);
      setPrescriptions([]);
      return;
    }
    setError(null);
    try {
      const rxRes = await mfeFetch<{ prescriptions: PrescriptionItem[] }>(
        context.apiBaseUrl,
        '/prescriptions',
        context.authToken
      );
      setPrescriptions(rxRes.prescriptions);
      if (context.user?.role === 'PATIENT') {
        const schedRes = await mfeFetch<{ schedules: MedicineScheduleItem[] }>(
          context.apiBaseUrl,
          `/medicine-schedules?date=${today}`,
          context.authToken
        );
        setSchedules(schedRes.schedules);
      } else {
        setSchedules([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load prescriptions.');
    }
  }, [context.apiBaseUrl, context.authToken, context.user?.role, today]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const logDose = async (medicineScheduleId: string, status: 'TAKEN' | 'MISSED' | 'SKIPPED') => {
    if (!context.authToken) return;
    setBusyId(medicineScheduleId);
    setError(null);
    try {
      await mfeFetch(context.apiBaseUrl, '/medicine-logs', context.authToken, {
        method: 'POST',
        body: JSON.stringify({ medicineScheduleId, scheduledForDate: today, status }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to log dose.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mfe-grid">
      <section className="mfe-card">
        <div className="mfe-card-kicker">Prescriptions &amp; Reminders MFE</div>
        <h2>Daily Pill Schedule &amp; Refills</h2>
        {error ? <div className="mfe-error">{error}</div> : null}
        {!context.authToken ? (
          <p className="mfe-muted">Sign in above as a Patient to view Morning / Afternoon / Night pill schedules.</p>
        ) : context.user?.role !== 'PATIENT' ? (
          <p className="mfe-muted">
            Signed in as {context.user?.role}. Daily adherence checklists are patient-scoped; issued prescriptions are
            listed on the right.
          </p>
        ) : schedules.length === 0 ? (
          <p className="mfe-muted">No active medicine reminders scheduled for today ({today}).</p>
        ) : (
          <div className="mfe-list-stack">
            {schedules.map((s) => {
              const stockDays = s.prescriptionItem?.remainingStockDays;
              const lowStock = typeof stockDays === 'number' && stockDays <= 3;
              return (
                <div key={s.id} className="mfe-row-card">
                  <div>
                    <div className="mfe-pill-row">
                      <span className="mfe-badge mfe-badge-info">
                        {dosePeriodLabel(s.scheduledTimeLocal)} · {s.scheduledTimeLocal}
                      </span>
                      {lowStock ? (
                        <span className="mfe-badge mfe-badge-warn">Refill Soon ({stockDays}d left)</span>
                      ) : null}
                      {s.todayLog ? (
                        <span className="mfe-badge mfe-badge-ok">{s.todayLog.status}</span>
                      ) : null}
                    </div>
                    <strong>
                      {s.medicineName} ({s.dosage})
                    </strong>
                    {s.instructions ? <div className="mfe-muted">{s.instructions}</div> : null}
                  </div>
                  <div className="mfe-action-group">
                    <button
                      type="button"
                      className="mfe-chip mfe-chip-active"
                      disabled={busyId === s.id}
                      onClick={() => void logDose(s.id, 'TAKEN')}
                    >
                      Taken
                    </button>
                    <button
                      type="button"
                      className="mfe-chip"
                      disabled={busyId === s.id}
                      onClick={() => void logDose(s.id, 'SKIPPED')}
                    >
                      Skip
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="mfe-card">
        <div className="mfe-card-kicker">PostgreSQL + MongoDB Adherence</div>
        <h2>Digital Prescriptions ({prescriptions.length})</h2>
        {!context.authToken ? (
          <p className="mfe-muted">Sign in above to inspect finalized digital prescriptions.</p>
        ) : prescriptions.length === 0 ? (
          <p className="mfe-muted">No digital prescriptions found.</p>
        ) : (
          <div className="mfe-list-stack">
            {prescriptions.slice(0, 6).map((rx) => (
              <div key={rx.id} className="mfe-row-card">
                <div>
                  <strong>{rx.code}</strong> · {rx.doctor.user.fullName}
                  <div className="mfe-muted">{rx.doctor.specialty}</div>
                  {rx.items.map((item) => (
                    <div key={item.id} className="mfe-item-line">
                      {item.medicineName} {item.dosage} — {item.frequencyPerDay}×/day for {item.durationDays}d
                      {typeof item.remainingStockDays === 'number' && item.remainingStockDays <= 3 ? (
                        <span className="mfe-inline-warn"> · Refill in {item.remainingStockDays}d</span>
                      ) : null}
                    </div>
                  ))}
                </div>
                <span className="mfe-badge mfe-badge-ok">Finalized</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
