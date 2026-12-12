import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';
import { prisma } from '../../config/prisma';
import { asyncHandler } from '../../utils/errors';
import { registerPatient } from '../auth/auth.service';

export const staffRouter = Router();

const staffRegisterPatientSchema = z.object({
  fullName: z.string().min(2).max(120),
  email: z.string().email(),
  phone: z.string().min(7).max(20).optional(),
  password: z.string().min(8).max(100),
});

staffRouter.get(
  '/patients',
  requireAuth,
  requireRole('CLINIC_STAFF', 'ADMIN', 'DOCTOR'),
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const patients = await prisma.patientProfile.findMany({
      where: q
        ? {
            OR: [
              { mrn: { contains: q, mode: 'insensitive' } },
              { user: { fullName: { contains: q, mode: 'insensitive' } } },
              { user: { email: { contains: q, mode: 'insensitive' } } },
            ],
          }
        : {},
      include: {
        user: { select: { id: true, fullName: true, email: true, phone: true, isActive: true } },
      },
      take: 30,
      orderBy: { createdAt: 'desc' },
    });

    res.json({ patients });
  })
);

staffRouter.post(
  '/patients',
  requireAuth,
  requireRole('CLINIC_STAFF', 'ADMIN'),
  asyncHandler(async (req, res) => {
    const input = staffRegisterPatientSchema.parse(req.body);
    const result = await registerPatient(input, req.ip);
    res.status(201).json(result);
  })
);
