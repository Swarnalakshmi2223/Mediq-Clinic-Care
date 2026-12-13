import { Router } from 'express';
import { prisma } from '../../config/prisma';
import { cacheGet, cacheSet } from '../../config/redis';
import { asyncHandler, AppError } from '../../utils/errors';

export const doctorsRouter = Router();

const ACTIVE_APPOINTMENT_STATUSES = [
  'PENDING',
  'CONFIRMED',
  'CHECKED_IN',
  'WAITING',
  'IN_CONSULTATION',
  'RESCHEDULE_REQUESTED',
] as const;

function parseTimeOnDate(dateStr: string, hhmm: string): Date {
  // Clinic default timezone Asia/Kolkata (+05:30)
  return new Date(`${dateStr}T${hhmm}:00+05:30`);
}

function getDayOfWeekFromDateStr(dateStr: string): number {
  const dt = new Date(`${dateStr}T12:00:00+05:30`);
  return dt.getUTCDay();
}

doctorsRouter.get(
  '/departments',
  asyncHandler(async (_req, res) => {
    const departments = await prisma.department.findMany({
      where: { isActive: true },
      include: {
        clinic: { select: { id: true, name: true, timezone: true } },
        _count: { select: { doctors: true } },
      },
      orderBy: { name: 'asc' },
    });
    res.json({ departments });
  })
);

doctorsRouter.get(
  '/doctors',
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const departmentId =
      typeof req.query.departmentId === 'string' ? req.query.departmentId.trim() : '';
    const specialty =
      typeof req.query.specialty === 'string' ? req.query.specialty.trim() : '';
    const date = typeof req.query.date === 'string' ? req.query.date.trim() : '';

    const dayOfWeek = date ? getDayOfWeekFromDateStr(date) : undefined;

    const doctors = await prisma.doctorProfile.findMany({
      where: {
        user: {
          isActive: true,
          ...(q
            ? {
                fullName: { contains: q, mode: 'insensitive' },
              }
            : {}),
        },
        ...(specialty ? { specialty: { contains: specialty, mode: 'insensitive' } } : {}),
        ...(departmentId
          ? { departments: { some: { departmentId } } }
          : {}),
        ...(dayOfWeek !== undefined
          ? { schedules: { some: { dayOfWeek, isActive: true } } }
          : {}),
      },
      include: {
        user: { select: { id: true, fullName: true, email: true } },
        clinic: { select: { id: true, name: true, address: true, timezone: true } },
        departments: { include: { department: { select: { id: true, name: true, code: true } } } },
        schedules: { where: { isActive: true }, orderBy: { dayOfWeek: 'asc' } },
      },
      orderBy: { user: { fullName: 'asc' } },
    });

    // If search query matches specialty too when name didn't filter
    const filtered = q
      ? doctors.filter(
          (d) =>
            d.user.fullName.toLowerCase().includes(q.toLowerCase()) ||
            d.specialty.toLowerCase().includes(q.toLowerCase())
        )
      : doctors;

    res.json({ doctors: filtered });
  })
);

doctorsRouter.get(
  '/doctors/:doctorId',
  asyncHandler(async (req, res) => {
    const doctor = await prisma.doctorProfile.findUnique({
      where: { id: String(req.params.doctorId) },
      include: {
        user: { select: { id: true, fullName: true, isActive: true } },
        clinic: { select: { id: true, name: true, address: true, phone: true, timezone: true } },
        departments: { include: { department: true } },
        schedules: { where: { isActive: true }, orderBy: { dayOfWeek: 'asc' } },
        breakIntervals: {
          where: { isActive: true, endsAt: { gte: new Date() } },
          orderBy: { startsAt: 'asc' },
        },
      },
    });

    if (!doctor || !doctor.user?.isActive) {
      throw new AppError(404, 'DOCTOR_NOT_FOUND', 'Doctor profile not found.');
    }

    res.json({ doctor });
  })
);

