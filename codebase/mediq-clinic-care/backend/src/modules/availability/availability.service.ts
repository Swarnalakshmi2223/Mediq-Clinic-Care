import {
  AvailabilityReasonCategory,
  DelayPatientChoice,
  DoctorAvailabilityStatus,
} from '@prisma/client';
import { prisma } from '../../config/prisma';
import { cacheDelPrefix } from '../../config/redis';
import { AppError } from '../../utils/errors';
import { AuthenticatedUser } from '../../middleware/auth.middleware';
import { formatServiceDate } from '../appointments/appointments.service';
import { getDoctorQueueSnapshot } from '../queue/queue.service';
import { enqueueOutboxEvent } from '../../services/outbox.service';
import { recordAuditEvent } from '../../services/audit.service';
import { dispatchNotification } from '../../services/notification.service';
import { getIO } from '../../serverAccessor';

export interface UpdateAvailabilityInput {
  doctorId?: string;
  status: DoctorAvailabilityStatus;
  reasonCategory?: AvailabilityReasonCategory;
  expectedReturnAt?: string | null;
  operationalNote?: string;
}

function formatShortTime(date: Date, timeZone = 'Asia/Kolkata'): string {
  return date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone,
  });
}

function getReasonLabel(cat?: AvailabilityReasonCategory | null): string {
  switch (cat) {
    case 'EMERGENCY':
      return 'an emergency';
    case 'LUNCH_BREAK':
      return 'a scheduled lunch break';
    case 'PERSONAL_BREAK':
      return 'a short personal break';
    default:
      return 'an operational schedule update';
  }
}

export async function listClinicDoctorAvailability(clinicId?: string) {
  const doctors = await prisma.doctorProfile.findMany({
    where: {
      ...(clinicId ? { clinicId } : {}),
      user: { isActive: true },
    },
    include: {
      user: { select: { fullName: true } },
      clinic: { select: { id: true, name: true, timezone: true } },
      availabilityEvents: {
        orderBy: { createdAt: 'desc' },
        take: 3,
      },
    },
    orderBy: { user: { fullName: 'asc' } },
  });

  const today = formatServiceDate(new Date());
  const affectedAppointments = await prisma.appointment.findMany({
    where: {
      serviceDate: today,
      delayMinutes: { gt: 0 },
      status: { in: ['CONFIRMED', 'CHECKED_IN', 'WAITING', 'RESCHEDULE_REQUESTED'] },
    },
    include: {
      patient: { include: { user: { select: { fullName: true } } } },
      doctor: { include: { user: { select: { fullName: true } } } },
      queueToken: true,
    },
    orderBy: { scheduledStart: 'asc' },
  });

  return { doctors, affectedAppointments };
}

