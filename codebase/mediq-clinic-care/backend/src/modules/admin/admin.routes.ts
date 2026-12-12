import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { UserRole } from '@prisma/client';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';
import { prisma } from '../../config/prisma';
import { isMongoConnected } from '../../config/mongo';
import { AuditEventPayload } from '../../models/mongo';
import { AppError, asyncHandler } from '../../utils/errors';
import { formatServiceDate } from '../appointments/appointments.service';
import { recordAuditEvent } from '../../services/audit.service';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole('ADMIN'));

adminRouter.get(
  '/overview',
  asyncHandler(async (_req, res) => {
    const today = formatServiceDate(new Date());

    const [
      totalPatients,
      activeDoctors,
      clinicStaffCount,
      todayAppointments,
      delayedToday,
      departments,
      doctors,
      pendingOutbox,
    ] = await Promise.all([
      prisma.patientProfile.count(),
      prisma.doctorProfile.count({ where: { user: { isActive: true } } }),
      prisma.staffProfile.count({ where: { user: { isActive: true } } }),
      prisma.appointment.count({ where: { serviceDate: today } }),
      prisma.appointment.count({ where: { serviceDate: today, delayMinutes: { gt: 0 } } }),
      prisma.department.findMany({
        include: {
          _count: { select: { doctors: true, appointments: true } },
        },
      }),
      prisma.doctorProfile.findMany({
        include: {
          user: { select: { fullName: true, isActive: true } },
          _count: {
            select: {
              appointments: {
                where: { serviceDate: today, status: { in: ['CHECKED_IN', 'WAITING'] } },
              },
            },
          },
        },
      }),
      prisma.outboxEvent.count({ where: { status: { in: ['PENDING', 'FAILED'] } } }),
    ]);

    res.json({
      kpis: {
        totalPatients,
        activeDoctors,
        clinicStaffCount,
        todayAppointments,
        delayedToday,
        pendingOutbox,
      },
      departments,
      doctors,
    });
  })
);

