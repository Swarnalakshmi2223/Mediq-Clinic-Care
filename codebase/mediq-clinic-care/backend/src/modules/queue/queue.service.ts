import { AppointmentStatus, DoctorAvailabilityStatus, Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { cacheDelPrefix, cacheGet, cacheSet } from '../../config/redis';
import { AppError } from '../../utils/errors';
import { AuthenticatedUser } from '../../middleware/auth.middleware';
import { assertAppointmentTransition, formatServiceDate } from '../appointments/appointments.service';
import { enqueueOutboxEvent } from '../../services/outbox.service';
import { recordAuditEvent } from '../../services/audit.service';
import { dispatchNotification } from '../../services/notification.service';
import { getIO } from '../../serverAccessor';

export interface QueueSnapshotItem {
  appointmentId: string;
  tokenCode: string;
  sequenceNumber: number;
  status: AppointmentStatus;
  patientId: string;
  patientName: string;
  patientMrn: string;
  scheduledStart: string;
  estimatedStartAt: string | null;
  delayMinutes: number;
  delayReasonLabel: string | null;
  patientsAhead: number;
  estimatedWaitMinutes: number;
  visitReason: string;
}

export interface DoctorQueueSnapshot {
  doctorId: string;
  doctorName: string;
  specialty: string;
  roomNumber: string;
  clinicId: string;
  queueDate: string;
  availabilityStatus: DoctorAvailabilityStatus;
  expectedReturnAt: string | null;
  currentBreakNote: string | null;
  currentServingToken: string | null;
  rollingAvgConsultMinutes: number;
  waitingCount: number;
  completedCount: number;
  estimateDisclaimer: string;
  items: QueueSnapshotItem[];
}

export function calculateEstimatedWaitMinutes(params: {
  patientsAhead: number;
  avgConsultMinutes: number;
  availabilityStatus: DoctorAvailabilityStatus;
  expectedReturnAt: Date | null;
  now?: Date;
}): number {
  const now = params.now ?? new Date();
  let breakRemainingMin = 0;

  if (
    (params.availabilityStatus === 'ON_BREAK' ||
      params.availabilityStatus === 'UNAVAILABLE') &&
    params.expectedReturnAt &&
    params.expectedReturnAt.getTime() > now.getTime()
  ) {
    breakRemainingMin = Math.ceil(
      (params.expectedReturnAt.getTime() - now.getTime()) / 60000
    );
  }

  return Math.max(0, params.patientsAhead) * params.avgConsultMinutes + breakRemainingMin;
}

async function recalculateQueueEstimates(
  tx: Prisma.TransactionClient,
  doctorId: string,
  serviceDate: string,
  now: Date,
  avgConsultMinutes: number
): Promise<void> {
  const appointments = await tx.appointment.findMany({
    where: {
      doctorId,
      serviceDate,
      status: { in: ['CONFIRMED', 'CHECKED_IN', 'WAITING', 'RESCHEDULE_REQUESTED'] },
    },
    include: { queueToken: true },
    orderBy: [{ queueToken: { sequenceNumber: 'asc' } }, { scheduledStart: 'asc' }],
  });

  let cursor = now.getTime();

  for (const appointment of appointments) {
    const isWaiting = appointment.status === 'CHECKED_IN' || appointment.status === 'WAITING';
    const scheduledStart = appointment.scheduledStart.getTime();
    const estimatedStart = isWaiting
      ? Math.max(cursor, now.getTime())
      : Math.max(cursor, scheduledStart);
    const delayMinutes = Math.max(0, Math.round((estimatedStart - scheduledStart) / 60000));

    await tx.appointment.update({
      where: { id: appointment.id },
      data: {
        estimatedStartAt: new Date(estimatedStart),
        delayMinutes,
        delayReasonLabel: delayMinutes > 0 ? 'Queue estimate' : null,
      },
    });

    cursor = estimatedStart + avgConsultMinutes * 60000;
  }
}

export async function getDoctorQueueSnapshot(
  doctorId: string,
  dateStr?: string,
  actor?: AuthenticatedUser
): Promise<DoctorQueueSnapshot> {
  const doctor = await prisma.doctorProfile.findUnique({
    where: { id: doctorId },
    include: {
      user: { select: { fullName: true } },
      clinic: { select: { id: true, timezone: true } },
    },
  });

  if (!doctor) {
    throw new AppError(404, 'DOCTOR_NOT_FOUND', 'Doctor not found.');
  }

  const queueDate =
    dateStr || formatServiceDate(new Date(), doctor.clinic.timezone || 'Asia/Kolkata');

  const cacheKey = `queue:${doctorId}:${queueDate}`;
  let baseSnapshot: DoctorQueueSnapshot | null = null;
  const cached = await cacheGet(cacheKey);
  if (cached) {
    baseSnapshot = JSON.parse(cached) as DoctorQueueSnapshot;
  }

  if (!baseSnapshot) {
    const [queueState, appointments] = await Promise.all([
      prisma.queueState.findUnique({
        where: { doctorId_queueDate: { doctorId, queueDate } },
      }),
      prisma.appointment.findMany({
        where: {
          doctorId,
          serviceDate: queueDate,
          status: {
            in: ['CONFIRMED', 'CHECKED_IN', 'WAITING', 'IN_CONSULTATION', 'COMPLETED', 'RESCHEDULE_REQUESTED'],
          },
        },
        include: {
          patient: { include: { user: { select: { fullName: true } } } },
          queueToken: true,
        },
        orderBy: [{ queueToken: { sequenceNumber: 'asc' } }, { scheduledStart: 'asc' }],
      }),
    ]);

    const rollingAvg = queueState?.rollingAvgConsultMin || doctor.avgConsultMinutes;
    const inConsult = appointments.find((a) => a.status === 'IN_CONSULTATION');
    const waitingList = appointments.filter((a) =>
      ['CHECKED_IN', 'WAITING'].includes(a.status)
    );
    const completedCount = appointments.filter((a) => a.status === 'COMPLETED').length;

    const now = new Date();
    let waitingIndex = 0;

    const items: QueueSnapshotItem[] = appointments
      .filter((a) => a.status !== 'COMPLETED')
      .map((a) => {
        const isWaiting = ['CHECKED_IN', 'WAITING'].includes(a.status);
        const ahead = isWaiting
          ? waitingIndex + (inConsult ? 1 : 0)
          : waitingList.length + (inConsult ? 1 : 0);

        if (isWaiting) waitingIndex += 1;

        const estWait =
          a.status === 'IN_CONSULTATION'
            ? 0
            : calculateEstimatedWaitMinutes({
                patientsAhead: ahead,
                avgConsultMinutes: rollingAvg,
                availabilityStatus: doctor.availabilityStatus,
                expectedReturnAt: doctor.expectedReturnAt,
                now,
              });

        return {
          appointmentId: a.id,
          tokenCode: a.queueToken?.tokenCode ?? '—',
          sequenceNumber: a.queueToken?.sequenceNumber ?? 999,
          status: a.status,
          patientId: a.patientId,
          patientName: a.patient.user.fullName,
          patientMrn: a.patient.mrn,
          scheduledStart: a.scheduledStart.toISOString(),
          estimatedStartAt: a.estimatedStartAt ? a.estimatedStartAt.toISOString() : null,
          delayMinutes: a.delayMinutes,
          delayReasonLabel: a.delayReasonLabel,
          patientsAhead: a.status === 'IN_CONSULTATION' ? 0 : ahead,
          estimatedWaitMinutes: estWait,
          visitReason: a.visitReason,
        };
      });

    baseSnapshot = {
      doctorId: doctor.id,
      doctorName: doctor.user.fullName,
      specialty: doctor.specialty,
      roomNumber: doctor.roomNumber,
      clinicId: doctor.clinicId,
      queueDate,
      availabilityStatus: doctor.availabilityStatus,
      expectedReturnAt: doctor.expectedReturnAt ? doctor.expectedReturnAt.toISOString() : null,
      currentBreakNote: doctor.currentBreakNote,
      currentServingToken:
        inConsult?.queueToken?.tokenCode ?? queueState?.currentTokenCode ?? null,
      rollingAvgConsultMinutes: rollingAvg,
      waitingCount: waitingList.length,
      completedCount,
      estimateDisclaimer:
        'Waiting times are live estimates based on current consultation pace and may change.',
      items,
    };

    await cacheSet(cacheKey, JSON.stringify(baseSnapshot), 15);
  }

  // Privacy filter: Patients only see their own details, never other patients' names/reasons
  if (actor?.role === 'PATIENT') {
    return {
      ...baseSnapshot,
      items: baseSnapshot.items.map((item) =>
        item.patientId === actor.patientId
          ? item
          : {
              ...item,
              patientName: 'Other Patient',
              patientMrn: 'REDACTED',
              visitReason: 'Private',
            }
      ),
    };
  }

  return baseSnapshot;
}

export async function refreshAndBroadcastQueue(
  doctorId: string,
  serviceDate: string
): Promise<void> {
  if (!getIO()) return;
  try {
    await cacheDelPrefix(`queue:${doctorId}:${serviceDate}`);
    const snapshot = await getDoctorQueueSnapshot(doctorId, serviceDate);
    broadcastQueueSnapshot(snapshot);
  } catch {
    // Non-fatal if snapshot query fails during background refresh
  }
}

function broadcastQueueSnapshot(snapshot: DoctorQueueSnapshot) {
  const io = getIO();
  if (!io) return;
  io.to(`doctor:${snapshot.doctorId}`).emit('queue:updated', snapshot);
  io.to(`clinic:${snapshot.clinicId}`).emit('queue:updated', snapshot);
  for (const item of snapshot.items) {
    io.to(`patient:${item.patientId}`).emit('queue:updated', {
      doctorId: snapshot.doctorId,
      doctorName: snapshot.doctorName,
      availabilityStatus: snapshot.availabilityStatus,
      expectedReturnAt: snapshot.expectedReturnAt,
      currentServingToken: snapshot.currentServingToken,
      myEntry: item,
      estimateDisclaimer: snapshot.estimateDisclaimer,
    });
  }
}

export async function checkInAppointment(
  actor: AuthenticatedUser,
  appointmentId: string,
  ipAddress?: string
) {
  const appt = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: { queueToken: true, patient: true },
  });
  if (!appt) {
    throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment not found.');
  }

  assertAppointmentTransition(appt.status, 'WAITING');

  const updated = await prisma.$transaction(async (tx) => {
    const res = await tx.appointment.update({
      where: { id: appt.id },
      data: {
        status: 'WAITING',
        checkedInAt: appt.checkedInAt ?? new Date(),
        statusHistory: {
          create: {
            fromStatus: appt.status,
            toStatus: 'WAITING',
            changedById: actor.id,
            note: 'Checked in by clinic staff',
          },
        },
        ...(appt.queueToken
          ? { queueToken: { update: { status: 'WAITING' } } }
          : {}),
      },
      include: { queueToken: true },
    });

    await enqueueOutboxEvent(tx, 'QUEUE_UPDATED', appt.id, {
      action: 'CHECKED_IN',
      appointmentId: appt.id,
      doctorId: appt.doctorId,
      patientId: appt.patientId,
      tokenCode: appt.queueToken?.tokenCode,
    });

    return res;
  });

  await cacheDelPrefix(`queue:${appt.doctorId}:${appt.serviceDate}`);
  const snapshot = await getDoctorQueueSnapshot(appt.doctorId, appt.serviceDate);
  broadcastQueueSnapshot(snapshot);

  await recordAuditEvent({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'APPOINTMENT_CHECKED_IN',
    entityType: 'Appointment',
    entityId: appt.id,
    summary: `Checked in token ${appt.queueToken?.tokenCode ?? appt.id}`,
    ipAddress,
  });

  return { appointment: updated, snapshot };
}

