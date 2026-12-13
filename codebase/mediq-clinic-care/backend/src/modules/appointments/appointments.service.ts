import { AppointmentStatus, Prisma, UserRole } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { cacheDelPrefix } from '../../config/redis';
import { AppError } from '../../utils/errors';
import { recordAuditEvent } from '../../services/audit.service';
import { enqueueOutboxEvent } from '../../services/outbox.service';
import { AuthenticatedUser } from '../../middleware/auth.middleware';

export interface BookAppointmentInput {
  doctorId: string;
  departmentId: string;
  scheduledStart: string;
  visitReason: string;
  patientId?: string;
  isWalkIn?: boolean;
  followUpRecommendationId?: string;
}

const ACTIVE_STATUSES: AppointmentStatus[] = [
  'PENDING',
  'CONFIRMED',
  'CHECKED_IN',
  'WAITING',
  'IN_CONSULTATION',
  'RESCHEDULE_REQUESTED',
];

const ALLOWED_TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  PENDING: ['CONFIRMED', 'CANCELLED', 'RESCHEDULE_REQUESTED'],
  CONFIRMED: ['CHECKED_IN', 'WAITING', 'CANCELLED', 'NO_SHOW', 'RESCHEDULE_REQUESTED'],
  CHECKED_IN: ['WAITING', 'IN_CONSULTATION', 'CANCELLED', 'NO_SHOW', 'RESCHEDULE_REQUESTED'],
  WAITING: ['IN_CONSULTATION', 'CANCELLED', 'NO_SHOW', 'RESCHEDULE_REQUESTED'],
  IN_CONSULTATION: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
  RESCHEDULE_REQUESTED: ['CONFIRMED', 'CANCELLED'],
};

export function assertAppointmentTransition(
  fromStatus: AppointmentStatus,
  toStatus: AppointmentStatus
): void {
  if (!ALLOWED_TRANSITIONS[fromStatus].includes(toStatus)) {
    throw new AppError(
      400,
      'INVALID_STATUS_TRANSITION',
      `Cannot transition appointment from ${fromStatus} to ${toStatus}.`
    );
  }
}

export function formatServiceDate(date: Date, timeZone = 'Asia/Kolkata'): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
}

export function buildTokenCode(prefix: string, sequence: number): string {
  return `${prefix}-${String(sequence).padStart(3, '0')}`;
}