export async function updateDoctorAvailability(
  actor: AuthenticatedUser,
  input: UpdateAvailabilityInput,
  ipAddress?: string
) {
  const targetDoctorId =
    actor.role === 'DOCTOR' ? actor.doctorId : input.doctorId ?? actor.doctorId;

  if (!targetDoctorId) {
    throw new AppError(400, 'DOCTOR_REQUIRED', 'Doctor profile ID is required.');
  }

  const doctor = await prisma.doctorProfile.findUnique({
    where: { id: targetDoctorId },
    include: {
      user: { select: { fullName: true } },
      clinic: { select: { id: true, timezone: true } },
    },
  });

  if (!doctor) {
    throw new AppError(404, 'DOCTOR_NOT_FOUND', 'Doctor not found.');
  }

  const now = new Date();
  const returnDate = input.expectedReturnAt ? new Date(input.expectedReturnAt) : null;
  if (input.expectedReturnAt && (!returnDate || Number.isNaN(returnDate.getTime()))) {
    throw new AppError(400, 'INVALID_RETURN_TIME', 'Invalid expectedReturnAt timestamp.');
  }

  const isPaused = input.status === 'ON_BREAK' || input.status === 'UNAVAILABLE';
  const today = formatServiceDate(now, doctor.clinic.timezone || 'Asia/Kolkata');

  const safeNote =
    input.operationalNote?.trim() ||
    (isPaused ? `Doctor temporarily away (${getReasonLabel(input.reasonCategory)})` : 'Available for consultations');

  const affectedToNotify: Array<{
    patientUserId: string;
    patientId: string;
    appointmentId: string;
    originalStart: Date;
    revisedStart: Date | null;
    delayMin: number;
  }> = [];

  await prisma.$transaction(async (tx) => {
    await tx.doctorProfile.update({
      where: { id: doctor.id },
      data: {
        availabilityStatus: input.status,
        availabilityUpdatedAt: now,
        expectedReturnAt: isPaused ? returnDate : null,
        currentBreakNote: isPaused ? safeNote : null,
      },
    });

    await tx.doctorAvailabilityEvent.create({
      data: {
        doctorId: doctor.id,
        status: input.status,
        reasonCategory: input.reasonCategory,
        operationalNote: safeNote,
        effectiveFrom: now,
        expectedReturnAt: isPaused ? returnDate : null,
        resumedAt: input.status === 'AVAILABLE' ? now : null,
        createdByUserId: actor.id,
      },
    });

    if (isPaused) {
      await tx.breakInterval.updateMany({
        where: { doctorId: doctor.id, isActive: true },
        data: { isActive: false },
      });

      await tx.breakInterval.create({
        data: {
          doctorId: doctor.id,
          reason: input.reasonCategory ?? 'OTHER',
          startsAt: now,
          endsAt: returnDate ?? new Date(now.getTime() + 60 * 60 * 1000),
          note: safeNote,
          isActive: true,
        },
      });
    } else if (input.status === 'AVAILABLE') {
      await tx.breakInterval.updateMany({
        where: { doctorId: doctor.id, isActive: true },
        data: { isActive: false, endsAt: now },
      });
    }

    // Recalculate affected upcoming appointments for today without overwriting scheduledStart
    const upcoming = await tx.appointment.findMany({
      where: {
        doctorId: doctor.id,
        serviceDate: today,
        status: { in: ['CONFIRMED', 'CHECKED_IN', 'WAITING'] },
      },
      include: {
        patient: { include: { user: { select: { id: true } } } },
      },
      orderBy: { scheduledStart: 'asc' },
    });

    let cursorMs = returnDate ? returnDate.getTime() : now.getTime();
    const slotMs = doctor.slotDurationMinutes * 60 * 1000;

    for (const appt of upcoming) {
      if (!isPaused) {
        // Resumed: restore estimate if originally scheduled in future, or recalculate from now
        const restoredEst =
          appt.scheduledStart.getTime() > now.getTime()
            ? appt.scheduledStart
            : new Date(cursorMs);
        const newDelay = Math.max(
          0,
          Math.round((restoredEst.getTime() - appt.scheduledStart.getTime()) / 60000)
        );
        cursorMs = restoredEst.getTime() + slotMs;

        await tx.appointment.update({
          where: { id: appt.id },
          data: {
            estimatedStartAt: restoredEst,
            delayMinutes: newDelay,
            delayReasonLabel: newDelay > 0 ? 'Queue catch-up' : null,
          },
        });

        if (appt.delayMinutes > 0 && newDelay !== appt.delayMinutes) {
          affectedToNotify.push({
            patientUserId: appt.patient.user.id,
            patientId: appt.patientId,
            appointmentId: appt.id,
            originalStart: appt.scheduledStart,
            revisedStart: restoredEst,
            delayMin: newDelay,
          });
        }
      } else if (returnDate) {
        // Calculate new estimated start if return time pushes this slot later
        const candidateMs = Math.max(appt.scheduledStart.getTime(), cursorMs);
        const revisedEst = new Date(candidateMs);
        cursorMs = revisedEst.getTime() + slotMs;

        const newDelay = Math.max(
          0,
          Math.round((revisedEst.getTime() - appt.scheduledStart.getTime()) / 60000)
        );
        const prevDelay = appt.delayMinutes;
        const reasonStr =
          input.reasonCategory === 'EMERGENCY'
            ? 'Emergency'
            : input.reasonCategory === 'LUNCH_BREAK'
              ? 'Lunch Break'
              : 'Doctor Break';

        await tx.appointment.update({
          where: { id: appt.id },
          data: {
            estimatedStartAt: revisedEst,
            delayMinutes: newDelay,
            delayReasonLabel: newDelay > 0 ? reasonStr : null,
          },
        });

        // Deduplication: notify only if delay is material (>= 5 min) and changed by >= 5 min
        if (newDelay >= 5 && Math.abs(newDelay - prevDelay) >= 5) {
          affectedToNotify.push({
            patientUserId: appt.patient.user.id,
            patientId: appt.patientId,
            appointmentId: appt.id,
            originalStart: appt.scheduledStart,
            revisedStart: revisedEst,
            delayMin: newDelay,
          });
        }
      } else {
        // Return time unknown -> preserve scheduledStart and mark estimate unavailable ("Time being updated")
        await tx.appointment.update({
          where: { id: appt.id },
          data: {
            estimatedStartAt: null,
            delayMinutes: 15,
            delayReasonLabel:
              input.reasonCategory === 'EMERGENCY' ? 'Emergency' : 'Time being updated',
          },
        });

        if (appt.delayMinutes === 0) {
          affectedToNotify.push({
            patientUserId: appt.patient.user.id,
            patientId: appt.patientId,
            appointmentId: appt.id,
            originalStart: appt.scheduledStart,
            revisedStart: null,
            delayMin: 15,
          });
        }
      }
    }

    await enqueueOutboxEvent(tx, 'DOCTOR_AVAILABILITY_CHANGED', doctor.id, {
      doctorId: doctor.id,
      status: input.status,
      reasonCategory: input.reasonCategory,
      expectedReturnAt: returnDate?.toISOString() ?? null,
      affectedCount: affectedToNotify.length,
    });

    if (input.status !== 'AVAILABLE' && affectedToNotify.length > 0) {
      await enqueueOutboxEvent(tx, 'APPOINTMENT_DELAYED', doctor.id, {
        doctorId: doctor.id,
        affectedAppointmentIds: affectedToNotify.map((item) => item.appointmentId),
        affectedCount: affectedToNotify.length,
        status: input.status,
      });
    }
  });

  await cacheDelPrefix(`slots:${doctor.id}:${today}`);
  await cacheDelPrefix(`queue:${doctor.id}:${today}`);

  const snapshot = await getDoctorQueueSnapshot(doctor.id, today);

  // Real-time Socket.IO broadcasts to Doctor, Clinic Staff, Admin, and Patients
  const io = getIO();
  if (io) {
    const payload = {
      doctorId: doctor.id,
      doctorName: doctor.user.fullName,
      status: input.status,
      reasonCategory: input.reasonCategory ?? null,
      expectedReturnAt: returnDate ? returnDate.toISOString() : null,
      operationalNote: safeNote,
      affectedCount: affectedToNotify.length,
      updatedAt: now.toISOString(),
    };
    io.to(`doctor:${doctor.id}`).emit('doctor:availability_changed', payload);
    io.to(`clinic:${doctor.clinicId}`).emit('doctor:availability_changed', payload);
    io.to('admin:all').emit('doctor:availability_changed', payload);
    io.to(`doctor:${doctor.id}`).emit('queue:updated', snapshot);
    io.to(`clinic:${doctor.clinicId}`).emit('queue:updated', snapshot);
  }

  // Send privacy-preserving patient notifications ONLY to affected patients
  const tz = doctor.clinic.timezone || 'Asia/Kolkata';
  for (const item of affectedToNotify) {
    const origStr = formatShortTime(item.originalStart, tz);
    const estStr = item.revisedStart
      ? formatShortTime(item.revisedStart, tz)
      : 'Time being updated';

    const title =
      input.status === 'AVAILABLE'
        ? `Doctor Available — ${doctor.user.fullName}`
        : `Appointment Delay Update — ${doctor.user.fullName}`;

    const body =
      input.status === 'AVAILABLE'
        ? `${doctor.user.fullName} has resumed consultations. Your current estimated consultation time is ${estStr}.`
        : `Your doctor is temporarily unavailable due to ${getReasonLabel(input.reasonCategory)}. Your estimated consultation time has changed from ${origStr} to ${estStr}. We apologize for the inconvenience.`;

    await dispatchNotification({
      userId: item.patientUserId,
      role: 'PATIENT',
      category: 'DELAY',
      title,
      body,
      dedupeKey: `delay_${item.appointmentId}_${input.status}_${estStr}`,
      metadata: {
        appointmentId: item.appointmentId,
        originalTime: item.originalStart.toISOString(),
        revisedEstimate: item.revisedStart?.toISOString() ?? null,
        doctorName: doctor.user.fullName,
      },
    });
  }

  await recordAuditEvent({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'DOCTOR_AVAILABILITY_UPDATED',
    entityType: 'DoctorProfile',
    entityId: doctor.id,
    summary: `Doctor availability changed to ${input.status} (${affectedToNotify.length} patients notified)`,
    metadata: {
      reasonCategory: input.reasonCategory ?? null,
      expectedReturnAt: returnDate?.toISOString() ?? null,
    },
    ipAddress,
  });

  return {
    doctorId: doctor.id,
    availabilityStatus: input.status,
    expectedReturnAt: returnDate ? returnDate.toISOString() : null,
    affectedNotifiedCount: affectedToNotify.length,
    queueSnapshot: snapshot,
  };
}

export async function recordPatientDelayChoice(
  actor: AuthenticatedUser,
  appointmentId: string,
  choice: DelayPatientChoice
) {
  const appt = await prisma.appointment.findUnique({ where: { id: appointmentId } });
  if (!appt) {
    throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment not found.');
  }
  if (actor.role === 'PATIENT' && appt.patientId !== actor.patientId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only respond to your own appointment.');
  }

  const nextStatus =
    choice === 'RESCHEDULE_REQUESTED' ? 'RESCHEDULE_REQUESTED' : appt.status;

  const updated = await prisma.appointment.update({
    where: { id: appt.id },
    data: {
      patientDelayChoice: choice,
      status: nextStatus,
      statusHistory: {
        create: {
          fromStatus: appt.status,
          toStatus: nextStatus,
          changedById: actor.id,
          note:
            choice === 'CONTINUE_WAITING'
              ? 'Patient chose to continue waiting'
              : 'Patient requested rescheduling due to delay',
        },
      },
    },
  });

  return updated;
}
