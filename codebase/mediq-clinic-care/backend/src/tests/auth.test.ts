import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';

const mockUsers: Array<{
  id: string;
  email: string;
  phone: string | null;
  passwordHash: string;
  fullName: string;
  role: 'PATIENT' | 'DOCTOR' | 'CLINIC_STAFF' | 'ADMIN';
  isActive: boolean;
  preferredLanguage: string;
  textSizePreference: string;
  timezone: string;
  notifyQueueUpdates: boolean;
  notifyMedReminders: boolean;
  notifyLabReports: boolean;
  aiExplanationConsent: boolean;
  patientProfile?: { id: string; mrn: string } | null;
  doctorProfile?: { id: string; clinicId: string } | null;
  staffProfile?: { id: string; clinicId: string } | null;
}> = [];

const mockChallenges: Array<{
  id: string;
  userId: string;
  purpose: string;
  codeHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}> = [];

vi.mock('../config/prisma', () => {
  const prismaMock = {
    $queryRaw: vi.fn(async () => [{ '?column?': 1 }]),
    $transaction: vi.fn(async (arg: unknown) => {
      if (typeof arg === 'function') {
        return (arg as (tx: unknown) => Promise<unknown>)(prismaMock);
      }
      if (Array.isArray(arg)) {
        return Promise.all(arg);
      }
      return arg;
    }),
    user: {
      findFirst: vi.fn(async ({ where }: { where: { OR?: Array<{ email?: string; phone?: string }> } }) => {
        const ors = where?.OR ?? [];
        return (
          mockUsers.find((u) =>
            ors.some(
              (cond) =>
                (cond.email && u.email === cond.email) || (cond.phone && u.phone === cond.phone)
            )
          ) ?? null
        );
      }),
      findUnique: vi.fn(async ({ where }: { where: { id?: string; email?: string } }) => {
        return (
          mockUsers.find((u) => (where.id && u.id === where.id) || (where.email && u.email === where.email)) ??
          null
        );
      }),
      findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: string } }) => {
        const found = mockUsers.find((u) => u.id === where.id);
        if (!found) throw new Error('Not found');
        return found;
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = `user_${mockUsers.length + 1}`;
        const patCreate = (data.patientProfile as { create?: { mrn: string } } | undefined)?.create;
        const created = {
          id,
          email: data.email as string,
          phone: (data.phone as string | undefined) ?? null,
          passwordHash: data.passwordHash as string,
          fullName: data.fullName as string,
          role: data.role as 'PATIENT' | 'DOCTOR' | 'CLINIC_STAFF' | 'ADMIN',
          isActive: true,
          preferredLanguage: 'en',
          textSizePreference: 'standard',
          timezone: 'Asia/Kolkata',
          notifyQueueUpdates: true,
          notifyMedReminders: true,
          notifyLabReports: true,
          aiExplanationConsent: false,
          patientProfile: patCreate ? { id: `pat_${mockUsers.length + 1}`, mrn: patCreate.mrn } : null,
          doctorProfile: null,
          staffProfile: null,
        };
        mockUsers.push(created);
        return created;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const u = mockUsers.find((item) => item.id === where.id);
        if (!u) throw new Error('User not found');
        Object.assign(u, data);
        return u;
      }),
    },
    patientProfile: {
      findUnique: vi.fn(async ({ where }: { where: { mrn: string } }) => {
        const found = mockUsers.find((u) => u.patientProfile?.mrn === where.mrn);
        return found?.patientProfile ?? null;
      }),
    },
    authChallenge: {
      create: vi.fn(async ({ data }: { data: { userId: string; purpose: string; codeHash: string; expiresAt: Date } }) => {
        const rec = {
          id: `chg_${mockChallenges.length + 1}`,
          userId: data.userId,
          purpose: data.purpose,
          codeHash: data.codeHash,
          expiresAt: data.expiresAt,
          usedAt: null,
          createdAt: new Date(),
        };
        mockChallenges.push(rec);
        return rec;
      }),
      findFirst: vi.fn(async ({ where }: { where: { userId: string; purpose: string } }) => {
        return (
          [...mockChallenges]
            .reverse()
            .find((c) => c.userId === where.userId && c.purpose === where.purpose && !c.usedAt) ??
          null
        );
      }),
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: { usedAt: Date } }) => {
        const chg = mockChallenges.find((c) => c.id === where.id);
        if (chg) chg.usedAt = data.usedAt;
        return chg;
      }),
    },
  };
  return {
    prisma: prismaMock,
    checkPostgresHealth: vi.fn(async () => ({ status: 'up', latencyMs: 1 })),
  };
});

