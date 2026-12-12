import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';
import { asyncHandler } from '../../utils/errors';
import {
  createPrescription,
  getMedicineSchedulesForPatient,
  getPrescriptionById,
  listPrescriptionsForActor,
  recordMedicineDose,
} from './prescriptions.service';

export const prescriptionsRouter = Router();

const createPrescriptionSchema = z.object({
  consultationId: z.string().min(1),
  instructions: z.string().max(1000).optional(),
  finalize: z.boolean().optional(),
  items: z
    .array(
      z.object({
        medicineName: z.string().min(2).max(150),
        dosage: z.string().min(1).max(80),
        route: z.string().max(50).optional(),
        frequencyPerDay: z.number().int().min(1).max(12),
        timingLabels: z.array(z.string().regex(/^\d{2}:\d{2}$/)).min(1),
        durationDays: z.number().int().min(1).max(365),
        instructions: z.string().max(300).optional(),
        remainingStockDays: z.number().int().min(0).max(365).optional(),
      })
    )
    .min(1),
});

const doseLogSchema = z.object({
  medicineScheduleId: z.string().min(1),
  scheduledForDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(['TAKEN', 'MISSED', 'SKIPPED']),
  note: z.string().max(300).optional(),
});

prescriptionsRouter.post(
  '/prescriptions',
  requireAuth,
  requireRole('DOCTOR'),
  asyncHandler(async (req, res) => {
    const input = createPrescriptionSchema.parse(req.body);
    const prescription = await createPrescription(req.user!, input, req.ip);
    res.status(201).json({ prescription });
  })
);

prescriptionsRouter.get(
  '/prescriptions',
  requireAuth,
  asyncHandler(async (req, res) => {
    const prescriptions = await listPrescriptionsForActor(req.user!);
    res.json({ prescriptions });
  })
);

prescriptionsRouter.get(
  '/prescriptions/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const prescription = await getPrescriptionById(req.user!, String(req.params.id));
    res.json({ prescription });
  })
);

prescriptionsRouter.get(
  '/medicine-schedules',
  requireAuth,
  requireRole('PATIENT'),
  asyncHandler(async (req, res) => {
    const date = typeof req.query.date === 'string' ? req.query.date : undefined;
    const result = await getMedicineSchedulesForPatient(req.user!, date);
    res.json(result);
  })
);

prescriptionsRouter.post(
  '/medicine-logs',
  requireAuth,
  requireRole('PATIENT'),
  asyncHandler(async (req, res) => {
    const input = doseLogSchema.parse(req.body);
    const log = await recordMedicineDose(req.user!, input);
    res.status(201).json({ log });
  })
);
