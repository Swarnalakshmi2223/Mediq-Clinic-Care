import { Router } from 'express';
import { z } from 'zod';
import { AppointmentStatus } from '@prisma/client';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';
import { asyncHandler } from '../../utils/errors';
import {
  bookAppointment,
  cancelAppointment,
  getAppointmentByIdForActor,
  listAppointmentsForActor,
  rescheduleAppointment,
} from './appointments.service';

export const appointmentsRouter = Router();

const bookSchema = z.object({
  doctorId: z.string().min(1),
  departmentId: z.string().min(1),
  scheduledStart: z.string().min(10),
  visitReason: z.string().min(3).max(400),
  patientId: z.string().optional(),
  isWalkIn: z.boolean().optional(),
  followUpRecommendationId: z.string().optional(),
});

const cancelSchema = z.object({
  reason: z.string().max(300).optional(),
});

const rescheduleSchema = z.object({
  scheduledStart: z.string().min(10),
  note: z.string().max(300).optional(),
});

appointmentsRouter.post(
  '/',
  requireAuth,
  requireRole('PATIENT', 'CLINIC_STAFF', 'ADMIN'),
  asyncHandler(async (req, res) => {
    const input = bookSchema.parse(req.body);
    const appointment = await bookAppointment(req.user!, input, req.ip);
    res.status(201).json({ appointment });
  })
);

appointmentsRouter.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const date = typeof req.query.date === 'string' ? req.query.date : undefined;
    const doctorId = typeof req.query.doctorId === 'string' ? req.query.doctorId : undefined;
    const status =
      typeof req.query.status === 'string'
        ? (req.query.status as AppointmentStatus)
        : undefined;

    const appointments = await listAppointmentsForActor(req.user!, {
      date,
      doctorId,
      status,
    });
    res.json({ appointments });
  })
);

appointmentsRouter.get(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const appointment = await getAppointmentByIdForActor(req.user!, String(req.params.id));
    res.json({ appointment });
  })
);

appointmentsRouter.post(
  '/:id/cancel',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { reason } = cancelSchema.parse(req.body ?? {});
    const appointment = await cancelAppointment(req.user!, String(req.params.id), reason, req.ip);
    res.json({ appointment });
  })
);

appointmentsRouter.post(
  '/:id/reschedule',
  requireAuth,
  requireRole('PATIENT', 'CLINIC_STAFF', 'ADMIN'),
  asyncHandler(async (req, res) => {
    const { scheduledStart, note } = rescheduleSchema.parse(req.body);
    const appointment = await rescheduleAppointment(
      req.user!,
      String(req.params.id),
      scheduledStart,
      note,
      req.ip
    );
    res.json({ appointment });
  })
);