export async function startConsultation(
  actor: AuthenticatedUser,
  appointmentId: string,
  ipAddress?: string
) {
  const appt = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: { queueToken: true, patient: { include: { user: true } } },
  });
  if (!appt) {
    throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment not found.');
  }
  if (actor.role === 'DOCTOR' && appt.doctorId !== actor.doctorId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only call patients in your own queue.');
  }

  if (!['CHECKED_IN', 'WAITING'].includes(appt.status)) {
    throw new AppError(
      400,
      'INVALID_STATUS_TRANSITION',
      'Patient must be checked in / waiting before starting consultation.'
    );
  }

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const res = await tx.appointment.update({
      where: { id: appt.id },
      data: {
        status: 'IN_CONSULTATION',
        startedAt: now,
        statusHistory: {
          create: {
            fromStatus: appt.status,
            toStatus: 'IN_CONSULTATION',
            changedById: actor.id,
            note: 'Consultation started by doctor',
          },
        },
        ...(appt.queueToken
          ? { queueToken: { update: { status: 'IN_CONSULTATION', calledAt: now } } }
          : {}),
      },
      include: { queueToken: true, consultation: true },
    });

    const consultation = await tx.consultation.upsert({
      where: { appointmentId: appt.id },
      update: {},
      create: {
        appointmentId: appt.id,
        doctorId: appt.doctorId,
        patientId: appt.patientId,
        chiefComplaint: appt.visitReason,
        startedAt: now,
      },
    });

    await tx.queueState.upsert({
      where: {
        doctorId_queueDate: { doctorId: appt.doctorId, queueDate: appt.serviceDate },
      },
      update: { currentTokenCode: appt.queueToken?.tokenCode ?? null },
      create: {
        clinicId: appt.clinicId,
        doctorId: appt.doctorId,
        queueDate: appt.serviceDate,
        currentTokenCode: appt.queueToken?.tokenCode ?? null,
      },
    });

    await enqueueOutboxEvent(tx, 'QUEUE_UPDATED', appt.id, {
      action: 'TOKEN_CALLED',
      appointmentId: appt.id,
      doctorId: appt.doctorId,
      patientId: appt.patientId,
      tokenCode: appt.queueToken?.tokenCode,
    });

    return { ...res, consultation };
  });

  await cacheDelPrefix(`queue:${appt.doctorId}:${appt.serviceDate}`);
  const snapshot = await getDoctorQueueSnapshot(appt.doctorId, appt.serviceDate);
  broadcastQueueSnapshot(snapshot);

  await dispatchNotification({
    userId: appt.patient.userId,
    role: 'PATIENT',
    category: 'QUEUE',
    title: `Your turn now — Token ${appt.queueToken?.tokenCode ?? ''}`,
    body: 'Please proceed to the consultation room now.',
    dedupeKey: `called_${appt.id}`,
  });

  // Also notify the next waiting patient ("1 patient ahead" / next up)
  const nextUp = snapshot.items.find((i) => i.status === 'WAITING' && i.patientsAhead <= 1);
  if (nextUp) {
    const nextPat = await prisma.patientProfile.findUnique({
      where: { id: nextUp.patientId },
      select: { userId: true },
    });
    if (nextPat) {
      await dispatchNotification({
        userId: nextPat.userId,
        role: 'PATIENT',
        category: 'QUEUE',
        title: `Your turn is near — Token ${nextUp.tokenCode}`,
        body: `There is ${nextUp.patientsAhead} patient ahead of you. Estimated wait: ~${nextUp.estimatedWaitMinutes} min.`,
        dedupeKey: `near_${nextUp.appointmentId}`,
      });
    }
  }

  await recordAuditEvent({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'CONSULTATION_STARTED',
    entityType: 'Appointment',
    entityId: appt.id,
    summary: `Started consultation for token ${appt.queueToken?.tokenCode ?? appt.id}`,
    ipAddress,
  });

  return { appointment: updated, snapshot };
}

