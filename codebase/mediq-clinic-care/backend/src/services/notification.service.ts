import { isMongoConnected } from '../config/mongo';
import { logger } from '../config/logger';
import { NotificationRecord } from '../models/mongo';
import { getIO } from '../serverAccessor';
import { recordImmediateDomainEvent } from './outbox.service';

export interface CreateNotificationInput {
  userId: string;
  role: string;
  category: 'QUEUE' | 'DELAY' | 'MEDICINE' | 'LAB' | 'FOLLOW_UP' | 'SYSTEM';
  title: string;
  body: string;
  dedupeKey?: string;
  metadata?: Record<string, unknown>;
}

export async function dispatchNotification(input: CreateNotificationInput): Promise<{
  persisted: boolean;
  socketEmitted: boolean;
}> {
  const io = getIO();
  const emitLiveNotification = (id?: string, createdAt = new Date()) => {
    if (!io) return false;
    io.to(`user:${input.userId}`).emit('notification:new', {
      ...(id ? { id } : {}),
      category: input.category,
      title: input.title,
      body: input.body,
      metadata: input.metadata,
      createdAt: createdAt.toISOString(),
    });
    return true;
  };

  if (!isMongoConnected()) {
    const socketEmitted = emitLiveNotification();
    logger.info(
      { userId: input.userId, category: input.category, dedupeKey: input.dedupeKey },
      `Notification (Mongo offline): ${input.title}`
    );
    return { persisted: false, socketEmitted };
  }

  try {
    if (input.dedupeKey) {
      const existing = await NotificationRecord.findOne({
        userId: input.userId,
        dedupeKey: input.dedupeKey,
      });
      if (existing) {
        return { persisted: false, socketEmitted: false };
      }
    }

    const created = await NotificationRecord.create({
      userId: input.userId,
      role: input.role,
      category: input.category,
      title: input.title,
      body: input.body,
      dedupeKey: input.dedupeKey,
      metadata: input.metadata,
      deliveries: [
        {
          channel: 'IN_APP',
          status: 'DELIVERED',
          attemptedAt: new Date(),
        },
        {
          channel: 'SOCKET',
          status: io ? 'SENT' : 'SKIPPED',
          attemptedAt: new Date(),
          ...(io ? {} : { errorMessage: 'No active Socket.IO client' }),
        },
      ],
    });
    const socketEmitted = emitLiveNotification(
      String(created._id),
      created.createdAt instanceof Date ? created.createdAt : new Date(created.createdAt)
    );
    if (process.env.NODE_ENV !== 'test') {
      void recordImmediateDomainEvent('NOTIFICATION_CREATED', String(created._id), {
        notificationId: String(created._id),
        role: input.role,
        category: input.category,
      });
    }
    return { persisted: true, socketEmitted };
  } catch (err) {
    logger.warn({ err, userId: input.userId }, 'Failed to persist notification');
    const socketEmitted = emitLiveNotification();
    return { persisted: false, socketEmitted };
  }
}