vi.mock('../config/mongo', () => ({
  isMongoConnected: () => false,
  checkMongoHealth: vi.fn(async () => ({ status: 'up', latencyMs: 1 })),
  connectMongo: vi.fn(async () => true),
  disconnectMongo: vi.fn(async () => undefined),
}));

import { createApp } from '../app';

const app = createApp();

describe('MediQ Auth & RBAC API (Phase 1)', () => {
  beforeEach(async () => {
    mockUsers.length = 0;
    mockChallenges.length = 0;
    const hash = await bcrypt.hash('MediQDemo!2026', 6);
    mockUsers.push(
      {
        id: 'user_doc_1',
        email: 'priya.nair@mediq.demo',
        phone: '+919000000011',
        passwordHash: hash,
        fullName: 'Dr. Priya Nair, MD',
        role: 'DOCTOR',
        isActive: true,
        preferredLanguage: 'en',
        textSizePreference: 'standard',
        timezone: 'Asia/Kolkata',
        notifyQueueUpdates: true,
        notifyMedReminders: true,
        notifyLabReports: true,
        aiExplanationConsent: false,
        doctorProfile: { id: 'doc_1', clinicId: 'clinic_1' },
      },
      {
        id: 'user_staff_1',
        email: 'staff@mediq.demo',
        phone: '+919000000002',
        passwordHash: hash,
        fullName: 'Deepak Nair',
        role: 'CLINIC_STAFF',
        isActive: true,
        preferredLanguage: 'en',
        textSizePreference: 'standard',
        timezone: 'Asia/Kolkata',
        notifyQueueUpdates: true,
        notifyMedReminders: true,
        notifyLabReports: true,
        aiExplanationConsent: false,
        staffProfile: { id: 'stf_1', clinicId: 'clinic_1' },
      }
    );
  });

  it('returns healthy status from /api/v1/health', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(['UP', 'DEGRADED']).toContain(res.body.status);
    expect(res.body.dependencies.postgresql.status).toBe('UP');
    expect(res.body.dependencies.postgres.status).toBe('UP');
    expect(res.body.dependencies.mongodb.status).toBe('UP');
    expect(['UP', 'DOWN', 'NOT_CONFIGURED', 'DEGRADED']).toContain(
      res.body.dependencies.redis.status
    );
    expect(['UP', 'DOWN', 'NOT_CONFIGURED', 'DEGRADED']).toContain(
      res.body.dependencies.kafka.status
    );
    expect(['UP', 'NOT_CONFIGURED']).toContain(res.body.dependencies.ai.status);
  });

  it('registers a patient, generates an MRN, and prevents duplicate emails', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Ananya Sharma',
      email: 'ananya@example.com',
      phone: '+919876543210',
      password: 'Password123!',
    });

    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('PATIENT');
    expect(res.body.user.patientProfile.mrn).toMatch(/^MQ-\d{4}$/);
    expect(res.body.accessToken).toBeTruthy();

    const dup = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Ananya Sharma',
      email: 'ananya@example.com',
      password: 'Password123!',
    });
    expect(dup.status).toBe(409);
  });

  it('enforces role matching on login and rejects invalid passwords', async () => {
    const wrongRole = await request(app).post('/api/v1/auth/login').send({
      identifier: 'priya.nair@mediq.demo',
      password: 'MediQDemo!2026',
      expectedRole: 'PATIENT',
    });
    expect(wrongRole.status).toBe(403);
    expect(wrongRole.body.error.code).toBe('ROLE_MISMATCH');

    const badPassword = await request(app).post('/api/v1/auth/login').send({
      identifier: 'priya.nair@mediq.demo',
      password: 'wrong-password',
      expectedRole: 'DOCTOR',
    });
    expect(badPassword.status).toBe(401);

    const ok = await request(app).post('/api/v1/auth/login').send({
      identifier: 'priya.nair@mediq.demo',
      password: 'MediQDemo!2026',
      expectedRole: 'DOCTOR',
    });
    expect(ok.status).toBe(200);
    expect(ok.body.accessToken).toBeTruthy();
  });

  it('supports OTP login and password reset flows', async () => {
    const otpReq = await request(app)
      .post('/api/v1/auth/otp/request')
      .send({ identifier: 'staff@mediq.demo' });
    expect(otpReq.status).toBe(200);
    expect(otpReq.body.devVerificationCode).toMatch(/^\d{6}$/);

    const otpVerify = await request(app).post('/api/v1/auth/otp/verify').send({
      identifier: 'staff@mediq.demo',
      code: otpReq.body.devVerificationCode,
      expectedRole: 'CLINIC_STAFF',
    });
    expect(otpVerify.status).toBe(200);
    expect(otpVerify.body.user.role).toBe('CLINIC_STAFF');

    const forgot = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ identifier: 'staff@mediq.demo' });
    expect(forgot.status).toBe(200);

    const reset = await request(app).post('/api/v1/auth/reset-password').send({
      identifier: 'staff@mediq.demo',
      code: forgot.body.devVerificationCode,
      newPassword: 'NewStrongPassword!1',
    });
    expect(reset.status).toBe(200);

    const loginNew = await request(app).post('/api/v1/auth/login').send({
      identifier: 'staff@mediq.demo',
      password: 'NewStrongPassword!1',
    });
    expect(loginNew.status).toBe(200);
  });

  it('enforces server-side RBAC on protected endpoints', async () => {
    const unauth = await request(app).get('/api/v1/users/staff-or-admin-ping');
    expect(unauth.status).toBe(401);

    const docLogin = await request(app).post('/api/v1/auth/login').send({
      identifier: 'priya.nair@mediq.demo',
      password: 'MediQDemo!2026',
    });
    const docToken = docLogin.body.accessToken as string;

    const forbidden = await request(app)
      .get('/api/v1/users/staff-or-admin-ping')
      .set('Authorization', `Bearer ${docToken}`);
    expect(forbidden.status).toBe(403);

    const staffLogin = await request(app).post('/api/v1/auth/login').send({
      identifier: 'staff@mediq.demo',
      password: 'MediQDemo!2026',
    });
    const staffToken = staffLogin.body.accessToken as string;

    const allowed = await request(app)
      .get('/api/v1/users/staff-or-admin-ping')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(allowed.status).toBe(200);
    expect(allowed.body.role).toBe('CLINIC_STAFF');
  });

  it('updates authenticated user profile and accessibility preferences', async () => {
    const login = await request(app).post('/api/v1/auth/login').send({
      identifier: 'priya.nair@mediq.demo',
      password: 'MediQDemo!2026',
    });
    const token = login.body.accessToken as string;

    const patchRes = await request(app)
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({
        textSizePreference: 'large',
        preferredLanguage: 'hi',
        notifyQueueUpdates: false,
      });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.user.textSizePreference).toBe('large');
    expect(patchRes.body.user.preferredLanguage).toBe('hi');
    expect(patchRes.body.user.notifyQueueUpdates).toBe(false);
  });

  it('allows an authenticated user to change their password securely', async () => {
    const login = await request(app).post('/api/v1/auth/login').send({
      identifier: 'priya.nair@mediq.demo',
      password: 'MediQDemo!2026',
    });
    const token = login.body.accessToken as string;

    const changed = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({
        currentPassword: 'MediQDemo!2026',
        newPassword: 'NewSecurePassword!2',
      });

    expect(changed.status).toBe(200);
    expect(changed.body.message).toBe('Password changed successfully.');

    const newLogin = await request(app).post('/api/v1/auth/login').send({
      identifier: 'priya.nair@mediq.demo',
      password: 'NewSecurePassword!2',
    });
    expect(newLogin.status).toBe(200);

    const invalidCurrent = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${newLogin.body.accessToken}`)
      .send({
        currentPassword: 'wrong-password',
        newPassword: 'AnotherSecurePassword!3',
      });
    expect(invalidCurrent.status).toBe(400);
    expect(invalidCurrent.body.error.code).toBe('INVALID_CURRENT_PASSWORD');
  });
});
