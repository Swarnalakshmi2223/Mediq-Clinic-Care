import { prisma } from '../config/prisma';
import { logger } from '../config/logger';
import { dispatchNotification } from '../services/notification.service';
import { processOutboxBatch } from '../services/outbox.service';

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
      dispatched += 1;
    }
  }

  return dispatched;
}

export function startBackgroundSchedulers() {
  const timer = setInterval(async () => {
    try {
      await processOutboxBatch(20);
      await runDueMedicineReminders();
    } catch (err) {
      logger.warn({ err }, 'Background scheduler tick error');
    }
  }, 60 * 1000);

  timer.unref();
  return () => clearInterval(timer);
}
