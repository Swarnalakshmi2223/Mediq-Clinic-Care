import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { calculateEstimatedWaitMinutes } from '../modules/queue/queue.service';

const dispatchedNotifications: Array<{ userId: string; title: string; body: string }> = [];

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
  doctor: {
    id: 'doc_1',
    userId: 'u_doc_1',
    clinicId: 'clinic_1',
    specialty: 'Internal Medicine',
    roomNumber: 'Floor 2, Room 204',
    tokenPrefix: 'A',
    slotDurationMinutes: 20,
    avgConsultMinutes: 18,
    availabilityStatus: 'AVAILABLE' as 'AVAILABLE' | 'BUSY' | 'ON_BREAK' | 'UNAVAILABLE',
    availabilityUpdatedAt: new Date(),
    expectedReturnAt: null as Date | null,
    currentBreakNote: null as string | null,
    user: { fullName: 'Dr. Priya Nair, MD' },
    clinic: { id: 'clinic_1', name: 'MediQ Central', timezone: 'Asia/Kolkata' },
    availabilityEvents: [] as Array<Record<string, unknown>>,
  },
  appointments: [] as Array<{
    id: string;
    clinicId: string;
    doctorId: string;
    patientId: string;
    serviceDate: string;
    scheduledStart: Date;
    scheduledEnd: Date;
    estimatedStartAt: Date | null;
    delayMinutes: number;
    delayReasonLabel: string | null;
    visitReason: string;
    status: string;
    checkedInAt: Date | null;
    startedAt: Date | null;
    completedAt: Date | null;
    patientDelayChoice: string;
    patient: { id: string; userId: string; mrn: string; user: { id: string; fullName: string } };
    doctor: Record<string, unknown>;
    queueToken: { id: string; tokenCode: string; sequenceNumber: number; status: string };
  }>,
};

vi.mock('../services/notification.service', () => ({
  dispatchNotification: vi.fn(async (input: { userId: string; title: string; body: string }) => {
    dispatchedNotifications.push(input);
    return { persisted: true, socketEmitted: true };
  }),
}));

vi.mock('../config/prisma', () => {
  const prismaMock = {
    $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(prismaMock)),
    user: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        state.users.find((u) => u.id === where.id) ?? null
      ),
    },
    doctorProfile: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === state.doctor.id ? state.doctor : null
      ),
      findMany: vi.fn(async () => [state.doctor]),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(state.doctor, data);
        return state.doctor;
      }),
    },
    doctorAvailabilityEvent: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        state.doctor.availabilityEvents.push(data);
        return data;
      }),
    },
    breakInterval: {
      updateMany: vi.fn(async () => ({ count: 1 })),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => data),
    },
    patientProfile: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const u = state.users.find((x) => x.patientProfile?.id === where.id);
        return u ? { id: u.patientProfile!.id, userId: u.id } : null;
      }),
    },
    queueState: {
      findUnique: vi.fn(async () => ({
        doctorId: 'doc_1',
        queueDate: '2026-12-12',
        rollingAvgConsultMin: 18,
        currentTokenCode: null,
      })),
      upsert: vi.fn(async () => ({
        doctorId: 'doc_1',
        queueDate: '2026-12-12',
        rollingAvgConsultMin: 18,
      })),
    },
    consultation: {
      upsert: vi.fn(async () => ({ id: 'cons_1' })),
    },
    appointment: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        state.appointments.find((a) => a.id === where.id) ?? null
      ),
      findMany: vi.fn(async () => state.appointments),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const appt = state.appointments.find((a) => a.id === where.id);
        if (!appt) throw new Error('Not found');
        Object.assign(appt, {
          ...data,
          statusHistory: undefined,
          queueToken: data.queueToken
            ? { ...appt.queueToken, ...(data.queueToken as { update: Record<string, unknown> }).update }
            : appt.queueToken,
        });
        return appt;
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