adminRouter.get(
  '/users',
  asyncHandler(async (req, res) => {
    const role = typeof req.query.role === 'string' ? (req.query.role as UserRole) : undefined;
    const users = await prisma.user.findMany({
      where: role ? { role } : {},
      select: {
        id: true,
        email: true,
        phone: true,
        fullName: true,
        role: true,
        isActive: true,
        createdAt: true,
        patientProfile: {
          select: {
            id: true,
            mrn: true,
            gender: true,
            bloodGroup: true,
            allergies: true,
            emergencyContact: true,
          },
        },
        doctorProfile: {
          select: {
            id: true,
            specialty: true,
            licenseNumber: true,
            roomNumber: true,
            availabilityStatus: true,
            departments: {
              select: { department: { select: { id: true, name: true, code: true } } },
            },
          },
        },
        staffProfile: { select: { id: true, staffCode: true, deskName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ users });
  })
);

adminRouter.get(
  '/departments',
  asyncHandler(async (_req, res) => {
    const departments = await prisma.department.findMany({
      include: { _count: { select: { doctors: true, appointments: true } } },
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    });
    res.json({ departments });
  })
);

const createDoctorSchema = z.object({
  fullName: z.string().min(2),
  email: z.string().email(),
  phone: z.string().optional(),
  password: z.string().min(8),
  specialty: z.string().min(2),
  licenseNumber: z.string().min(3),
  roomNumber: z.string().min(2),
  departmentId: z.string().min(1),
  slotDurationMinutes: z.number().int().min(10).max(60).default(20),
});

adminRouter.post(
  '/doctors',
  asyncHandler(async (req, res) => {
    const input = createDoctorSchema.parse(req.body);
    const clinic = await prisma.clinic.findFirstOrThrow();
    const passwordHash = await bcrypt.hash(input.password, 12);

    const created = await prisma.user.create({
      data: {
        email: input.email.trim().toLowerCase(),
        phone: input.phone?.trim(),
        passwordHash,
        fullName: input.fullName.trim(),
        role: 'DOCTOR',
        doctorProfile: {
          create: {
            clinicId: clinic.id,
            licenseNumber: input.licenseNumber.trim(),
            specialty: input.specialty.trim(),
            roomNumber: input.roomNumber.trim(),
            slotDurationMinutes: input.slotDurationMinutes,
            avgConsultMinutes: input.slotDurationMinutes,
            departments: { create: [{ departmentId: input.departmentId }] },
            schedules: {
              create: [1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
                dayOfWeek,
                startTime: '09:00',
                endTime: '17:00',
                slotDuration: input.slotDurationMinutes,
              })),
            },
          },
        },
      },
      include: { doctorProfile: true },
    });

    await recordAuditEvent({
      actorUserId: req.user!.id,
      actorRole: req.user!.role,
      action: 'ADMIN_DOCTOR_CREATED',
      entityType: 'DoctorProfile',
      entityId: created.doctorProfile?.id ?? created.id,
      summary: `Admin added doctor ${created.fullName}`,
      ipAddress: req.ip,
    });

    res.status(201).json({ doctor: created });
  })
);

const createStaffSchema = z.object({
  fullName: z.string().min(2),
  email: z.string().email(),
  phone: z.string().optional(),
  password: z.string().min(8),
  staffCode: z.string().min(2),
  deskName: z.string().default('Front Desk & Lab'),
});

adminRouter.post(
  '/staff',
  asyncHandler(async (req, res) => {
    const input = createStaffSchema.parse(req.body);
    const clinic = await prisma.clinic.findFirstOrThrow();
    const passwordHash = await bcrypt.hash(input.password, 12);

    const created = await prisma.user.create({
      data: {
        email: input.email.trim().toLowerCase(),
        phone: input.phone?.trim(),
        passwordHash,
        fullName: input.fullName.trim(),
        role: 'CLINIC_STAFF',
        staffProfile: {
          create: {
            clinicId: clinic.id,
            staffCode: input.staffCode.trim(),
            deskName: input.deskName.trim(),
            canLabWork: true,
          },
        },
      },
      include: { staffProfile: true },
    });

    await recordAuditEvent({
      actorUserId: req.user!.id,
      actorRole: req.user!.role,
      action: 'ADMIN_STAFF_CREATED',
      entityType: 'StaffProfile',
      entityId: created.staffProfile?.id ?? created.id,
      summary: `Admin added Clinic Staff ${created.fullName}`,
      ipAddress: req.ip,
    });

    res.status(201).json({ staff: created });
  })
);

adminRouter.patch(
  '/users/:id/status',
  asyncHandler(async (req, res) => {
    const { isActive } = z.object({ isActive: z.boolean() }).parse(req.body);
    const target = await prisma.user.findUnique({
      where: { id: String(req.params.id) },
      select: { id: true, email: true, role: true },
    });
    if (!target) throw new AppError(404, 'USER_NOT_FOUND', 'User account not found.');
    if (target.role === 'ADMIN') {
      throw new AppError(403, 'ADMIN_ACCOUNT_LOCKED', 'Admin accounts are managed by deployment policy.');
    }
    if (req.params.id === req.user!.id && !isActive) {
      throw new AppError(400, 'CANNOT_DEACTIVATE_SELF', 'Admins cannot deactivate themselves here.');
    }

    const updated = await prisma.user.update({
      where: { id: String(req.params.id) },
      data: { isActive },
      select: { id: true, email: true, fullName: true, role: true, isActive: true },
    });

    await recordAuditEvent({
      actorUserId: req.user!.id,
      actorRole: req.user!.role,
      action: isActive ? 'ADMIN_USER_ACTIVATED' : 'ADMIN_USER_DEACTIVATED',
      entityType: 'User',
      entityId: updated.id,
      summary: `Admin set user ${updated.email} isActive=${isActive}`,
      ipAddress: req.ip,
    });

    res.json({ user: updated });
  })
);

const updateUserSchema = z.object({
  fullName: z.string().min(2).optional(),
  email: z.string().email().optional(),
  phone: z.string().nullable().optional(),
  specialty: z.string().min(2).optional(),
  licenseNumber: z.string().min(3).optional(),
  roomNumber: z.string().min(2).optional(),
  departmentId: z.string().min(1).optional(),
  staffCode: z.string().min(2).optional(),
  deskName: z.string().min(2).optional(),
  gender: z.string().max(40).nullable().optional(),
  bloodGroup: z.string().max(20).nullable().optional(),
  allergies: z.string().max(2000).nullable().optional(),
  emergencyContact: z.string().max(80).nullable().optional(),
});

adminRouter.patch(
  '/users/:id',
  asyncHandler(async (req, res) => {
    const input = updateUserSchema.parse(req.body);
    const id = String(req.params.id);
    const existing = await prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true, doctorProfile: { select: { id: true } }, staffProfile: { select: { id: true } }, patientProfile: { select: { id: true } } },
    });
    if (!existing) throw new AppError(404, 'USER_NOT_FOUND', 'User account not found.');
    if (existing.role === 'ADMIN') {
      throw new AppError(403, 'ADMIN_PROFILE_LOCKED', 'Admin profiles cannot be edited here.');
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: {
          ...(input.fullName ? { fullName: input.fullName.trim() } : {}),
          ...(input.email ? { email: input.email.trim().toLowerCase() } : {}),
          ...(input.phone !== undefined ? { phone: input.phone?.trim() || null } : {}),
        },
      });

      if (existing.role === 'DOCTOR' && existing.doctorProfile) {
        await tx.doctorProfile.update({
          where: { id: existing.doctorProfile.id },
          data: {
            ...(input.specialty ? { specialty: input.specialty.trim() } : {}),
            ...(input.licenseNumber ? { licenseNumber: input.licenseNumber.trim() } : {}),
            ...(input.roomNumber ? { roomNumber: input.roomNumber.trim() } : {}),
          },
        });
        if (input.departmentId) {
          await tx.doctorDepartment.deleteMany({ where: { doctorId: existing.doctorProfile.id } });
          await tx.doctorDepartment.create({
            data: { doctorId: existing.doctorProfile.id, departmentId: input.departmentId },
          });
        }
      }

      if (existing.role === 'CLINIC_STAFF' && existing.staffProfile) {
        await tx.staffProfile.update({
          where: { id: existing.staffProfile.id },
          data: {
            ...(input.staffCode ? { staffCode: input.staffCode.trim() } : {}),
            ...(input.deskName ? { deskName: input.deskName.trim() } : {}),
          },
        });
      }

      if (existing.role === 'PATIENT' && existing.patientProfile) {
        await tx.patientProfile.update({
          where: { id: existing.patientProfile.id },
          data: {
            ...(input.gender !== undefined ? { gender: input.gender?.trim() || null } : {}),
            ...(input.bloodGroup !== undefined ? { bloodGroup: input.bloodGroup?.trim() || null } : {}),
            ...(input.allergies !== undefined ? { allergies: input.allergies?.trim() || null } : {}),
            ...(input.emergencyContact !== undefined ? { emergencyContact: input.emergencyContact?.trim() || null } : {}),
          },
        });
      }

      return tx.user.findUniqueOrThrow({
        where: { id },
        select: {
          id: true,
          email: true,
          phone: true,
          fullName: true,
          role: true,
          isActive: true,
          patientProfile: { select: { id: true, mrn: true, gender: true, bloodGroup: true, allergies: true, emergencyContact: true } },
          doctorProfile: {
            select: {
              id: true,
              specialty: true,
              licenseNumber: true,
              roomNumber: true,
              availabilityStatus: true,
              departments: { select: { department: { select: { id: true, name: true, code: true } } } },
            },
          },
          staffProfile: { select: { id: true, staffCode: true, deskName: true } },
        },
      });
    });

    await recordAuditEvent({
      actorUserId: req.user!.id,
      actorRole: req.user!.role,
      action: 'ADMIN_USER_UPDATED',
      entityType: 'User',
      entityId: id,
      summary: `Admin updated ${updated.role} account ${updated.email}`,
      ipAddress: req.ip,
    });
    res.json({ user: updated });
  })
);