export async function completeConsultation(
  actor: AuthenticatedUser,
  appointmentId: string,
  notes?: { clinicalNotes?: string; assessment?: string; vitalsJson?: string },
  ipAddress?: string
) {
  const appt = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: { queueToken: true, doctor: true },
  });
  if (!appt) {
    throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment not found.');
  }
  if (actor.role === 'DOCTOR' && appt.doctorId !== actor.doctorId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only complete your own consultations.');
  }

  assertAppointmentTransition(appt.status, 'COMPLETED');

  const now = new Date();
  const actualDurationMin = appt.startedAt
    ? Math.max(5, Math.min(60, Math.round((now.getTime() - appt.startedAt.getTime()) / 60000)))
    : appt.doctor.avgConsultMinutes;

  const updated = await prisma.$transaction(async (tx) => {
    const res = await tx.appointment.update({
      where: { id: appt.id },
      data: {
        status: 'COMPLETED',
        activeSlotKey: null,
        completedAt: now,
        statusHistory: {
          create: {
            fromStatus: appt.status,
            toStatus: 'COMPLETED',
            changedById: actor.id,
            note: 'Consultation completed',
          },
        },
        ...(appt.queueToken
          ? { queueToken: { update: { status: 'COMPLETED', completedAt: now } } }
          : {}),
      },
      include: { queueToken: true },
    });

    await tx.consultation.upsert({
      where: { appointmentId: appt.id },
      update: {
        completedAt: now,
        ...(notes?.clinicalNotes !== undefined ? { clinicalNotes: notes.clinicalNotes } : {}),
        ...(notes?.assessment !== undefined ? { assessment: notes.assessment } : {}),
        ...(notes?.vitalsJson !== undefined ? { vitalsJson: notes.vitalsJson } : {}),
      },
      create: {
        appointmentId: appt.id,
        doctorId: appt.doctorId,
        patientId: appt.patientId,
        chiefComplaint: appt.visitReason,
        clinicalNotes: notes?.clinicalNotes,
        assessment: notes?.assessment,
        vitalsJson: notes?.vitalsJson,
        startedAt: appt.startedAt ?? now,
        completedAt: now,
      },
    });

    const newRollingAvg = Math.round(
      appt.doctor.avgConsultMinutes * 0.7 + actualDurationMin * 0.3
    );

    await tx.queueState.upsert({
      where: {
        doctorId_queueDate: { doctorId: appt.doctorId, queueDate: appt.serviceDate },
      },
      update: {
        currentTokenCode: null,
        rollingAvgConsultMin: newRollingAvg,
      },
      create: {
        clinicId: appt.clinicId,
        doctorId: appt.doctorId,
        queueDate: appt.serviceDate,
        rollingAvgConsultMin: newRollingAvg,
      },
    });

    // An early completion moves the remaining waiting patients forward. Persist
    // the new estimates so appointment cards and queue notifications agree with
    // the live queue snapshot.
    await recalculateQueueEstimates(
      tx,
      appt.doctorId,
      appt.serviceDate,
      now,
      newRollingAvg
    );

    await enqueueOutboxEvent(tx, 'QUEUE_UPDATED', appt.doctorId, {
      action: 'CONSULTATION_COMPLETED',
      doctorId: appt.doctorId,
      serviceDate: appt.serviceDate,
      completedAppointmentId: appt.id,
    });

    return res;
  });

  await cacheDelPrefix(`queue:${appt.doctorId}:${appt.serviceDate}`);
  const snapshot = await getDoctorQueueSnapshot(appt.doctorId, appt.serviceDate);
  broadcastQueueSnapshot(snapshot);

  await recordAuditEvent({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'CONSULTATION_COMPLETED',
    entityType: 'Appointment',
    entityId: appt.id,
    summary: `Completed consultation for token ${appt.queueToken?.tokenCode ?? appt.id}`,
    ipAddress,
  });

  return { appointment: updated, snapshot };
}