describe('Workflows 2 & 3: Live Queue, Wait Estimates & Doctor Emergency Delays', () => {
  beforeEach(() => {
    dispatchedNotifications.length = 0;
    state.doctor.availabilityStatus = 'AVAILABLE';
    state.doctor.expectedReturnAt = null;
    state.doctor.currentBreakNote = null;

    const now = Date.now();
    const slot1 = new Date(now + 30 * 60 * 1000);
    const slot2 = new Date(now + 50 * 60 * 1000);

    state.appointments = [
      {
        id: 'appt_1',
        clinicId: 'clinic_1',
        doctorId: 'doc_1',
        patientId: 'pat_1',
        serviceDate: '2026-12-12',
        scheduledStart: slot1,
        scheduledEnd: new Date(slot1.getTime() + 20 * 60000),
        estimatedStartAt: slot1,
        delayMinutes: 0,
        delayReasonLabel: null,
        visitReason: 'BP Check',
        status: 'CONFIRMED',
        checkedInAt: null,
        startedAt: null,
        completedAt: null,
        patientDelayChoice: 'PENDING_CHOICE',
        patient: {
          id: 'pat_1',
          userId: 'u_pat_1',
          mrn: 'MQ-4821',
          user: { id: 'u_pat_1', fullName: 'Ananya Sharma' },
        },
        doctor: state.doctor,
        queueToken: { id: 'tok_1', tokenCode: 'A-001', sequenceNumber: 1, status: 'ISSUED' },
      },
      {
        id: 'appt_2',
        clinicId: 'clinic_1',
        doctorId: 'doc_1',
        patientId: 'pat_2',
        serviceDate: '2026-12-12',
        scheduledStart: slot2,
        scheduledEnd: new Date(slot2.getTime() + 20 * 60000),
        estimatedStartAt: slot2,
        delayMinutes: 0,
        delayReasonLabel: null,
        visitReason: 'Follow-up',
        status: 'CONFIRMED',
        checkedInAt: null,
        startedAt: null,
        completedAt: null,
        patientDelayChoice: 'PENDING_CHOICE',
        patient: {
          id: 'pat_2',
          userId: 'u_pat_2',
          mrn: 'MQ-5102',
          user: { id: 'u_pat_2', fullName: 'Sonia Kapoor' },
        },
        doctor: state.doctor,
        queueToken: { id: 'tok_2', tokenCode: 'A-002', sequenceNumber: 2, status: 'ISSUED' },
      },
    ];
  });

  it('calculates wait time accurately including active break remaining time', () => {
    const now = new Date('2026-12-12T09:00:00Z');
    const returnAt = new Date('2026-12-12T09:30:00Z');
    expect(
      calculateEstimatedWaitMinutes({
        patientsAhead: 2,
        avgConsultMinutes: 18,
        availabilityStatus: 'AVAILABLE',
        expectedReturnAt: null,
        now,
      })
    ).toBe(36);

    expect(
      calculateEstimatedWaitMinutes({
        patientsAhead: 2,
        avgConsultMinutes: 18,
        availabilityStatus: 'UNAVAILABLE',
        expectedReturnAt: returnAt,
        now,
      })
    ).toBe(66);
  });

  it('runs check-in -> call -> complete queue transitions and enforces patient privacy', async () => {
    const staffToken = tokenFor('u_staff_1', 'CLINIC_STAFF');
    const docToken = tokenFor('u_doc_1', 'DOCTOR');
    const pat1Token = tokenFor('u_pat_1', 'PATIENT');

    const checkIn = await request(app)
      .post('/api/v1/queue/appt_1/check-in')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(checkIn.status).toBe(200);
    expect(checkIn.body.appointment.status).toBe('WAITING');

    // Patient viewing queue sees own name but other patient's name is redacted
    const patQueue = await request(app)
      .get('/api/v1/queue/doctor/doc_1?date=2026-12-12')
      .set('Authorization', `Bearer ${pat1Token}`);
    expect(patQueue.status).toBe(200);
    const items = patQueue.body.queue.items as Array<{ patientId: string; patientName: string }>;
    expect(items.find((i) => i.patientId === 'pat_1')?.patientName).toBe('Ananya Sharma');
    expect(items.find((i) => i.patientId === 'pat_2')?.patientName).toBe('Other Patient');

    const callRes = await request(app)
      .post('/api/v1/queue/appt_1/call')
      .set('Authorization', `Bearer ${docToken}`);
    expect(callRes.status).toBe(200);
    expect(callRes.body.appointment.status).toBe('IN_CONSULTATION');

    const nextCheckIn = await request(app)
      .post('/api/v1/queue/appt_2/check-in')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(nextCheckIn.status).toBe(200);

    const completeRes = await request(app)
      .post('/api/v1/queue/appt_1/complete')
      .set('Authorization', `Bearer ${docToken}`)
      .send({ clinicalNotes: 'BP stable' });
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.appointment.status).toBe('COMPLETED');

    const nextItem = completeRes.body.snapshot.items.find(
      (item: { appointmentId: string }) => item.appointmentId === 'appt_2'
    );
    expect(nextItem.status).toBe('WAITING');
    expect(Date.parse(nextItem.estimatedStartAt)).toBeLessThan(
      state.appointments[1].scheduledStart.getTime()
    );
    expect(nextItem.estimatedWaitMinutes).toBe(0);
  });

  it('propagates emergency delay, preserves scheduledStart, notifies affected patients once, and updates on resume', async () => {
    const docToken = tokenFor('u_doc_1', 'DOCTOR');
    const pat1Token = tokenFor('u_pat_1', 'PATIENT');
    const originalSlot1 = state.appointments[0].scheduledStart.getTime();
    const expectedReturn = new Date(Date.now() + 90 * 60 * 1000).toISOString();

    const emergencyRes = await request(app)
      .post('/api/v1/doctor-availability/me')
      .set('Authorization', `Bearer ${docToken}`)
      .send({
        status: 'UNAVAILABLE',
        reasonCategory: 'EMERGENCY',
        expectedReturnAt: expectedReturn,
        operationalNote: 'Attending urgent ER consult',
      });

    expect(emergencyRes.status).toBe(200);
    expect(emergencyRes.body.availabilityStatus).toBe('UNAVAILABLE');
    expect(emergencyRes.body.affectedNotifiedCount).toBe(2);

    // Original confirmed time must NOT be overwritten
    expect(state.appointments[0].scheduledStart.getTime()).toBe(originalSlot1);
    expect(state.appointments[0].delayMinutes).toBeGreaterThanOrEqual(55);
    expect(dispatchedNotifications).toHaveLength(2);
    expect(dispatchedNotifications[0].body).toContain('temporarily unavailable due to an emergency');

    // Patient chooses to continue waiting
    const choiceRes = await request(app)
      .post('/api/v1/doctor-availability/appointments/appt_1/delay-choice')
      .set('Authorization', `Bearer ${pat1Token}`)
      .send({ choice: 'CONTINUE_WAITING' });
    expect(choiceRes.status).toBe(200);
    expect(choiceRes.body.appointment.patientDelayChoice).toBe('CONTINUE_WAITING');

    // Doctor resumes availability -> updates dashboards and affected appointments
    const resumeRes = await request(app)
      .post('/api/v1/doctor-availability/me/resume')
      .set('Authorization', `Bearer ${docToken}`);
    expect(resumeRes.status).toBe(200);
    expect(resumeRes.body.availabilityStatus).toBe('AVAILABLE');
  });
});