adminRouter.post(
  '/departments',
  asyncHandler(async (req, res) => {
    const input = z
      .object({
        name: z.string().min(2),
        code: z.string().min(2).max(16),
        description: z.string().optional(),
      })
      .parse(req.body);
    const clinic = await prisma.clinic.findFirstOrThrow();

    const department = await prisma.department.create({
      data: {
        clinicId: clinic.id,
        name: input.name.trim(),
        code: input.code.trim().toUpperCase(),
        description: input.description?.trim(),
      },
    });
    res.status(201).json({ department });
  })
);

adminRouter.patch(
  '/departments/:id',
  asyncHandler(async (req, res) => {
    const input = z
      .object({
        name: z.string().min(2),
        code: z.string().min(2).max(16),
        description: z.string().nullable().optional(),
        isActive: z.boolean().optional(),
      })
      .parse(req.body);
    const department = await prisma.department.update({
      where: { id: String(req.params.id) },
      data: {
        name: input.name.trim(),
        code: input.code.trim().toUpperCase(),
        description: input.description?.trim() || null,
        ...(input.isActive === undefined ? {} : { isActive: input.isActive }),
      },
      include: { _count: { select: { doctors: true, appointments: true } } },
    });
    await recordAuditEvent({
      actorUserId: req.user!.id,
      actorRole: req.user!.role,
      action: input.isActive === undefined ? 'ADMIN_DEPARTMENT_UPDATED' : 'ADMIN_DEPARTMENT_STATUS_UPDATED',
      entityType: 'Department',
      entityId: department.id,
      summary: `Admin updated department ${department.code}`,
      ipAddress: req.ip,
    });
    res.json({ department });
  })
);

adminRouter.get(
  '/audit-logs',
  asyncHandler(async (_req, res) => {
    if (!isMongoConnected()) {
      res.json({ auditLogs: [] });
      return;
    }
    const auditLogs = await AuditEventPayload.find().sort({ createdAt: -1 }).limit(100).lean();
    res.json({ auditLogs });
  })
);
