import crypto from 'crypto';
import { prisma } from '../../config/prisma';
import { isMongoConnected } from '../../config/mongo';
import { MedicineDoseLog } from '../../models/mongo';
import { AppError } from '../../utils/errors';
import { AuthenticatedUser } from '../../middleware/auth.middleware';
import { enqueueOutboxEvent } from '../../services/outbox.service';
import { recordAuditEvent } from '../../services/audit.service';
import { dispatchNotification } from '../../services/notification.service';

export interface CreatePrescriptionItemInput {
  medicineName: string;
  dosage: string;
  route?: string;
  frequencyPerDay: number;
  timingLabels: string[];
  durationDays: number;
  instructions?: string;
  remainingStockDays?: number;
}

export interface CreatePrescriptionInput {
  consultationId: string;
  instructions?: string;
  finalize?: boolean;
  items: CreatePrescriptionItemInput[];
}

export async function createPrescription(
  actor: AuthenticatedUser,
  input: CreatePrescriptionInput,
  ipAddress?: string
) {
  if (!actor.doctorId) {
    throw new AppError(403, 'FORBIDDEN', 'Only doctors can create prescriptions.');
  }

  const consultation = await prisma.consultation.findUnique({
    where: { id: input.consultationId },
    include: {
      patient: { include: { user: { select: { id: true, fullName: true, timezone: true } } } },
    },
  });

  if (!consultation) {
    throw new AppError(404, 'CONSULTATION_NOT_FOUND', 'Consultation not found.');
  }

  if (consultation.doctorId !== actor.doctorId) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'You can only create prescriptions for your own consultations.'
    );
  }

  const now = new Date();
  const code = `RX-${now.getUTCFullYear()}-${crypto.randomInt(1000, 9999)}`;
  const finalize = input.finalize ?? true;
  const tz = consultation.patient.user.timezone || 'Asia/Kolkata';

  const prescription = await prisma.$transaction(async (tx) => {
    const rx = await tx.prescription.create({
      data: {
        consultationId: consultation.id,
        doctorId: actor.doctorId!,
        patientId: consultation.patientId,
        code,
        instructions: input.instructions?.trim(),
        isFinalized: finalize,
        finalizedAt: finalize ? now : null,
      },
    });

    for (const item of input.items) {
      const startDate = now;
      const endDate = new Date(now.getTime() + item.durationDays * 24 * 60 * 60 * 1000);

      const rxItem = await tx.prescriptionItem.create({
        data: {
          prescriptionId: rx.id,
          medicineName: item.medicineName.trim(),
          dosage: item.dosage.trim(),
          route: item.route?.trim() || 'Oral',
          frequencyPerDay: item.frequencyPerDay,
          timingLabels: JSON.stringify(item.timingLabels),
          durationDays: item.durationDays,
          instructions: item.instructions?.trim(),
          startDate,
          endDate,
          remainingStockDays: item.remainingStockDays ?? item.durationDays,
        },
      });

      for (const timeLabel of item.timingLabels) {
        await tx.medicineSchedule.create({
          data: {
            prescriptionItemId: rxItem.id,
            patientId: consultation.patientId,
            medicineName: item.medicineName.trim(),
            dosage: item.dosage.trim(),
            scheduledTimeLocal: timeLabel,
            timezone: tz,
            instructions: item.instructions?.trim(),
            startDate,
            endDate,
            isActive: true,
          },
        });
      }
    }

    await enqueueOutboxEvent(tx, 'PRESCRIPTION_CREATED', rx.id, {
      prescriptionId: rx.id,
      patientId: consultation.patientId,
      doctorId: actor.doctorId,
      code,
    });

    return tx.prescription.findUniqueOrThrow({
      where: { id: rx.id },
      include: {
        items: { include: { medicineSchedules: true } },
        doctor: { include: { user: { select: { fullName: true } } } },
        patient: { include: { user: { select: { fullName: true } } } },
      },
    });
  });

  await dispatchNotification({
    userId: consultation.patient.userId,
    role: 'PATIENT',
    category: 'MEDICINE',
    title: `New Digital Prescription (${prescription.code})`,
    body: `Your doctor added ${input.items.length} medicine(s) and set up your daily reminder schedule. Reminders support adherence and do not replace medical advice.`,
    dedupeKey: `rx_${prescription.id}`,
  });

  await recordAuditEvent({
    actorUserId: actor.id,
    actorRole: actor.role,
    action: 'PRESCRIPTION_CREATED',
    entityType: 'Prescription',
    entityId: prescription.id,
    summary: `Created prescription ${prescription.code} (${input.items.length} items)`,
    ipAddress,
  });

  return prescription;
}