export async function bookAppointment(
  actor: AuthenticatedUser,
  input: BookAppointmentInput,
  ipAddress?: string
) {
  let targetPatientId: string | undefined;

  if (actor.role === 'PATIENT') {
    if (!actor.patientId) {
      throw new AppError(400, 'PROFILE_MISSING', 'Patient profile is missing.');
    }
    if (input.patientId && input.patientId !== actor.patientId) {
      throw new AppError(403, 'FORBIDDEN', 'Patients can only book appointments for themselves.');
    }
    targetPatientId = actor.patientId;
  } else if (actor.role === 'CLINIC_STAFF' || actor.role === 'ADMIN') {
    if (!input.patientId) {
      throw new AppError(400, 'PATIENT_REQUIRED', 'patientId is required for staff-assisted booking.');
    }
    targetPatientId = input.patientId;
  } else {
    throw new AppError(403, 'FORBIDDEN', 'Doctors cannot create bookings directly.');
  }

  const startDate = new Date(input.scheduledStart);
  if (Number.isNaN(startDate.getTime())) {
    throw new AppError(400, 'INVALID_SLOT', 'Invalid scheduledStart timestamp.');
  }
  if (startDate.getTime() < Date.now() - 5 * 60 * 1000 && !input.isWalkIn) {
    throw new AppError(400, 'SLOT_IN_PAST', 'Cannot book an appointment slot in the past.');
  }

  const doctor = await prisma.doctorProfile.findUnique({
    where: { id: input.doctorId },
    include: {
      user: { select: { fullName: true, isActive: true } },
      clinic: { select: { id: true, timezone: true } },
      departments: true,
    },
  });

  if (!doctor || !doctor.user.isActive) {
    throw new AppError(404, 'DOCTOR_NOT_FOUND', 'Selected doctor was not found.');
  }

  const belongsToDept = doctor.departments.some((d) => d.departmentId === input.departmentId);
  if (!belongsToDept) {
    throw new AppError(
      400,
      'DEPARTMENT_MISMATCH',
      'Selected doctor does not belong to the chosen department.'
    );
  }

  const patient = await prisma.patientProfile.findUnique({
    where: { id: targetPatientId },
    include: { user: { select: { id: true, fullName: true, isActive: true } } },
  });
  if (!patient || !patient.user.isActive) {
    throw new AppError(404, 'PATIENT_NOT_FOUND', 'Patient record was not found.');
  }

  const serviceDate = formatServiceDate(startDate, doctor.clinic.timezone || 'Asia/Kolkata');
  const endDate = new Date(startDate.getTime() + doctor.slotDurationMinutes * 60 * 1000);
  const activeSlotKey = `${doctor.id}_${startDate.toISOString()}`;

  const result = await prisma.$transaction(
    async (tx) => {
      // Check break overlap
      const overlappingBreak = await tx.breakInterval.findFirst({
        where: {
          doctorId: doctor.id,
          isActive: true,
          startsAt: { lt: endDate },
          endsAt: { gt: startDate },
        },
      });
      if (overlappingBreak) {
        throw new AppError(
          409,
          'DOCTOR_ON_BREAK',
          `Doctor is unavailable during this time (${overlappingBreak.reason.replace('_', ' ')}).`
        );
      }

      // Check overlapping active appointment
      const overlappingAppt = await tx.appointment.findFirst({
        where: {
          doctorId: doctor.id,
          status: { in: ACTIVE_STATUSES },
          scheduledStart: { lt: endDate },
          scheduledEnd: { gt: startDate },
        },
      });
      if (overlappingAppt) {
        throw new AppError(
          409,
          'SLOT_ALREADY_BOOKED',
          'This time slot was just booked. Please select another available slot.'
        );
      }

      // If followUpRecommendationId provided, verify & ensure not already booked
      if (input.followUpRecommendationId) {
        const rec = await tx.followUpRecommendation.findUnique({
          where: { id: input.followUpRecommendationId },
        });
        if (!rec || rec.patientId !== patient.id) {
          throw new AppError(404, 'FOLLOWUP_NOT_FOUND', 'Follow-up recommendation not found.');
        }
        if (rec.status === 'BOOKED' || rec.bookedAppointmentId) {
          throw new AppError(
            409,
            'FOLLOWUP_ALREADY_BOOKED',
            'This follow-up recommendation already has a booked appointment.'
          );
        }
      }

      // Concurrency-safe QueueState sequence increment
      const queueState = await tx.queueState.upsert({
        where: {
          doctorId_queueDate: {
            doctorId: doctor.id,
            queueDate: serviceDate,
          },
        },
        update: {
          lastSequenceNumber: { increment: 1 },
        },
        create: {
          clinicId: doctor.clinicId,
          doctorId: doctor.id,
          queueDate: serviceDate,
          lastSequenceNumber: 1,
          rollingAvgConsultMin: doctor.avgConsultMinutes,
        },
      });

      const sequenceNumber = queueState.lastSequenceNumber;
      const tokenCode = buildTokenCode(doctor.tokenPrefix, sequenceNumber);

      const initialStatus: AppointmentStatus = input.isWalkIn ? 'CHECKED_IN' : 'CONFIRMED';

      const appointment = await tx.appointment.create({
        data: {
          clinicId: doctor.clinicId,
          departmentId: input.departmentId,
          doctorId: doctor.id,
          patientId: patient.id,
          bookedByUserId: actor.id,
          serviceDate,
          scheduledStart: startDate,
          scheduledEnd: endDate,
          activeSlotKey,
          estimatedStartAt: startDate,
          visitReason: input.visitReason.trim(),
          isWalkIn: Boolean(input.isWalkIn),
          status: initialStatus,
          checkedInAt: input.isWalkIn ? new Date() : undefined,
          followUpFromId: input.followUpRecommendationId,
          statusHistory: {
            create: {
              fromStatus: null,
              toStatus: initialStatus,
              changedById: actor.id,
              note:
                actor.role === 'CLINIC_STAFF'
                  ? 'Staff-assisted appointment booking'
                  : 'Patient self-booked appointment',
            },
          },
          queueToken: {
            create: {
              doctorId: doctor.id,
              queueDate: serviceDate,
              sequenceNumber,
              tokenCode,
              status: input.isWalkIn ? 'WAITING' : 'ISSUED',
            },
          },
        },
        include: {
          doctor: {
            include: {
              user: { select: { fullName: true } },
            },
          },
          department: { select: { id: true, name: true } },
          patient: {
            include: {
              user: { select: { fullName: true, email: true } },
            },
          },
          queueToken: true,
        },
      });

      if (input.followUpRecommendationId) {
        await tx.followUpRecommendation.update({
          where: { id: input.followUpRecommendationId },
          data: {
            status: 'BOOKED',
            bookedAppointmentId: appointment.id,
          },
        });
      }

      await enqueueOutboxEvent(tx, 'APPOINTMENT_CREATED', appointment.id, {
        appointmentId: appointment.id,
        doctorId: doctor.id,
        patientId: patient.id,
        serviceDate,
        bookedByRole: actor.role,
      });

      await enqueueOutboxEvent(tx, 'TOKEN_GENERATED', appointment.id, {
        appointmentId: appointment.id,
        doctorId: doctor.id,
        patientId: patient.id,
        serviceDate,
        tokenCode,
      });

      if (input.followUpRecommendationId) {
        await enqueueOutboxEvent(tx, 'FOLLOWUP_BOOKED', input.followUpRecommendationId, {
          followUpRecommendationId: input.followUpRecommendationId,
          appointmentId: appointment.id,
          doctorId: doctor.id,
          patientId: patient.id,
          serviceDate,
        });
      }

      return appointment;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );

  await Promise.all([
    cacheDelPrefix(`slots:${doctor.id}:${serviceDate}`),
    cacheDelPrefix(`queue:${doctor.id}:${serviceDate}`),
  ]);

  const { refreshAndBroadcastQueue } = await import('../queue/queue.service');
  await refreshAndBroadcastQueue(doctor.id, serviceDate);

  await recordAuditEvent({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'APPOINTMENT_BOOKED',
    entityType: 'Appointment',
    entityId: result.id,
    summary: `Booked appointment ${result.queueToken?.tokenCode ?? ''} for ${patient.mrn} with ${doctor.user.fullName}`,
    metadata: {
      serviceDate,
      bookedByStaff: actor.role === UserRole.CLINIC_STAFF,
    },
    ipAddress,
  });

  return result;
}

export async function listAppointmentsForActor(
  actor: AuthenticatedUser,
  filters: { date?: string; doctorId?: string; status?: AppointmentStatus }
) {
  const where: Prisma.AppointmentWhereInput = {
    ...(filters.date ? { serviceDate: filters.date } : {}),
    ...(filters.status ? { status: filters.status } : {}),
  };

  if (actor.role === 'PATIENT') {
    where.patientId = actor.patientId;
  } else if (actor.role === 'DOCTOR') {
    where.doctorId = actor.doctorId;
  } else {
    if (filters.doctorId) where.doctorId = filters.doctorId;
    if (actor.clinicId) where.clinicId = actor.clinicId;
  }

  return prisma.appointment.findMany({
    where,
    include: {
      doctor: {
        select: {
          id: true,
          specialty: true,
          roomNumber: true,
          availabilityStatus: true,
          expectedReturnAt: true,
          user: { select: { fullName: true } },
        },
      },
      department: { select: { id: true, name: true } },
      patient: {
        select: {
          id: true,
          mrn: true,
          user: { select: { fullName: true, phone: true } },
        },
      },
      queueToken: true,
    },
    orderBy: [{ scheduledStart: 'asc' }],
  });
}

export async function getAppointmentByIdForActor(
  actor: AuthenticatedUser,
  appointmentId: string
) {
  const appt = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: {
      doctor: {
        include: { user: { select: { fullName: true } } },
      },
      department: true,
      patient: {
        include: { user: { select: { fullName: true, phone: true, email: true } } },
      },
      queueToken: true,
      statusHistory: { orderBy: { createdAt: 'asc' } },
      consultation: true,
    },
  });

  if (!appt) {
    throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment was not found.');
  }

  if (actor.role === 'PATIENT' && appt.patientId !== actor.patientId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only view your own appointments.');
  }
  if (actor.role === 'DOCTOR' && appt.doctorId !== actor.doctorId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only view appointments assigned to you.');
  }

  return appt;
}

