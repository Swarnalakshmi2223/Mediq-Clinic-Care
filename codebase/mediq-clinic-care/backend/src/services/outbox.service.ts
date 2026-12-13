import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { publishDomainEvent } from '../config/kafka';

export type DomainEventType =
  | 'appointment.booked'
  | 'appointment.cancelled'
  | 'appointment.checked_in'
  | 'appointment.rescheduled'
  | 'queue.token.called'
  | 'queue.updated'
  | 'doctor.availability.changed'
  | 'appointment.delay.estimated'
  | 'prescription.created'
  | 'lab.request.created'
  | 'lab.report.uploaded'
  | 'lab.report.ready'
  | 'medicine.reminder.due'
  | 'notification.delivery.failed';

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
 * Publishes pending outbox events to Kafka when configured. When Kafka is
 * disabled, the outbox is still marked as locally dispatched so development
 * remains usable without a broker.
 */
export async function processOutboxBatch(limit = 20): Promise<number> {
  const pending = await prisma.outboxEvent.findMany({
    where: { status: 'PENDING', attempts: { lt: 5 } },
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
