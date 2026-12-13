import { useCallback, useEffect, useState } from 'react';
import { formatClinicTime, mfeFetch, todayClinicDate } from './api';
import type { MfeContext } from './contract';

interface DoctorItem {
  id: string;
  specialty: string;
  roomNumber: string;
  user: { fullName: string };
  departments: Array<{ department: { id: string; name: string } }>;
}

interface SlotItem {
  startTimeIso: string;
  label: string;
  available: boolean;
}

interface AppointmentItem {
  id: string;
  scheduledStart: string;
  status: string;
  visitReason: string;
  doctor: { id: string; specialty: string; roomNumber: string; user: { fullName: string } };
  queueToken?: { tokenCode: string } | null;
}

interface QueueSnapshot {
  doctorId: string;
  doctorName: string;
  availabilityStatus: string;
  currentServingToken: string | null;
  waitingCount: number;
  items: Array<{
    appointmentId: string;
    tokenCode: string;
    status: string;
    patientsAhead: number;
    estimatedWaitMinutes: number;
    patientName: string;
  }>;
}

export function QueueBookingMfe({ context }: { context: MfeContext }) {
  const [doctors, setDoctors] = useState<DoctorItem[]>([]);
  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [date, setDate] = useState(todayClinicDate());
  const [slots, setSlots] = useState<SlotItem[]>([]);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [visitReason, setVisitReason] = useState('Follow-up consultation');
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [queue, setQueue] = useState<QueueSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadDoctors = useCallback(async () => {
    try {
      const res = await mfeFetch<{ doctors: DoctorItem[] }>(context.apiBaseUrl, '/doctors', null);
      setDoctors(res.doctors);
      if (res.doctors.length > 0 && !selectedDoctorId) {
        setSelectedDoctorId(res.doctors[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load doctors.');
    }
  }, [context.apiBaseUrl, selectedDoctorId]);

  const loadSlots = useCallback(async () => {
    if (!selectedDoctorId || !date) return;
    try {
      const res = await mfeFetch<{ slots: SlotItem[] }>(
        context.apiBaseUrl,
        `/appointment-slots?doctorId=${encodeURIComponent(selectedDoctorId)}&date=${encodeURIComponent(date)}`,
        null
      );
      const openSlots = res.slots.filter((s) => s.available);
      setSlots(openSlots);
      setSelectedSlot((prev) =>
        openSlots.some((s) => s.startTimeIso === prev) ? prev : openSlots[0]?.startTimeIso ?? ''
      );
    } catch {
      setSlots([]);
    }
  }, [context.apiBaseUrl, date, selectedDoctorId]);

  const loadAuthedQueue = useCallback(async () => {
    if (!context.authToken) {
      setAppointments([]);
      setQueue(null);
      return;
    }
    try {
      const res = await mfeFetch<{ appointments: AppointmentItem[] }>(
        context.apiBaseUrl,
        '/appointments',
        context.authToken
      );
      setAppointments(res.appointments);
      const docId = res.appointments[0]?.doctor.id || selectedDoctorId;
      if (docId) {
        const q = await mfeFetch<QueueSnapshot>(
          context.apiBaseUrl,
          `/queue/doctor/${encodeURIComponent(docId)}?date=${encodeURIComponent(date)}`,
          context.authToken
        );
        setQueue(q);
      }
    } catch {
      // keep public doctor/slot view usable
    }
  }, [context.apiBaseUrl, context.authToken, date, selectedDoctorId]);

  useEffect(() => {
    void loadDoctors();
  }, [loadDoctors]);

  useEffect(() => {
    void loadSlots();
  }, [loadSlots]);

  useEffect(() => {
    void loadAuthedQueue();
  }, [loadAuthedQueue]);

  const handleBook = async () => {
    if (!context.authToken) {
      setError('Sign in above as a Patient (or Clinic Staff) to book and receive an atomic token.');
      return;
    }
    const doctor = doctors.find((d) => d.id === selectedDoctorId);
    const departmentId = doctor?.departments[0]?.department.id;
    if (!doctor || !departmentId || !selectedSlot) {
      setError('Choose a doctor and an available slot first.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await mfeFetch<{ appointment: AppointmentItem }>(
        context.apiBaseUrl,
        '/appointments',
        context.authToken,
        {
          method: 'POST',
          body: JSON.stringify({
            doctorId: doctor.id,
            departmentId,
            scheduledStart: selectedSlot,
            visitReason: visitReason.trim() || 'Clinic visit',
          }),
        }
      );
      setNotice(`Booked successfully — Token ${res.appointment.queueToken?.tokenCode ?? 'assigned'}`);
      await Promise.all([loadSlots(), loadAuthedQueue()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Booking failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mfe-grid">
      <section className="mfe-card">
        <div className="mfe-card-kicker">Queue &amp; Booking MFE</div>
        <h2>Book Appointment &amp; Token</h2>
        <div className="mfe-form-stack">
          <label className="mfe-field">
            <span>Doctor</span>
            <select value={selectedDoctorId} onChange={(e) => setSelectedDoctorId(e.target.value)}>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.user.fullName} — {d.specialty} ({d.roomNumber})
                </option>
              ))}
            </select>
          </label>
          <label className="mfe-field">
            <span>Date</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="mfe-field">
            <span>Visit Reason</span>
            <input value={visitReason} onChange={(e) => setVisitReason(e.target.value)} />
          </label>
          <div>
            <div className="mfe-field-label">Available Slots ({slots.length})</div>
            <div className="mfe-chip-wrap">
              {slots.slice(0, 12).map((s) => (
                <button
                  key={s.startTimeIso}
                  type="button"
                  className={selectedSlot === s.startTimeIso ? 'mfe-chip mfe-chip-active' : 'mfe-chip'}
                  onClick={() => setSelectedSlot(s.startTimeIso)}
                >
                  {s.label}
                </button>
              ))}
              {slots.length === 0 ? <span className="mfe-muted">No open slots on {date}</span> : null}
            </div>
          </div>
          {notice ? <div className="mfe-banner-ok">{notice}</div> : null}
          {error ? <div className="mfe-error">{error}</div> : null}
          <button type="button" className="mfe-primary" disabled={busy || !selectedSlot} onClick={handleBook}>
            {busy ? 'Generating Token…' : 'Confirm Booking & Get Token'}
          </button>
        </div>
      </section>

      <section className="mfe-card">
        <div className="mfe-card-kicker">Live Redis + PostgreSQL Queue</div>
        <h2>Live Queue &amp; Wait Estimator</h2>
        {!context.authToken ? (
          <p className="mfe-muted">
            Sign in from the Federated Shell header above to view your live queue token, patients ahead, and estimated
            wait time.
          </p>
        ) : (
          <div className="mfe-list-stack">
            {queue ? (
              <div className="mfe-stat-strip">
                <div>
                  <span className="mfe-muted">Doctor Status</span>
                  <strong>{queue.availabilityStatus.replace('_', ' ')}</strong>
                </div>
                <div>
                  <span className="mfe-muted">Now Serving</span>
                  <strong>{queue.currentServingToken ?? 'Standby'}</strong>
                </div>
                <div>
                  <span className="mfe-muted">Waiting</span>
                  <strong>{queue.waitingCount}</strong>
                </div>
              </div>
            ) : null}
            {appointments.slice(0, 5).map((a) => {
              const live = queue?.items.find((q) => q.appointmentId === a.id);
              return (
                <div key={a.id} className="mfe-row-card">
                  <div>
                    <strong>{a.queueToken?.tokenCode ?? '—'}</strong> · {a.doctor.user.fullName}
                    <div className="mfe-muted">
                      {formatClinicTime(a.scheduledStart)} · {a.visitReason}
                    </div>
                    {live ? (
                      <div className="mfe-pill-row">
                        <span className="mfe-badge mfe-badge-info">
                          {live.patientsAhead} patient{live.patientsAhead === 1 ? '' : 's'} ahead
                        </span>
                        <span className="mfe-badge mfe-badge-warn">Est. wait ~{live.estimatedWaitMinutes} min</span>
                      </div>
                    ) : null}
                  </div>
                  <span className="mfe-badge">{a.status}</span>
                </div>
              );
            })}
            {appointments.length === 0 ? <p className="mfe-muted">No appointments recorded yet.</p> : null}
          </div>
        )}
      </section>
    </div>
  );
}
