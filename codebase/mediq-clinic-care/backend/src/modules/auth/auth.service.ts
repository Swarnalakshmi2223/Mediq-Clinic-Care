import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import jwt, { SignOptions } from 'jsonwebtoken';
import { UserRole } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { AppError } from '../../utils/errors';
import { recordAuditEvent } from '../../services/audit.service';

export interface RegisterPatientInput {
  fullName: string;
  email: string;
  phone?: string;
  password: string;
  dateOfBirth?: string;
  gender?: string;
  bloodGroup?: string;
  allergies?: string;
  emergencyContact?: string;
}

export interface LoginInput {
  identifier: string; // email or phone
  password: string;
  expectedRole?: UserRole;
}

function generateTokens(userId: string, role: UserRole) {
  const accessToken = jwt.sign(
    { sub: userId, role, type: 'access' },
    env.JWT_ACCESS_SECRET,
    { expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions['expiresIn'] }
  );
  const refreshToken = jwt.sign(
    { sub: userId, role, type: 'refresh' },
    env.JWT_REFRESH_SECRET,
    { expiresIn: env.JWT_REFRESH_EXPIRES_IN as SignOptions['expiresIn'] }
  );
  return { accessToken, refreshToken };
}

function generateMrn(): string {
  const randomDigits = crypto.randomInt(1000, 9999);
  return `MQ-${randomDigits}`;
}

export async function registerPatient(input: RegisterPatientInput, ipAddress?: string) {
  const normalizedEmail = input.email.trim().toLowerCase();
  const normalizedPhone = input.phone?.trim() || undefined;

  const existing = await prisma.user.findFirst({
    where: {
      OR: [
        { email: normalizedEmail },
        ...(normalizedPhone ? [{ phone: normalizedPhone }] : []),
      ],
    },
  });

  if (existing) {
    throw new AppError(
      409,
      'ACCOUNT_EXISTS',
      'An account with this email or phone number already exists.'
    );
  }

  const passwordHash = await bcrypt.hash(input.password, 12);

  const user = await prisma.$transaction(async (tx) => {
    let mrn = generateMrn();
    for (let i = 0; i < 5; i++) {
      const taken = await tx.patientProfile.findUnique({ where: { mrn } });
      if (!taken) break;
      mrn = generateMrn();
    }

    return tx.user.create({
      data: {
        email: normalizedEmail,
        phone: normalizedPhone,
        passwordHash,
        fullName: input.fullName.trim(),
        role: 'PATIENT',
        patientProfile: {
          create: {
            mrn,
            dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : undefined,
            gender: input.gender,
            bloodGroup: input.bloodGroup,
            allergies: input.allergies,
            emergencyContact: input.emergencyContact,
          },
        },
      },
      include: {
        patientProfile: true,
      },
    });
  });

  await recordAuditEvent({
    actorUserId: user.id,
    actorRole: user.role,
    action: 'USER_REGISTERED',
    entityType: 'User',
    entityId: user.id,
    summary: `Patient account registered (${user.patientProfile?.mrn})`,
    ipAddress,
  });

  const tokens = generateTokens(user.id, user.role);
  return {
    user: {
      id: user.id,
      email: user.email,
      phone: user.phone,
      fullName: user.fullName,
      role: user.role,
      patientProfile: user.patientProfile,
    },
    ...tokens,
  };
}

export async function loginWithPassword(input: LoginInput, ipAddress?: string) {
  const identifier = input.identifier.trim();
  const user = await prisma.user.findFirst({
    where: {
      OR: [{ email: identifier.toLowerCase() }, { phone: identifier }],
    },
    include: {
      patientProfile: true,
      doctorProfile: true,
      staffProfile: true,
    },
  });

  if (!user) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email/phone or password.');
  }

  if (!user.isActive) {
    throw new AppError(
      403,
      'ACCOUNT_INACTIVE',
      'This account has been deactivated. Contact Clinic Admin.'
    );
  }

  if (input.expectedRole && user.role !== input.expectedRole) {
    throw new AppError(
      403,
      'ROLE_MISMATCH',
      `This account is registered under a different role (${user.role}). Please select the matching role tab.`
    );
  }

  const valid = await bcrypt.compare(input.password, user.passwordHash);
  if (!valid) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email/phone or password.');
  }

  await recordAuditEvent({
    actorUserId: user.id,
    actorRole: user.role,
    action: 'USER_LOGIN',
    entityType: 'User',
    entityId: user.id,
    summary: `User signed in with password as ${user.role}`,
    ipAddress,
  });

  const tokens = generateTokens(user.id, user.role);
  return {
    user: sanitizeUser(user),
    ...tokens,
  };
}

export async function requestOtpChallenge(identifier: string, purpose: 'OTP_LOGIN' | 'PASSWORD_RESET') {
  const clean = identifier.trim();
  const user = await prisma.user.findFirst({
    where: {
      OR: [{ email: clean.toLowerCase() }, { phone: clean }],
    },
  });

  // Always return neutral confirmation to avoid user enumeration
  if (!user || !user.isActive) {
    return {
      accepted: true,
      deliveryMode: 'development-local',
      message: 'If a matching active account exists, a 6-digit verification code has been issued.',
    };
  }

  const code = String(crypto.randomInt(100000, 999999));
  const codeHash = await bcrypt.hash(code, 10);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await prisma.authChallenge.create({
    data: {
      userId: user.id,
      purpose,
      codeHash,
      expiresAt,
    },
  });

  return {
    accepted: true,
    deliveryMode: 'development-local',
    message:
      'Verification code generated. Configure an SMS/email provider in production to deliver codes externally.',
    ...(env.NODE_ENV === 'development' || env.NODE_ENV === 'test'
      ? { devVerificationCode: code }
      : {}),
  };
}

