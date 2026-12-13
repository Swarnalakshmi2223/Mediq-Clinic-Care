import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { inferMarkerFlag } from '../modules/labs/labs.service';
import { runRefillAlerts } from '../jobs/reminderWorker';

const state = {
  users: [
    {
      id: 'u_pat_1',
      email: 'ananya@mediq.demo',
      fullName: 'Ananya Sharma',
      role: 'PATIENT' as const,
      isActive: true,
      patientProfile: { id: 'pat_1', mrn: 'MQ-4821' },
      doctorProfile: null,
      staffProfile: null,
    },
    {
      id: 'u_pat_2',
      email: 'sonia@mediq.demo',
      fullName: 'Sonia Kapoor',
      role: 'PATIENT' as const,
      isActive: true,
      patientProfile: { id: 'pat_2', mrn: 'MQ-5102' },
      doctorProfile: null,
      staffProfile: null,
    },
    {
      id: 'u_doc_1',
      email: 'priya.nair@mediq.demo',
      fullName: 'Dr. Priya Nair, MD',
      role: 'DOCTOR' as const,
      isActive: true,
      patientProfile: null,
      doctorProfile: { id: 'doc_1', clinicId: 'clinic_1' },
      staffProfile: null,
    },
    {
      id: 'u_staff_1',
      email: 'staff@mediq.demo',
      fullName: 'Deepak Nair',
      role: 'CLINIC_STAFF' as const,
      isActive: true,
      patientProfile: null,
      doctorProfile: null,
      staffProfile: { id: 'stf_1', clinicId: 'clinic_1' },
    },
  ],
  consultations: [
    {
      id: 'cons_1',
      appointmentId: 'appt_1',
      doctorId: 'doc_1',
      patientId: 'pat_1',
      doctor: { user: { fullName: 'Dr. Priya Nair, MD' } },
      patient: { user: { id: 'u_pat_1', fullName: 'Ananya Sharma', timezone: 'Asia/Kolkata' } },
    },
  ],
  prescriptions: [] as Array<Record<string, unknown>>,
  medicineSchedules: [] as Array<Record<string, unknown>>,
  labRequests: [] as Array<Record<string, unknown>>,
  followUps: [] as Array<Record<string, unknown>>,
};

vi.mock('../services/notification.service', () => ({
  dispatchNotification: vi.fn(async () => ({ persisted: true, socketEmitted: false })),
}));

