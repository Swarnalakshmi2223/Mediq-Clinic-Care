import { Router } from 'express';
import { z } from 'zod';
import {
  AvailabilityReasonCategory,
  DelayPatientChoice,
  DoctorAvailabilityStatus,
} from '@prisma/client';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';
import { asyncHandler } from '../../utils/errors';
import {
  listClinicDoctorAvailability,
  recordPatientDelayChoice,
  updateDoctorAvailability,
} from './availability.service';

export const availabilityRouter = Router();

const updateAvailabilitySchema = z.object({
  doctorId: z.string().optional(),
  status: z.nativeEnum(DoctorAvailabilityStatus),
  reasonCategory: z.nativeEnum(AvailabilityReasonCategory).optional(),
  expectedReturnAt: z.string().nullable().optional(),
  operationalNote: z.string().max(300).optional(),
});

const delayChoiceSchema = z.object({
  choice: z.nativeEnum(DelayPatientChoice),
});

availabilityRouter.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const data = await listClinicDoctorAvailability(req.user?.clinicId);
    res.json(data);
  })
);

availabilityRouter.post(
  '/me',
  requireAuth,
  requireRole('DOCTOR', 'ADMIN'),
  asyncHandler(async (req, res) => {
    const input = updateAvailabilitySchema.parse(req.body);
    const result = await updateDoctorAvailability(req.user!, input, req.ip);
    res.json(result);
  })
);

availabilityRouter.post(
  '/me/resume',
  requireAuth,
  requireRole('DOCTOR', 'ADMIN'),
  asyncHandler(async (req, res) => {
    const doctorId =
      typeof req.body?.doctorId === 'string' ? req.body.doctorId : undefined;
    const result = await updateDoctorAvailability(
      req.user!,
      {
        doctorId,
        status: 'AVAILABLE',
        operationalNote: 'Doctor resumed consultations',
      },
      req.ip
    );
    res.json(result);
  })
);

availabilityRouter.post(
  '/appointments/:appointmentId/delay-choice',
  requireAuth,
  requireRole('PATIENT', 'CLINIC_STAFF'),
  asyncHandler(async (req, res) => {
    const { choice } = delayChoiceSchema.parse(req.body);
    const appointment = await recordPatientDelayChoice(
      req.user!,
      String(req.params.appointmentId),
      choice
    );
    res.json({ appointment });
  })
);