doctorsRouter.get(
  '/appointment-slots',
  asyncHandler(async (req, res) => {
    const doctorId = typeof req.query.doctorId === 'string' ? req.query.doctorId : '';
    const date = typeof req.query.date === 'string' ? req.query.date : '';

    if (!doctorId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new AppError(
        400,
        'INVALID_SLOT_QUERY',
        'Both doctorId and date (YYYY-MM-DD) are required.'
      );
    }

    const cacheKey = `slots:${doctorId}:${date}`;
    const cached = await cacheGet(cacheKey);
    if (cached) {
      res.json(JSON.parse(cached));
      return;
    }

    const doctor = await prisma.doctorProfile.findUnique({
      where: { id: doctorId },
      include: {
        user: { select: { fullName: true, isActive: true } },
        clinic: { select: { timezone: true } },
        schedules: {
          where: { dayOfWeek: getDayOfWeekFromDateStr(date), isActive: true },
        },
      },
    });

    if (!doctor || !doctor.user.isActive) {
      throw new AppError(404, 'DOCTOR_NOT_FOUND', 'Doctor not found.');
    }

    const dayStart = parseTimeOnDate(date, '00:00');
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);

    const [bookedAppointments, breaks] = await Promise.all([
      prisma.appointment.findMany({
        where: {
          doctorId,
          serviceDate: date,
          status: { in: [...ACTIVE_APPOINTMENT_STATUSES, 'COMPLETED'] },
        },
        select: { scheduledStart: true, scheduledEnd: true },
      }),
      prisma.breakInterval.findMany({
        where: {
          doctorId,
          isActive: true,
          startsAt: { lt: dayEnd },
          endsAt: { gt: dayStart },
        },
      }),
    ]);

    const slots: Array<{
      startTimeIso: string;
      endTimeIso: string;
      label: string;
      available: boolean;
      unavailableReason?: string;
    }> = [];

    const now = new Date();
    for (const sched of doctor.schedules) {
      const durationMs = (sched.slotDuration || doctor.slotDurationMinutes) * 60 * 1000;
      let cursor = parseTimeOnDate(date, sched.startTime);
      const schedEnd = parseTimeOnDate(date, sched.endTime);

      while (cursor.getTime() + durationMs <= schedEnd.getTime()) {
        const slotEnd = new Date(cursor.getTime() + durationMs);
        const isPast = slotEnd.getTime() <= now.getTime();
        const isBooked = bookedAppointments.some(
          (a) =>
            a.scheduledStart.getTime() < slotEnd.getTime() &&
            a.scheduledEnd.getTime() > cursor.getTime()
        );
        const overlappingBreak = breaks.find(
          (b) =>
            b.startsAt.getTime() < slotEnd.getTime() && b.endsAt.getTime() > cursor.getTime()
        );

        let unavailableReason: string | undefined;
        if (isPast) unavailableReason = 'Past time';
        else if (isBooked) unavailableReason = 'Booked';
        else if (overlappingBreak) unavailableReason = `Doctor ${overlappingBreak.reason.toLowerCase().replace('_', ' ')}`;

        const formattedLabel = cursor.toLocaleTimeString('en-US', {
          hour: 'numeric',
          minute: '2-digit',
          hour12: true,
          timeZone: doctor.clinic.timezone || 'Asia/Kolkata',
        });

        slots.push({
          startTimeIso: cursor.toISOString(),
          endTimeIso: slotEnd.toISOString(),
          label: formattedLabel,
          available: !isPast && !isBooked && !overlappingBreak,
          unavailableReason,
        });

        cursor = slotEnd;
      }
    }

    const payload = {
      doctorId: doctor.id,
      doctorName: doctor.user.fullName,
      date,
      availabilityStatus: doctor.availabilityStatus,
      expectedReturnAt: doctor.expectedReturnAt,
      slots,
    };

    await cacheSet(cacheKey, JSON.stringify(payload), 20);
    res.json(payload);
  })
);
