import { isMongoConnected } from '../config/mongo';
import { logger } from '../config/logger';
import { NotificationRecord } from '../models/mongo';
import { getIO } from '../serverAccessor';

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
  let socketEmitted = false;
  const io = getIO();
  if (io) {
    io.to(`user:${input.userId}`).emit('notification:new', {
      category: input.category,
      title: input.title,
      body: input.body,
      metadata: input.metadata,
      createdAt: new Date().toISOString(),
    });
    socketEmitted = true;
  }

  if (!isMongoConnected()) {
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

    await NotificationRecord.create({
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
          status: socketEmitted ? 'SENT' : 'SKIPPED',
          attemptedAt: new Date(),
          ...(socketEmitted ? {} : { errorMessage: 'No active Socket.IO client' }),
        },
      ],
    });
    return { persisted: true, socketEmitted };
  } catch (err) {
    logger.warn({ err, userId: input.userId }, 'Failed to persist notification');
    return { persisted: false, socketEmitted };
  }
}