vi.mock('../config/prisma', () => {
  const prismaMock = {
    $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(prismaMock)),
    user: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        state.users.find((u) => u.id === where.id) ?? null
      ),
    },
    consultation: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        state.consultations.find((c) => c.id === where.id) ?? null
      ),
    },
    patientProfile: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const u = state.users.find((x) => x.patientProfile?.id === where.id);
        return u
          ? {
              id: u.patientProfile!.id,
              userId: u.id,
              mrn: u.patientProfile!.mrn,
              user: { id: u.id, fullName: u.fullName, isActive: u.isActive },
            }
          : null;
      }),
    },
    doctorProfile: {
      findUnique: vi.fn(async () => ({
        id: 'doc_1',
        userId: 'u_doc_1',
        clinicId: 'clinic_1',
        tokenPrefix: 'A',
        slotDurationMinutes: 20,
        avgConsultMinutes: 18,
        user: { fullName: 'Dr. Priya Nair, MD', isActive: true },
        clinic: { id: 'clinic_1', timezone: 'Asia/Kolkata' },
        departments: [{ departmentId: 'dept_1' }],
      })),
    },
    breakInterval: { findFirst: vi.fn(async () => null) },
    appointment: {
      findFirst: vi.fn(async () => null),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        id: 'appt_followup_1',
        ...data,
        queueToken: { tokenCode: 'A-010' },
      })),
    },
    queueState: {
      upsert: vi.fn(async () => ({ lastSequenceNumber: 10 })),
    },
    prescription: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const rec = { id: `rx_${state.prescriptions.length + 1}`, ...data, items: [] };
        state.prescriptions.push(rec);
        return rec;
      }),
      findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: string } }) =>
        state.prescriptions.find((p) => p.id === where.id)
      ),
      findMany: vi.fn(async () => state.prescriptions),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        state.prescriptions.find((p) => p.id === where.id) ?? null
      ),
    },
    prescriptionItem: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const item = { id: `rxi_${Math.random()}`, ...data };
        const rx = state.prescriptions.find((p) => p.id === data.prescriptionId);
        if (rx) (rx.items as Array<unknown>).push(item);
        return item;
      }),
      findMany: vi.fn(async () => [
        {
          id: 'rxi_low_1',
          medicineName: 'Metformin',
          dosage: '500 mg',
          remainingStockDays: 2,
          prescription: {
            code: 'RX-2026-1001',
            patient: {
              user: {
                id: 'u_pat_1',
                isActive: true,
                notifyMedReminders: true,
                timezone: 'Asia/Kolkata',
              },
            },
          },
        },
      ]),
    },
    medicineSchedule: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const sched = { id: `sched_${state.medicineSchedules.length + 1}`, ...data };
        state.medicineSchedules.push(sched);
        return sched;
      }),
      findMany: vi.fn(async ({ where }: { where: { patientId: string } }) =>
        state.medicineSchedules.filter((s) => s.patientId === where.patientId)
      ),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        state.medicineSchedules.find((s) => s.id === where.id) ?? null
      ),
    },
    labRequest: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const rec = {
          id: `lab_${state.labRequests.length + 1}`,
          ...data,
          doctor: { user: { fullName: 'Dr. Priya Nair, MD' } },
          patient: { id: data.patientId, mrn: 'MQ-4821', user: { id: 'u_pat_1', fullName: 'Ananya Sharma' } },
        };
        state.labRequests.push(rec);
        return rec;
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        state.labRequests.find((l) => l.id === where.id) ?? null
      ),
      findMany: vi.fn(async () => state.labRequests),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const rec = state.labRequests.find((l) => l.id === where.id);
        if (!rec) throw new Error('Not found');
        Object.assign(rec, data);
        return rec;
      }),
    },
    followUpRecommendation: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const rec = { id: `fu_${state.followUps.length + 1}`, ...data };
        state.followUps.push(rec);
        return rec;
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        state.followUps.find((f) => f.id === where.id) ?? null
      ),
      findMany: vi.fn(async () => state.followUps),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const rec = state.followUps.find((f) => f.id === where.id);
        if (rec) Object.assign(rec, data);
        return rec;
      }),
    },
    outboxEvent: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => data),
    },
  };

  return {
    prisma: prismaMock,
    checkPostgresHealth: vi.fn(async () => ({ status: 'up' })),
  };
});

vi.mock('../config/mongo', () => ({
  isMongoConnected: () => false,
  checkMongoHealth: vi.fn(async () => ({ status: 'up' })),
  connectMongo: vi.fn(async () => true),
  disconnectMongo: vi.fn(async () => undefined),
}));

import { createApp } from '../app';

const app = createApp();

function tokenFor(userId: string, role: 'PATIENT' | 'DOCTOR' | 'CLINIC_STAFF') {
  return jwt.sign({ sub: userId, role, type: 'access' }, env.JWT_ACCESS_SECRET, {
    expiresIn: '15m',
  });
}

