import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';
import { AppError, asyncHandler } from '../../utils/errors';
import { prisma } from '../../config/prisma';
import { bookAppointment } from '../appointments/appointments.service';
import { dispatchNotification } from '../../services/notification.service';
import { recordAuditEvent } from '../../services/audit.service';

export const followUpsRouter = Router();

const createFollowUpSchema = z.object({
  consultationId: z.string().min(1),
  recommendedWindow: z.string().min(2).max(120),
  earliestDate: z.string().min(10),
  latestDate: z.string().min(10),
  reason: z.string().min(3).max(400),
});

const bookFollowUpSchema = z.object({
  departmentId: z.string().min(1),
  scheduledStart: z.string().min(10),
});

followUpsRouter.post(
  '/',
  requireAuth,
  requireRole('DOCTOR'),
  asyncHandler(async (req, res) => {
    const input = createFollowUpSchema.parse(req.body);
    const consultation = await prisma.consultation.findUnique({
      where: { id: input.consultationId },
      include: {
        patient: { include: { user: { select: { id: true } } } },
        doctor: { include: { user: { select: { fullName: true } } } },
      },
    });

    if (!consultation || consultation.doctorId !== req.user!.doctorId) {
      throw new AppError(404, 'CONSULTATION_NOT_FOUND', 'Consultation not found for this doctor.');
    }

    const followUp = await prisma.followUpRecommendation.create({
      data: {
        consultationId: consultation.id,
        doctorId: consultation.doctorId,
        patientId: consultation.patientId,
        recommendedWindow: input.recommendedWindow.trim(),
        earliestDate: new Date(input.earliestDate),
        latestDate: new Date(input.latestDate),
        reason: input.reason.trim(),
        status: 'RECOMMENDED',
      },
    });

    await dispatchNotification({
      userId: consultation.patient.user.id,
      role: 'PATIENT',
      category: 'FOLLOW_UP',
      title: `Follow-Up Recommended by ${consultation.doctor.user.fullName}`,
      body: `Recommended window: ${input.recommendedWindow}. Reason: ${input.reason}`,
      dedupeKey: `followup_${followUp.id}`,
    });

    await recordAuditEvent({
      actorUserId: req.user!.id,
      actorRole: req.user!.role,
      action: 'FOLLOWUP_RECOMMENDED',
      entityType: 'FollowUpRecommendation',
      entityId: followUp.id,
      summary: `Recommended follow-up (${input.recommendedWindow})`,
      ipAddress: req.ip,
    });

    res.status(201).json({ followUp });
  })
);

followUpsRouter.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const where =
      req.user!.role === 'PATIENT'
        ? { patientId: req.user!.patientId }
        : req.user!.role === 'DOCTOR'
          ? { doctorId: req.user!.doctorId }
          : {};

    const followUps = await prisma.followUpRecommendation.findMany({
      where,
      include: {
        doctor: {
          select: {
            id: true,
            specialty: true,
            roomNumber: true,
            user: { select: { fullName: true } },
            departments: { include: { department: { select: { id: true, name: true } } } },
          },
        },
        patient: { select: { id: true, mrn: true, user: { select: { fullName: true } } } },
        bookedAppointment: {
          select: {
            id: true,
            scheduledStart: true,
            status: true,
            queueToken: { select: { tokenCode: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ followUps });
  })
);

followUpsRouter.post(
  '/:id/book',
  requireAuth,
  requireRole('PATIENT', 'CLINIC_STAFF'),
  asyncHandler(async (req, res) => {
    const { departmentId, scheduledStart } = bookFollowUpSchema.parse(req.body);

    const rec = await prisma.followUpRecommendation.findUnique({
      where: { id: String(req.params.id) },
    });
    if (!rec) {
      throw new AppError(404, 'FOLLOWUP_NOT_FOUND', 'Follow-up recommendation not found.');
    }
    if (req.user!.role === 'PATIENT' && rec.patientId !== req.user!.patientId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only book your own follow-up recommendations.');
    }
    if (rec.status === 'BOOKED' || rec.bookedAppointmentId) {
      throw new AppError(
        409,
        'FOLLOWUP_ALREADY_BOOKED',
        'This follow-up recommendation has already been booked.'
      );
    }

    const appointment = await bookAppointment(
      req.user!,
      {
        doctorId: rec.doctorId,
        departmentId,
        patientId: req.user!.role === 'PATIENT' ? undefined : rec.patientId,
        scheduledStart,
        visitReason: `Follow-up: ${rec.reason}`,
        followUpRecommendationId: rec.id,
      },
      req.ip
    );

    res.status(201).json({ appointment });
  })
);
