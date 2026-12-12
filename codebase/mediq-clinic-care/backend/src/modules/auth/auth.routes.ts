import { Router } from 'express';
import { z } from 'zod';
import { UserRole } from '@prisma/client';
import { asyncHandler } from '../../utils/errors';
import { authRateLimiter } from '../../middleware/rateLimit.middleware';
import { requireAuth } from '../../middleware/auth.middleware';
import { prisma } from '../../config/prisma';
import {
  loginWithPassword,
  refreshAccessToken,
  registerPatient,
  requestOtpChallenge,
  changePassword,
  resetPasswordWithOtp,
  sanitizeUser,
  verifyOtpLogin,
} from './auth.service';

export const authRouter = Router();

const registerSchema = z.object({
  fullName: z.string().min(2).max(120),
  email: z.string().email(),
  phone: z.string().min(7).max(20).optional(),
  password: z.string().min(8).max(100),
  dateOfBirth: z.string().optional(),
  gender: z.string().max(30).optional(),
  bloodGroup: z.string().max(10).optional(),
  allergies: z.string().max(300).optional(),
  emergencyContact: z.string().max(120).optional(),
});

const loginSchema = z.object({
  identifier: z.string().min(3),
  password: z.string().min(1),
  expectedRole: z.nativeEnum(UserRole).optional(),
});

const otpRequestSchema = z.object({
  identifier: z.string().min(3),
});

const otpVerifySchema = z.object({
  identifier: z.string().min(3),
  code: z.string().length(6),
  expectedRole: z.nativeEnum(UserRole).optional(),
});

const resetPasswordSchema = z.object({
  identifier: z.string().min(3),
  code: z.string().length(6),
  newPassword: z.string().min(8).max(100),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(100),
  newPassword: z.string().min(8).max(100),
});

authRouter.post(
  '/register',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const input = registerSchema.parse(req.body);
    const result = await registerPatient(input, req.ip);
    res.status(201).json(result);
  })
);

authRouter.post(
  '/login',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const input = loginSchema.parse(req.body);
    const result = await loginWithPassword(input, req.ip);
    res.json(result);
  })
);

authRouter.post(
  '/otp/request',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const { identifier } = otpRequestSchema.parse(req.body);
    const result = await requestOtpChallenge(identifier, 'OTP_LOGIN');
    res.json(result);
  })
);

authRouter.post(
  '/otp/verify',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const { identifier, code, expectedRole } = otpVerifySchema.parse(req.body);
    const result = await verifyOtpLogin(identifier, code, expectedRole, req.ip);
    res.json(result);
  })
);

authRouter.post(
  '/forgot-password',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const { identifier } = otpRequestSchema.parse(req.body);
    const result = await requestOtpChallenge(identifier, 'PASSWORD_RESET');
    res.json(result);
  })
);

authRouter.post(
  '/reset-password',
  authRateLimiter,
  asyncHandler(async (req, res) => {
    const { identifier, code, newPassword } = resetPasswordSchema.parse(req.body);
    const result = await resetPasswordWithOtp(identifier, code, newPassword);
    res.json(result);
  })
);

authRouter.post(
  '/change-password',
  authRateLimiter,
  requireAuth,
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
    const result = await changePassword(req.user!.id, currentPassword, newPassword, req.ip);
    res.json(result);
  })
);

authRouter.post(
  '/refresh',
  asyncHandler(async (req, res) => {
    const { refreshToken } = z.object({ refreshToken: z.string().min(10) }).parse(req.body);
    const tokens = await refreshAccessToken(refreshToken);
    res.json(tokens);
  })
);

authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: req.user!.id },
      include: {
        patientProfile: true,
        doctorProfile: true,
        staffProfile: true,
      },
    });
    res.json({ user: sanitizeUser(user) });
  })
);