describe('Workflows 4, 5, 6: Prescriptions, Lab Reports & AI, Follow-Ups', () => {
  beforeEach(() => {
    state.prescriptions.length = 0;
    state.medicineSchedules.length = 0;
    state.labRequests.length = 0;
    state.followUps.length = 0;
  });

  it('creates digital prescription, builds medicine schedule, and logs patient dose', async () => {
    const docToken = tokenFor('u_doc_1', 'DOCTOR');
    const pat1Token = tokenFor('u_pat_1', 'PATIENT');
    const staffToken = tokenFor('u_staff_1', 'CLINIC_STAFF');

    // Clinic Staff CANNOT create prescriptions
    const staffBlocked = await request(app)
      .post('/api/v1/prescriptions')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        consultationId: 'cons_1',
        items: [
          {
            medicineName: 'Metformin',
            dosage: '500 mg',
            frequencyPerDay: 1,
            timingLabels: ['09:00'],
            durationDays: 30,
          },
        ],
      });
    expect(staffBlocked.status).toBe(403);

    const rxRes = await request(app)
      .post('/api/v1/prescriptions')
      .set('Authorization', `Bearer ${docToken}`)
      .send({
        consultationId: 'cons_1',
        instructions: 'Take after breakfast',
        items: [
          {
            medicineName: 'Metformin',
            dosage: '500 mg',
            frequencyPerDay: 2,
            timingLabels: ['09:00', '21:00'],
            durationDays: 30,
          },
        ],
      });
    expect(rxRes.status).toBe(201);
    expect(rxRes.body.prescription.isFinalized).toBe(true);

    const schedRes = await request(app)
      .get('/api/v1/medicine-schedules')
      .set('Authorization', `Bearer ${pat1Token}`);
    expect(schedRes.status).toBe(200);
    expect(schedRes.body.schedules).toHaveLength(2);

    const doseRes = await request(app)
      .post('/api/v1/medicine-logs')
      .set('Authorization', `Bearer ${pat1Token}`)
      .send({
        medicineScheduleId: schedRes.body.schedules[0].id,
        scheduledForDate: '2026-12-12',
        status: 'TAKEN',
        note: 'Taken after breakfast',
      });
    expect(doseRes.status).toBe(201);
    expect(doseRes.body.log.status).toBe('TAKEN');
  });

  it('orders lab test, rejects invalid file upload, uploads report via Clinic Staff, isolates patient reports, and returns safe AI unavailable state', async () => {
    const docToken = tokenFor('u_doc_1', 'DOCTOR');
    const staffToken = tokenFor('u_staff_1', 'CLINIC_STAFF');
    const pat1Token = tokenFor('u_pat_1', 'PATIENT');
    const pat2Token = tokenFor('u_pat_2', 'PATIENT');

    const reqRes = await request(app)
      .post('/api/v1/lab-requests')
      .set('Authorization', `Bearer ${docToken}`)
      .send({
        patientId: 'pat_1',
        consultationId: 'cons_1',
        testName: 'Complete Blood & HbA1c Panel',
      });
    expect(reqRes.status).toBe(201);
    const labId = reqRes.body.labRequest.id as string;

    // Invalid file type rejected
    const badFile = await request(app)
      .post(`/api/v1/lab-reports/${labId}/upload`)
      .set('Authorization', `Bearer ${staffToken}`)
      .attach('file', Buffer.from('binary'), { filename: 'malware.exe', contentType: 'application/x-msdownload' });
    expect(badFile.status).toBe(400);
    expect(badFile.body.error.code).toBe('INVALID_FILE_TYPE');

    const malformedMarkers = await request(app)
      .post(`/api/v1/lab-reports/${labId}/upload`)
      .set('Authorization', `Bearer ${staffToken}`)
      .field('markersJson', '{not-valid-json}')
      .attach('file', Buffer.from('valid lab report text'), {
        filename: 'lab-report.txt',
        contentType: 'text/plain',
      });
    expect(malformedMarkers.status).toBe(400);
    expect(malformedMarkers.body.error.code).toBe('INVALID_MARKERS_JSON');

    // Valid report upload
    const uploadRes = await request(app)
      .post(`/api/v1/lab-reports/${labId}/upload`)
      .set('Authorization', `Bearer ${staffToken}`)
      .field(
        'markersJson',
        JSON.stringify([
          { name: 'HbA1c', value: '6.8', unit: '%', referenceRange: '< 5.7%', flag: 'HIGH' },
        ])
      )
      .attach('file', Buffer.from('HbA1c: 6.8 % (ref < 5.7%)'), {
        filename: 'hba1c-report.txt',
        contentType: 'text/plain',
      });
    expect(uploadRes.status).toBe(201);
    expect(uploadRes.body.labRequest.status).toBe('READY');

    // Other patient cannot view Patient 1's report
    const forbidden = await request(app)
      .get(`/api/v1/lab-reports/${labId}`)
      .set('Authorization', `Bearer ${pat2Token}`);
    expect(forbidden.status).toBe(403);

    // Patient 1 requests AI summary when no API key is configured -> safe UNAVAILABLE + mandatory disclaimer (never fabricated!)
    const prevProvider = env.AI_PROVIDER;
    const prevOpenAiKey = env.OPENAI_API_KEY;
    const prevGeminiKey = env.GEMINI_API_KEY;
    env.AI_PROVIDER = 'none';
    env.OPENAI_API_KEY = '';
    env.GEMINI_API_KEY = '';
    try {
      const aiRes = await request(app)
        .post(`/api/v1/lab-reports/${labId}/ai-summary`)
        .set('Authorization', `Bearer ${pat1Token}`);
      expect(aiRes.status).toBe(200);
      expect(aiRes.body.aiSummary.status).toBe('UNAVAILABLE');
      expect(aiRes.body.aiSummary.disclaimer).toContain('not a medical diagnosis');
    } finally {
      env.AI_PROVIDER = prevProvider;
      env.OPENAI_API_KEY = prevOpenAiKey;
      env.GEMINI_API_KEY = prevGeminiKey;
    }
  });

  it('recommends follow-up, allows booking once, and blocks duplicate follow-up booking', async () => {
    const docToken = tokenFor('u_doc_1', 'DOCTOR');
    const pat1Token = tokenFor('u_pat_1', 'PATIENT');

    const recRes = await request(app)
      .post('/api/v1/follow-ups')
      .set('Authorization', `Bearer ${docToken}`)
      .send({
        consultationId: 'cons_1',
        recommendedWindow: 'In 2 weeks',
        earliestDate: new Date(Date.now() + 10 * 86400000).toISOString(),
        latestDate: new Date(Date.now() + 20 * 86400000).toISOString(),
        reason: 'Review HbA1c and BP progress',
      });
    expect(recRes.status).toBe(201);
    const fuId = recRes.body.followUp.id as string;

    const futureSlot = new Date(Date.now() + 14 * 86400000).toISOString();
    const book1 = await request(app)
      .post(`/api/v1/follow-ups/${fuId}/book`)
      .set('Authorization', `Bearer ${pat1Token}`)
      .send({ departmentId: 'dept_1', scheduledStart: futureSlot });
    expect(book1.status).toBe(201);
    expect(book1.body.appointment.queueToken.tokenCode).toBe('A-010');

    const bookDup = await request(app)
      .post(`/api/v1/follow-ups/${fuId}/book`)
      .set('Authorization', `Bearer ${pat1Token}`)
      .send({ departmentId: 'dept_1', scheduledStart: futureSlot });
    expect(bookDup.status).toBe(409);
  });

  it('infers out-of-range lab marker flags and triggers low-stock refill alerts', async () => {
    expect(inferMarkerFlag('195', '70 - 99', 'UNKNOWN')).toBe('HIGH');
    expect(inferMarkerFlag('9.8', '12.0 - 15.5', 'UNKNOWN')).toBe('LOW');
    expect(inferMarkerFlag('88', '70 - 99', 'UNKNOWN')).toBe('NORMAL');
    expect(inferMarkerFlag('220', '< 200', 'UNKNOWN')).toBe('HIGH');
    expect(inferMarkerFlag('13.5', '12.0 - 15.5', 'HIGH')).toBe('HIGH');

    const sentRefills = await runRefillAlerts(new Date('2026-12-13T08:00:00Z'));
    expect(sentRefills).toBe(1);
  });
});