export async function listPrescriptionsForActor(actor: AuthenticatedUser) {
  const where =
    actor.role === 'PATIENT'
      ? { patientId: actor.patientId }
      : actor.role === 'DOCTOR'
        ? { doctorId: actor.doctorId }
        : {};

  return prisma.prescription.findMany({
    where,
    include: {
      items: true,
      doctor: { select: { id: true, specialty: true, user: { select: { fullName: true } } } },
      patient: { select: { id: true, mrn: true, user: { select: { fullName: true } } } },
    },
    orderBy: { createdAt: 'desc' },
  });
}

export async function getPrescriptionById(actor: AuthenticatedUser, prescriptionId: string) {
  const rx = await prisma.prescription.findUnique({
    where: { id: prescriptionId },
    include: {
      items: { include: { medicineSchedules: true } },
      doctor: { select: { id: true, specialty: true, user: { select: { fullName: true } } } },
      patient: { select: { id: true, mrn: true, user: { select: { fullName: true } } } },
    },
  });

  if (!rx) {
    throw new AppError(404, 'PRESCRIPTION_NOT_FOUND', 'Prescription not found.');
  }

  if (actor.role === 'PATIENT' && rx.patientId !== actor.patientId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only view your own prescriptions.');
  }
  if (actor.role === 'DOCTOR' && rx.doctorId !== actor.doctorId) {
    throw new AppError(403, 'FORBIDDEN', 'You can only view prescriptions you issued.');
  }

  return rx;
}

const inMemoryDoseLogs = new Map<
  string,
  {
    medicineScheduleId: string;
    patientId: string;
    medicineName: string;
    dosage: string;
    scheduledForDate: string;
    scheduledTimeLocal: string;
    status: 'TAKEN' | 'MISSED' | 'SKIPPED';
    note?: string;
    recordedAt: string;
  }
>();

export async function getMedicineSchedulesForPatient(
  actor: AuthenticatedUser,
  dateStr?: string
) {
  if (!actor.patientId) {
    throw new AppError(403, 'FORBIDDEN', 'Only patients can view personal medicine schedules.');
  }

  const targetDate = dateStr || new Date().toISOString().slice(0, 10);

  const schedules = await prisma.medicineSchedule.findMany({
    where: {
      patientId: actor.patientId,
      isActive: true,
    },
    include: {
      prescriptionItem: {
        select: {
          remainingStockDays: true,
          route: true,
          prescription: { select: { code: true } },
        },
      },
    },
    orderBy: { scheduledTimeLocal: 'asc' },
  });

  let logs: Array<{
    medicineScheduleId: string;
    scheduledForDate: string;
    status: string;
    note?: string;
    recordedAt: string | Date;
  }> = [];

  if (isMongoConnected()) {
    logs = await MedicineDoseLog.find({
      patientId: actor.patientId,
      scheduledForDate: targetDate,
    }).lean<
      Array<{
        medicineScheduleId: string;
        scheduledForDate: string;
        status: string;
        note?: string;
        recordedAt: string | Date;
      }>
    >();
  } else {
    logs = Array.from(inMemoryDoseLogs.values()).filter(
      (l) => l.patientId === actor.patientId && l.scheduledForDate === targetDate
    );
  }

  const logBySchedule = new Map(logs.map((l) => [l.medicineScheduleId, l]));

  return {
    date: targetDate,
    disclaimer:
      'Medicine reminders help support adherence and do not replace professional medical advice.',
    schedules: schedules.map((s) => ({
      ...s,
      todayLog: logBySchedule.get(s.id) ?? null,
    })),
  };
}

export async function recordMedicineDose(
  actor: AuthenticatedUser,
  input: {
    medicineScheduleId: string;
    scheduledForDate: string;
    status: 'TAKEN' | 'MISSED' | 'SKIPPED';
    note?: string;
  }
) {
  if (!actor.patientId) {
    throw new AppError(403, 'FORBIDDEN', 'Only patients can log medicine doses.');
  }

  const schedule = await prisma.medicineSchedule.findUnique({
    where: { id: input.medicineScheduleId },
  });

  if (!schedule || schedule.patientId !== actor.patientId) {
    throw new AppError(404, 'SCHEDULE_NOT_FOUND', 'Medicine schedule not found.');
  }

  const key = `${schedule.id}_${input.scheduledForDate}`;
  const payload = {
    medicineScheduleId: schedule.id,
    patientId: actor.patientId,
    medicineName: schedule.medicineName,
    dosage: schedule.dosage,
    scheduledForDate: input.scheduledForDate,
    scheduledTimeLocal: schedule.scheduledTimeLocal,
    status: input.status,
    note: input.note?.trim(),
    recordedAt: new Date(),
  };

  if (isMongoConnected()) {
    const saved = await MedicineDoseLog.findOneAndUpdate(
      { medicineScheduleId: schedule.id, scheduledForDate: input.scheduledForDate },
      { $set: payload },
      { upsert: true, new: true }
    );
    return saved;
  }

  inMemoryDoseLogs.set(key, {
    ...payload,
    recordedAt: payload.recordedAt.toISOString(),
  });
  return inMemoryDoseLogs.get(key);
}
