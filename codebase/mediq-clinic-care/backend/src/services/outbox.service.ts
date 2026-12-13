import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { publishDomainEvent } from '../config/kafka';

export type DomainEventType =
  | 'APPOINTMENT_CREATED'
  | 'APPOINTMENT_CANCELLED'
  | 'TOKEN_GENERATED'
  | 'QUEUE_UPDATED'
  | 'DOCTOR_AVAILABILITY_CHANGED'
  | 'APPOINTMENT_DELAYED'
  | 'PRESCRIPTION_CREATED'
  | 'LAB_REPORT_UPLOADED'
  | 'LAB_REPORT_READY'
  | 'MEDICINE_REMINDER_DUE'
  | 'FOLLOWUP_BOOKED'
  | 'NOTIFICATION_CREATED'
  | 'appointment.rescheduled'
  | 'lab.request.created';

export async function enqueueOutboxEvent(
  tx: Prisma.TransactionClient,
  eventType: DomainEventType,
  aggregateId: string,
  payload: Record<string, unknown>
) {
  return tx.outboxEvent.create({
    data: {
      eventType,
      aggregateId,
      payloadJson: JSON.stringify(payload),
      status: 'PENDING',
    },
  });
}

/**
 * Best-effort non-transactional outbox helper for background workers and
 * notification records (never exposes sensitive PHI or fails callers if offline).
 */
export async function recordImmediateDomainEvent(
  eventType: DomainEventType,
  aggregateId: string,
  payload: Record<string, unknown>
): Promise<void> {
  try {
    if (!prisma.outboxEvent?.create) return;
    const evt = await prisma.outboxEvent.create({
      data: {
        eventType,
        aggregateId,
        payloadJson: JSON.stringify(payload),
        status: 'PENDING',
      },
    });
    if (env.KAFKA_ENABLED) {
      await publishDomainEvent({
        eventId: evt.id,
        eventType: evt.eventType,
        aggregateId: evt.aggregateId,
        payloadJson: evt.payloadJson,
        createdAt: evt.createdAt,
      });
      await prisma.outboxEvent.update({
        where: { id: evt.id },
        data: { status: 'PUBLISHED', attempts: 1, publishedAt: new Date() },
      });
    }
  } catch (err) {
    if (typeof logger.debug === 'function') {
      logger.debug(
        { eventType, aggregateId, err: err instanceof Error ? err.message : err },
        'Deferred immediate domain event to outbox'
      );
    }
  }
}

/**
 * Publishes pending or transiently failed outbox events to Kafka with automatic retry.
 * When Kafka is disabled, marks events locally dispatched so dev workflows remain smooth.
 */
export async function processOutboxBatch(limit = 25): Promise<number> {
  const pending = await prisma.outboxEvent.findMany({
    where: {
      status: { in: ['PENDING', 'FAILED'] },
      attempts: { lt: 5 },
    },
    orderBy: { createdAt: 'asc' },
    take: limit,
  });

  if (pending.length === 0) return 0;

  let processed = 0;
  for (const evt of pending) {
    try {
      if (env.KAFKA_ENABLED) {
        await publishDomainEvent({
          eventId: evt.id,
          eventType: evt.eventType,
          aggregateId: evt.aggregateId,
          payloadJson: evt.payloadJson,
          createdAt: evt.createdAt,
        });
      }
      await prisma.outboxEvent.update({
        where: { id: evt.id },
        data: {
          status: 'PUBLISHED',
          attempts: { increment: 1 },
          publishedAt: new Date(),
          lastError: null,
        },
      });
      processed += 1;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Outbox publish error';
      logger.warn({ eventId: evt.id, eventType: evt.eventType, err: msg }, 'Outbox publish failed');
      await prisma.outboxEvent.update({
        where: { id: evt.id },
        data: {
          attempts: { increment: 1 },
          status: evt.attempts + 1 >= 5 ? 'DEAD_LETTER' : 'FAILED',
          lastError: msg,
        },
      });
    }
  }
  return processed;
}
