import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';
import { asyncHandler } from '../../utils/errors';
import {
  checkInAppointment,
  completeConsultation,
  getDoctorQueueSnapshot,
  markNoShow,
  startConsultation,
} from './queue.service';

export const queueRouter = Router();

const completeSchema = z.object({
  clinicalNotes: z.string().max(4000).optional(),
  assessment: z.string().max(1000).optional(),
  vitalsJson: z.string().max(1000).optional(),
});

queueRouter.get(
  '/doctor/:doctorId',
  requireAuth,
  asyncHandler(async (req, res) => {
    const date = typeof req.query.date === 'string' ? req.query.date : undefined;
    const snapshot = await getDoctorQueueSnapshot(
      String(req.params.doctorId),
      date,
      req.user!
    );
    res.json({ queue: snapshot });
  })
);

queueRouter.post(
  '/:appointmentId/check-in',
  requireAuth,
  requireRole('CLINIC_STAFF', 'ADMIN'),
  asyncHandler(async (req, res) => {
    const result = await checkInAppointment(
      req.user!,
      String(req.params.appointmentId),
      req.ip
    );
    res.json(result);
  })
);

queueRouter.post(
  '/:appointmentId/no-show',
  requireAuth,
  requireRole('CLINIC_STAFF', 'ADMIN'),
  asyncHandler(async (req, res) => {
    const result = await markNoShow(req.user!, String(req.params.appointmentId), req.ip);
    res.json(result);
  })
);

queueRouter.post(
  '/:appointmentId/call',
  requireAuth,
  requireRole('DOCTOR'),
  asyncHandler(async (req, res) => {
    const result = await startConsultation(
      req.user!,
      String(req.params.appointmentId),
      req.ip
    );
    res.json(result);
  })
);

queueRouter.post(
  '/:appointmentId/complete',
  requireAuth,
  requireRole('DOCTOR'),
  asyncHandler(async (req, res) => {
    const body = completeSchema.parse(req.body ?? {});
    const result = await completeConsultation(
      req.user!,
      String(req.params.appointmentId),
      body,
      req.ip
    );
    res.json(result);
  })
);