export async function verifyOtpLogin(
  identifier: string,
  code: string,
  expectedRole?: UserRole,
  ipAddress?: string
) {
  const clean = identifier.trim();
  const user = await prisma.user.findFirst({
    where: {
      OR: [{ email: clean.toLowerCase() }, { phone: clean }],
    },
    include: {
      patientProfile: true,
      doctorProfile: true,
      staffProfile: true,
    },
  });

  if (!user || !user.isActive) {
    throw new AppError(401, 'INVALID_OTP', 'Invalid verification code or account.');
  }

  if (expectedRole && user.role !== expectedRole) {
    throw new AppError(403, 'ROLE_MISMATCH', 'Selected role does not match your account.');
  }

  const challenge = await prisma.authChallenge.findFirst({
    where: {
      userId: user.id,
      purpose: 'OTP_LOGIN',
      usedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: 'desc' },
  });

  if (!challenge || !(await bcrypt.compare(code.trim(), challenge.codeHash))) {
    throw new AppError(401, 'INVALID_OTP', 'Verification code is invalid or expired.');
  }

  await prisma.authChallenge.update({
    where: { id: challenge.id },
    data: { usedAt: new Date() },
  });

  await recordAuditEvent({
    actorUserId: user.id,
    actorRole: user.role,
    action: 'USER_OTP_LOGIN',
    entityType: 'User',
    entityId: user.id,
    summary: `User signed in via OTP as ${user.role}`,
    ipAddress,
  });

  const tokens = generateTokens(user.id, user.role);
  return {
    user: sanitizeUser(user),
    ...tokens,
  };
}

export async function resetPasswordWithOtp(identifier: string, code: string, newPassword: string) {
  const clean = identifier.trim();
  const user = await prisma.user.findFirst({
    where: {
      OR: [{ email: clean.toLowerCase() }, { phone: clean }],
    },
  });

  if (!user || !user.isActive) {
    throw new AppError(400, 'INVALID_RESET', 'Invalid reset code or account.');
  }

  const challenge = await prisma.authChallenge.findFirst({
    where: {
      userId: user.id,
      purpose: 'PASSWORD_RESET',
      usedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: 'desc' },
  });

  if (!challenge || !(await bcrypt.compare(code.trim(), challenge.codeHash))) {
    throw new AppError(400, 'INVALID_RESET', 'Password reset code is invalid or expired.');
  }

  const passwordHash = await bcrypt.hash(newPassword, 12);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    }),
    prisma.authChallenge.update({
      where: { id: challenge.id },
      data: { usedAt: new Date() },
    }),
  ]);

  await recordAuditEvent({
    actorUserId: user.id,
    actorRole: user.role,
    action: 'PASSWORD_RESET',
    entityType: 'User',
    entityId: user.id,
    summary: 'User completed password reset',
  });

  return { message: 'Password updated successfully. You can now sign in.' };
}

export async function changePassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
  ipAddress?: string
) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !user.isActive) {
    throw new AppError(401, 'ACCOUNT_INACTIVE', 'Account is inactive or not found.');
  }

  if (user.role === 'ADMIN') {
    throw new AppError(
      403,
      'ADMIN_PASSWORD_LOCKED',
      'Admin password changes are managed by system policy.'
    );
  }

  const currentPasswordValid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!currentPasswordValid) {
    throw new AppError(400, 'INVALID_CURRENT_PASSWORD', 'Current password is incorrect.');
  }

  if (await bcrypt.compare(newPassword, user.passwordHash)) {
    throw new AppError(400, 'PASSWORD_UNCHANGED', 'New password must be different from the current password.');
  }

  const passwordHash = await bcrypt.hash(newPassword, 12);
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash },
  });

  await recordAuditEvent({
    actorUserId: user.id,
    actorRole: user.role,
    action: 'PASSWORD_CHANGED',
    entityType: 'User',
    entityId: user.id,
    summary: 'User changed their password from account settings',
    ipAddress,
  });

  return { message: 'Password changed successfully.' };
}

export async function refreshAccessToken(refreshToken: string) {
  let payload: { sub: string; role: UserRole; type: string };
  try {
    payload = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET) as {
      sub: string;
      role: UserRole;
      type: string;
    };
  } catch {
    throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token is invalid or expired.');
  }

  if (payload.type !== 'refresh') {
    throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Invalid token type.');
  }

  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (!user || !user.isActive) {
    throw new AppError(401, 'ACCOUNT_INACTIVE', 'Account is inactive or missing.');
  }

  return generateTokens(user.id, user.role);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function sanitizeUser(user: any) {
  return {
    id: user.id,
    email: user.email,
    phone: user.phone,
    fullName: user.fullName,
    role: user.role,
    isActive: user.isActive,
    preferredLanguage: user.preferredLanguage,
    textSizePreference: user.textSizePreference,
    timezone: user.timezone,
    notifyQueueUpdates: user.notifyQueueUpdates,
    notifyMedReminders: user.notifyMedReminders,
    notifyLabReports: user.notifyLabReports,
    aiExplanationConsent: user.aiExplanationConsent,
    patientProfile: user.patientProfile ?? null,
    doctorProfile: user.doctorProfile ?? null,
    staffProfile: user.staffProfile ?? null,
  };
}
