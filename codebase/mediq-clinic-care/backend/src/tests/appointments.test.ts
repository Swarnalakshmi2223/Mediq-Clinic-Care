import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';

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
  doctors: [
    {
      id: 'doc_1',
      userId: 'u_doc_1',
      clinicId: 'clinic_1',
      specialty: 'Internal Medicine',
      roomNumber: 'Floor 2, Room 204',
      tokenPrefix: 'A',
      slotDurationMinutes: 20,
      avgConsultMinutes: 18,
      availabilityStatus: 'AVAILABLE',
      expectedReturnAt: null,
      user: { fullName: 'Dr. Priya Nair, MD', isActive: true },
      clinic: { id: 'clinic_1', timezone: 'Asia/Kolkata' },
      departments: [{ departmentId: 'dept_1' }],
      schedules: [{ dayOfWeek: 1, startTime: '09:00', endTime: '12:00', slotDuration: 20, isActive: true }],
    },
  ],
  appointments: [] as Array<Record<string, unknown>>,
  queueStates: [] as Array<{
    doctorId: string;
    queueDate: string;
    lastSequenceNumber: number;
  }>,
  outbox: [] as Array<Record<string, unknown>>,
};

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
        state.doctors.find((d) => d.id === where.id) ?? null
      ),
    },
    patientProfile: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const u = state.users.find((x) => x.patientProfile?.id === where.id);
        return u ? { ...u.patientProfile, user: { id: u.id, fullName: u.fullName, isActive: u.isActive } } : null;
      }),
    },
    breakInterval: {
      findFirst: vi.fn(async () => null),
      findMany: vi.fn(async () => []),
    },
    queueState: {
      upsert: vi.fn(async ({ where }: { where: { doctorId_queueDate: { doctorId: string; queueDate: string } } }) => {
        const existing = state.queueStates.find(
          (q) =>
            q.doctorId === where.doctorId_queueDate.doctorId &&
            q.queueDate === where.doctorId_queueDate.queueDate
        );
        if (existing) {
          existing.lastSequenceNumber += 1;
          return existing;
        }
        const created = {
          doctorId: where.doctorId_queueDate.doctorId,
          queueDate: where.doctorId_queueDate.queueDate,
          lastSequenceNumber: 1,
        };
        state.queueStates.push(created);
        return created;
      }),
    },
    appointment: {
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        return (
          state.appointments.find((a) => {
            if (where.id && typeof where.id === 'object' && 'not' in where.id && a.id === where.id.not) {
              return false;
            }
            if (a.doctorId !== where.doctorId) return false;
            const statuses = (where.status as { in?: string[] })?.in ?? [];
            if (statuses.length && !statuses.includes(a.status as string)) return false;
            const lt = (where.scheduledStart as { lt: Date }).lt;
            const gt = (where.scheduledEnd as { gt: Date }).gt;
            return (a.scheduledStart as Date) < lt && (a.scheduledEnd as Date) > gt;
          }) ?? null
        );
      }),
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        return state.appointments.filter((a) => {
          if (where.patientId && a.patientId !== where.patientId) return false;
          if (where.doctorId && a.doctorId !== where.doctorId) return false;
          return true;
        });
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        state.appointments.find((a) => a.id === where.id) ?? null
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        // Enforce activeSlotKey uniqueness like PostgreSQL
        if (
          data.activeSlotKey &&
          state.appointments.some((a) => a.activeSlotKey === data.activeSlotKey)
        ) {
          throw new Error('Unique constraint failed on activeSlotKey');
        }
        const qt = (data.queueToken as { create: Record<string, unknown> }).create;
        const created = {
          id: `appt_${state.appointments.length + 1}`,
          ...data,
          doctor: state.doctors[0],
          department: { id: 'dept_1', name: 'Internal Medicine' },
          patient: { id: data.patientId, mrn: 'MQ-4821', user: { fullName: 'Patient' } },
          queueToken: {
            id: `tok_${state.appointments.length + 1}`,
            ...qt,
          },
        };
        state.appointments.push(created);
        return created;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const appt = state.appointments.find((a) => a.id === where.id);
        if (!appt) throw new Error('Not found');
        Object.assign(appt, {
          ...data,
          statusHistory: undefined,
          queueToken: data.queueToken
            ? { ...(appt.queueToken as Record<string, unknown>), ...(data.queueToken as { update: Record<string, unknown> }).update }
            : appt.queueToken,
        });
        return appt;
      }),
    },
    outboxEvent: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        state.outbox.push(data);
        return data;
      }),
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

