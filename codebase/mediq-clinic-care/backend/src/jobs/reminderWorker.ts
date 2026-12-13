import { prisma } from '../config/prisma';
import { logger } from '../config/logger';
import { dispatchNotification } from '../services/notification.service';
import { processOutboxBatch, recordImmediateDomainEvent } from '../services/outbox.service';

export async function runDueMedicineReminders(now = new Date()): Promise<number> {
  const activeSchedules = await prisma.medicineSchedule.findMany({
    where: {
      isActive: true,
      startDate: { lte: now },
      endDate: { gte: now },
    },
    include: {
      patient: {
        include: {
          user: {
            select: {
              id: true,
              isActive: true,
              notifyMedReminders: true,
              timezone: true,
            },
          },
        },
      },
    },
  });

  let dispatched = 0;
  for (const sched of activeSchedules) {
    if (!sched.patient.user.isActive || !sched.patient.user.notifyMedReminders) continue;

    const tz = sched.timezone || sched.patient.user.timezone || 'Asia/Kolkata';
    const localTime = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(now);
    const localDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);

    if (localTime === sched.scheduledTimeLocal) {
      await dispatchNotification({
        userId: sched.patient.user.id,
        role: 'PATIENT',
        category: 'MEDICINE',
        title: `Medicine Reminder — ${sched.medicineName} (${sched.dosage})`,
        body: `Scheduled for ${sched.scheduledTimeLocal}. ${sched.instructions ?? ''} (Reminders do not replace medical advice.)`.trim(),
        dedupeKey: `med_${sched.id}_${localDate}_${sched.scheduledTimeLocal}`,
        metadata: {
          medicineScheduleId: sched.id,
          scheduledForDate: localDate,
        },
      });
      await recordImmediateDomainEvent('MEDICINE_REMINDER_DUE', sched.id, {
        medicineScheduleId: sched.id,
        patientId: sched.patientId,
        scheduledTimeLocal: sched.scheduledTimeLocal,
        scheduledForDate: localDate,
      });
      dispatched += 1;
    }
  }

  return dispatched;
}

export async function runRefillAlerts(now = new Date()): Promise<number> {
  const lowStockItems = await prisma.prescriptionItem.findMany({
    where: {
      endDate: { gte: now },
      remainingStockDays: { lte: 3 },
      prescription: { isFinalized: true },
    },
    include: {
      prescription: {
        include: {
          patient: {
            include: {
              user: {
                select: {
                  id: true,
                  isActive: true,
                  notifyMedReminders: true,
                  timezone: true,
                },
              },
            },
          },
        },
      },
    },
  });

  let dispatched = 0;
  for (const item of lowStockItems) {
    const patientUser = item.prescription.patient.user;
    if (!patientUser.isActive || !patientUser.notifyMedReminders) continue;

    const tz = patientUser.timezone || 'Asia/Kolkata';
    const localDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);

    const daysLeft = item.remainingStockDays ?? 0;
    await dispatchNotification({
      userId: patientUser.id,
      role: 'PATIENT',
      category: 'MEDICINE',
      title: `Refill Alert — ${item.medicineName} (${item.dosage})`,
      body: `About ${daysLeft} day${daysLeft === 1 ? '' : 's'} of stock remaining (Rx ${item.prescription.code}). Contact the clinic or your pharmacy to refill on time.`,
      dedupeKey: `refill_${item.id}_${localDate}`,
      metadata: {
        prescriptionItemId: item.id,
        remainingStockDays: daysLeft,
      },
    });
    dispatched += 1;
  }

  return dispatched;
}

export function startBackgroundSchedulers() {
  // Flush outbox quickly so Kafka domain events stay near real time
  const outboxTimer = setInterval(async () => {
    try {
      await processOutboxBatch(25);
    } catch (err) {
      logger.warn({ err }, 'Outbox background tick error');
    }
  }, 5 * 1000);
  outboxTimer.unref();

  const timer = setInterval(async () => {
    try {
      await runDueMedicineReminders();
      await runRefillAlerts();
    } catch (err) {
      logger.warn({ err }, 'Background scheduler tick error');
    }
  }, 60 * 1000);

  timer.unref();
  return () => {
    clearInterval(outboxTimer);
    clearInterval(timer);
  };
}
