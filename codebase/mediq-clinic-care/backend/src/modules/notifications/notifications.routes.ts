import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware';
import { isMongoConnected } from '../../config/mongo';
import { NotificationRecord } from '../../models/mongo';
import { asyncHandler } from '../../utils/errors';

export const notificationsRouter = Router();

notificationsRouter.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!isMongoConnected()) {
      res.json({ notifications: [], unreadCount: 0 });
      return;
    }

    const notifications = await NotificationRecord.find({ userId: req.user!.id })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();

    const unreadCount = notifications.filter((n) => !n.isRead).length;
    res.json({ notifications, unreadCount });
  })
);

notificationsRouter.patch(
  '/:id/read',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!isMongoConnected()) {
      res.json({ ok: true });
      return;
    }

    await NotificationRecord.updateOne(
      { _id: String(req.params.id), userId: req.user!.id },
      { $set: { isRead: true, readAt: new Date() } }
    );
    res.json({ ok: true });
  })
);

notificationsRouter.post(
  '/read-all',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!isMongoConnected()) {
      res.json({ ok: true });
      return;
    }

    await NotificationRecord.updateMany(
      { userId: req.user!.id, isRead: false },
      { $set: { isRead: true, readAt: new Date() } }
    );
    res.json({ ok: true });
  })
);