function tokenFor(userId: string, role: 'PATIENT' | 'CLINIC_STAFF') {
  return jwt.sign({ sub: userId, role, type: 'access' }, env.JWT_ACCESS_SECRET, {
    expiresIn: '15m',
  });
}

describe('Workflow 1: Appointment Booking & Atomic Queue Token Generation', () => {
  beforeEach(() => {
    state.appointments.length = 0;
    state.queueStates.length = 0;
    state.outbox.length = 0;
  });

  it('books an appointment, generates unique sequential tokens, and blocks double booking', async () => {
    const p1Token = tokenFor('u_pat_1', 'PATIENT');
    const p2Token = tokenFor('u_pat_2', 'PATIENT');
    // Pick two consecutive slots on the same future clinic date in Asia/Kolkata
    const tomorrowClinicDate = new Date(Date.now() + 48 * 60 * 60 * 1000)
      .toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const futureSlot = new Date(`${tomorrowClinicDate}T09:00:00+05:30`).toISOString();
    const secondSlot = new Date(`${tomorrowClinicDate}T09:20:00+05:30`).toISOString();

    const first = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${p1Token}`)
      .send({
        doctorId: 'doc_1',
        departmentId: 'dept_1',
        scheduledStart: futureSlot,
        visitReason: 'Quarterly diabetes follow-up',
      });

    expect(first.status).toBe(201);
    expect(first.body.appointment.queueToken.tokenCode).toBe('A-001');
    expect(first.body.appointment.status).toBe('CONFIRMED');

    // Second patient attempts to book the exact same slot -> 409 SLOT_ALREADY_BOOKED
    const doubleBook = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${p2Token}`)
      .send({
        doctorId: 'doc_1',
        departmentId: 'dept_1',
        scheduledStart: futureSlot,
        visitReason: 'Routine checkup',
      });

    expect(doubleBook.status).toBe(409);
    expect(doubleBook.body.error.code).toBe('SLOT_ALREADY_BOOKED');

    // Second patient books next slot -> gets token A-002
    const second = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${p2Token}`)
      .send({
        doctorId: 'doc_1',
        departmentId: 'dept_1',
        scheduledStart: secondSlot,
        visitReason: 'Routine checkup',
      });
    expect(second.status).toBe(201);
    expect(second.body.appointment.queueToken.tokenCode).toBe('A-002');
  });

  it('enforces patient data isolation and supports staff-assisted booking + cancel', async () => {
    const p1Token = tokenFor('u_pat_1', 'PATIENT');
    const p2Token = tokenFor('u_pat_2', 'PATIENT');
    const staffToken = tokenFor('u_staff_1', 'CLINIC_STAFF');
    const futureSlot = new Date(Date.now() + 30 * 60 * 60 * 1000).toISOString();

    const staffBook = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        doctorId: 'doc_1',
        departmentId: 'dept_1',
        patientId: 'pat_1',
        scheduledStart: futureSlot,
        visitReason: 'Walk-in assistance',
        isWalkIn: true,
      });

    expect(staffBook.status).toBe(201);
    expect(staffBook.body.appointment.status).toBe('CHECKED_IN');
    const apptId = staffBook.body.appointment.id as string;

    // Patient 2 cannot read Patient 1's appointment
    const forbiddenRead = await request(app)
      .get(`/api/v1/appointments/${apptId}`)
      .set('Authorization', `Bearer ${p2Token}`);
    expect(forbiddenRead.status).toBe(403);

    // Patient 1 can cancel their own appointment
    const cancelRes = await request(app)
      .post(`/api/v1/appointments/${apptId}/cancel`)
      .set('Authorization', `Bearer ${p1Token}`)
      .send({ reason: 'Schedule conflict' });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.appointment.status).toBe('CANCELLED');
    expect(cancelRes.body.appointment.activeSlotKey).toBeNull();
  });
});