export async function cancelAppointment(
  actor: AuthenticatedUser,
  appointmentId: string,
  reason?: string,
  ipAddress?: string
) {
  const appt = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: { queueToken: true },
  });

  if (!appt) {
    throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment was not found.');
  }

  if (actor.role === 'PATIENT' && appt.patientId !== actor.patientId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only cancel your own appointments.');
  }
  if (actor.role === 'DOCTOR' && appt.doctorId !== actor.doctorId) {
    throw new AppError(403, 'FORBIDDEN', 'Doctors cannot cancel other doctors appointments.');
  }

  assertAppointmentTransition(appt.status, 'CANCELLED');

  const updated = await prisma.$transaction(async (tx) => {
    const res = await tx.appointment.update({
      where: { id: appt.id },
      data: {
        status: 'CANCELLED',
        activeSlotKey: null,
        cancelledAt: new Date(),
        cancellationReason: reason?.trim() || 'Cancelled by user',
        statusHistory: {
          create: {
            fromStatus: appt.status,
            toStatus: 'CANCELLED',
            changedById: actor.id,
            note: reason?.trim() || 'Appointment cancelled',
          },
        },
        ...(appt.queueToken
          ? {
              queueToken: {
                update: { status: 'CANCELLED' },
              },
            }
          : {}),
      },
      include: { queueToken: true },
    });

    await enqueueOutboxEvent(tx, 'APPOINTMENT_CANCELLED', appt.id, {
      appointmentId: appt.id,
      doctorId: appt.doctorId,
      patientId: appt.patientId,
      serviceDate: appt.serviceDate,
    });

    await enqueueOutboxEvent(tx, 'QUEUE_UPDATED', appt.doctorId, {
      action: 'APPOINTMENT_CANCELLED',
      appointmentId: appt.id,
      doctorId: appt.doctorId,
      serviceDate: appt.serviceDate,
    });

    return res;
  });

  await Promise.all([
    cacheDelPrefix(`slots:${appt.doctorId}:${appt.serviceDate}`),
    cacheDelPrefix(`queue:${appt.doctorId}:${appt.serviceDate}`),
  ]);

  const { refreshAndBroadcastQueue } = await import('../queue/queue.service');
  await refreshAndBroadcastQueue(appt.doctorId, appt.serviceDate);

  await recordAuditEvent({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'APPOINTMENT_CANCELLED',
    entityType: 'Appointment',
    entityId: appt.id,
    summary: `Appointment ${appt.queueToken?.tokenCode ?? appt.id} cancelled`,
    ipAddress,
  });

  return updated;
}

