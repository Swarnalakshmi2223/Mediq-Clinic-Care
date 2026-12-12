import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';
import { prisma } from '../../config/prisma';
import { AppError, asyncHandler } from '../../utils/errors';
import { sanitizeUser } from '../auth/auth.service';
import { recordAuditEvent } from '../../services/audit.service';

export const usersRouter = Router();

const updateMeSchema = z.object({
  fullName: z.string().min(2).max(120).optional(),
  phone: z.string().min(7).max(20).optional(),
  preferredLanguage: z.enum(['en', 'hi', 'ta']).optional(),
  textSizePreference: z.enum(['standard', 'large']).optional(),
  timezone: z.string().min(2).max(60).optional(),
  notifyQueueUpdates: z.boolean().optional(),
  notifyMedReminders: z.boolean().optional(),
  notifyLabReports: z.boolean().optional(),
  aiExplanationConsent: z.boolean().optional(),
  allergies: z.string().max(300).optional(),
  emergencyContact: z.string().max(120).optional(),
});

usersRouter.patch(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (req.user!.role === 'ADMIN') {
      throw new AppError(
        403,
        'ADMIN_PROFILE_LOCKED',
        'Admin profile details are managed by system policy.'
      );
    }
    const data = updateMeSchema.parse(req.body);
    const { allergies, emergencyContact, ...userFields } = data;

    const updated = await prisma.user.update({
      where: { id: req.user!.id },
      data: {
        ...userFields,
        ...(req.user!.patientId && (allergies !== undefined || emergencyContact !== undefined)
          ? {
              patientProfile: {
                update: {
                  ...(allergies !== undefined ? { allergies } : {}),
                  ...(emergencyContact !== undefined ? { emergencyContact } : {}),
                },
              },
            }
          : {}),
      },
      include: {
        patientProfile: true,
        doctorProfile: true,
        staffProfile: true,
      },
    });

    await recordAuditEvent({
      actorUserId: req.user!.id,
      actorRole: req.user!.role,
      action: 'PROFILE_UPDATED',
      entityType: 'User',
      entityId: req.user!.id,
      summary: 'Updated user profile and accessibility preferences',
      ipAddress: req.ip,
    });

    res.json({ user: sanitizeUser(updated) });
  })
);

usersRouter.post(
  '/me/deactivate',
  requireAuth,
  asyncHandler(async (req, res) => {
    await prisma.user.update({
      where: { id: req.user!.id },
      data: { isActive: false },
    });

    await recordAuditEvent({
      actorUserId: req.user!.id,
      actorRole: req.user!.role,
      action: 'ACCOUNT_DEACTIVATED_SELF',
      entityType: 'User',
      entityId: req.user!.id,
      summary: 'User deactivated their own account',
      ipAddress: req.ip,
    });

    res.json({ message: 'Your account has been deactivated.' });
  })
);

// Role-enforced diagnostic check endpoint for RBAC verification
usersRouter.get(
  '/staff-or-admin-ping',
  requireAuth,
  requireRole('CLINIC_STAFF', 'ADMIN'),
  asyncHandler(async (req, res) => {
    res.json({ ok: true, role: req.user!.role });
  })
);