export async function markNoShow(
  actor: AuthenticatedUser,
  appointmentId: string,
  ipAddress?: string
) {
  const appt = await prisma.appointment.findUnique({
    where: { id: appointmentId },
    include: { queueToken: true },
  });
  if (!appt) {
    throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment not found.');
  }

  assertAppointmentTransition(appt.status, 'NO_SHOW');

  const updated = await prisma.$transaction(async (tx) => {
    const res = await tx.appointment.update({
      where: { id: appt.id },
      data: {
        status: 'NO_SHOW',
        activeSlotKey: null,
        statusHistory: {
          create: {
            fromStatus: appt.status,
            toStatus: 'NO_SHOW',
            changedById: actor.id,
            note: 'Marked as no-show by clinic staff',
          },
        },
        ...(appt.queueToken ? { queueToken: { update: { status: 'SKIPPED' } } } : {}),
      },
    });

    await enqueueOutboxEvent(tx, 'QUEUE_UPDATED', appt.doctorId, {
      action: 'NO_SHOW',
      doctorId: appt.doctorId,
      serviceDate: appt.serviceDate,
      noShowAppointmentId: appt.id,
    });

    return res;
  });

  await cacheDelPrefix(`queue:${appt.doctorId}:${appt.serviceDate}`);
  await cacheDelPrefix(`slots:${appt.doctorId}:${appt.serviceDate}`);
  const snapshot = await getDoctorQueueSnapshot(appt.doctorId, appt.serviceDate);
  broadcastQueueSnapshot(snapshot);

  await recordAuditEvent({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'APPOINTMENT_NO_SHOW',
    entityType: 'Appointment',
    entityId: appt.id,
    summary: `Marked token ${appt.queueToken?.tokenCode ?? appt.id} as NO_SHOW`,
    ipAddress,
  });

  return { appointment: updated, snapshot };
}
