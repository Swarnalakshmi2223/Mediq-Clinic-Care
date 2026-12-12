import { isMongoConnected } from '../config/mongo';
import { logger } from '../config/logger';
import { AuditEventPayload } from '../models/mongo';

export interface AuditInput {
  actorUserId: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
}

export async function recordAuditEvent(input: AuditInput): Promise<void> {
  logger.info(
    {
      audit: {
        actorUserId: input.actorUserId,
        actorRole: input.actorRole,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
      },
    },
    input.summary
  );

  if (!isMongoConnected()) {
    return;
  }

  try {
    await AuditEventPayload.create(input);
  } catch (err) {
    logger.warn({ err }, 'Failed to persist audit event to MongoDB');
  }
}