export async function rescheduleAppointment(
  actor: AuthenticatedUser,
  appointmentId: string,
  newScheduledStartIso: string,
  note?: string,
  ipAddress?: string
) {
  const appt = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: { doctor: { include: { clinic: true } }, queueToken: true },
  });

  if (!appt) {
    throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment was not found.');
  }

  if (actor.role === 'PATIENT' && appt.patientId !== actor.patientId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only reschedule your own appointments.');
  }
  if (actor.role === 'DOCTOR') {
    throw new AppError(403, 'FORBIDDEN', 'Clinic staff or patients handle rescheduling.');
  }

  if (!ACTIVE_STATUSES.includes(appt.status)) {
    throw new AppError(400, 'CANNOT_RESCHEDULE', 'Completed or cancelled appointments cannot be rescheduled.');
  }

  const newStart = new Date(newScheduledStartIso);
  if (Number.isNaN(newStart.getTime()) || newStart.getTime() < Date.now()) {
    throw new AppError(400, 'INVALID_SLOT', 'New slot must be a valid future time.');
  }

  const newEnd = new Date(
    newStart.getTime() + appt.doctor.slotDurationMinutes * 60 * 1000
  );
  const newServiceDate = formatServiceDate(
    newStart,
    appt.doctor.clinic.timezone || 'Asia/Kolkata'
  );
  const newSlotKey = `${appt.doctorId}_${newStart.toISOString()}`;

  const updated = await prisma.$transaction(
    async (tx) => {
      const clash = await tx.appointment.findFirst({
        where: {
          id: { not: appt.id },
          doctorId: appt.doctorId,
          status: { in: ACTIVE_STATUSES },
          scheduledStart: { lt: newEnd },
          scheduledEnd: { gt: newStart },
        },
      });
      if (clash) {
        throw new AppError(409, 'SLOT_ALREADY_BOOKED', 'Selected reschedule slot is unavailable.');
      }

      const res = await tx.appointment.update({
        where: { id: appt.id },
        data: {
          serviceDate: newServiceDate,
          scheduledStart: newStart,
          scheduledEnd: newEnd,
          estimatedStartAt: newStart,
          delayMinutes: 0,
          delayReasonLabel: null,
          patientDelayChoice: 'PENDING_CHOICE',
          activeSlotKey: newSlotKey,
          status: 'CONFIRMED',
          statusHistory: {
            create: {
              fromStatus: appt.status,
              toStatus: 'CONFIRMED',
              changedById: actor.id,
              note: note?.trim() || `Rescheduled to ${newStart.toISOString()}`,
            },
          },
        },
        include: { queueToken: true },
      });

      await enqueueOutboxEvent(tx, 'QUEUE_UPDATED', appt.doctorId, {
        action: 'APPOINTMENT_RESCHEDULED',
        appointmentId: appt.id,
        doctorId: appt.doctorId,
        patientId: appt.patientId,
        newServiceDate,
        newScheduledStart: newStart.toISOString(),
      });

      return res;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );

  await Promise.all([
    cacheDelPrefix(`slots:${appt.doctorId}:${appt.serviceDate}`),
    cacheDelPrefix(`slots:${appt.doctorId}:${newServiceDate}`),
    cacheDelPrefix(`queue:${appt.doctorId}:${appt.serviceDate}`),
    cacheDelPrefix(`queue:${appt.doctorId}:${newServiceDate}`),
  ]);

  const { refreshAndBroadcastQueue } = await import('../queue/queue.service');
  await refreshAndBroadcastQueue(appt.doctorId, appt.serviceDate);
  if (newServiceDate !== appt.serviceDate) {
    await refreshAndBroadcastQueue(appt.doctorId, newServiceDate);
  }

  await recordAuditEvent({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'APPOINTMENT_RESCHEDULED',
    entityType: 'Appointment',
    entityId: appt.id,
    summary: `Rescheduled appointment ${appt.id} to ${newServiceDate}`,
    ipAddress,
  });

  return updated;
}
