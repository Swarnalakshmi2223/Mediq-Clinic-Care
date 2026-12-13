import { Kafka, Consumer } from 'kafkajs';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { cdcConsumerEnabled, cdcConsumerUp, cdcEventsTotal } from '../config/metrics';
import { getIO } from '../serverAccessor';

let consumer: Consumer | null = null;

function cdcTopics(): string[] {
  return env.CDC_TABLES.split(',')
    .map((table) => table.trim())
    .filter(Boolean)
    .map((table) => `${env.CDC_TOPIC_PREFIX}.public.${table}`);
}

function parseChange(value: string | null): { table: string; operation: string } {
  if (!value) return { table: 'unknown', operation: 'unknown' };

  try {
    const event = JSON.parse(value) as {
      payload?: { op?: string; source?: { table?: string } };
      op?: string;
      source?: { table?: string };
    };
    const payload = event.payload ?? event;
    return {
      table: payload.source?.table ?? 'unknown',
      operation: payload.op ?? 'unknown',
    };
  } catch {
    return { table: 'unknown', operation: 'unknown' };
  }
}

export async function startCdcWorker(): Promise<() => Promise<void>> {
  if (!env.CDC_ENABLED) {
    cdcConsumerEnabled.set(0);
    cdcConsumerUp.set(0);
    return async () => undefined;
  }

  const topics = cdcTopics();
  cdcConsumerEnabled.set(1);
  if (topics.length === 0) {
    logger.warn('CDC is enabled but CDC_TABLES is empty');
    cdcConsumerUp.set(0);
    return async () => undefined;
  }

  const kafka = new Kafka({
    clientId: `${env.KAFKA_CLIENT_ID}-cdc-consumer`,
    brokers: env.KAFKA_BROKERS.split(',').map((broker) => broker.trim()).filter(Boolean),
    connectionTimeout: 10000,
    requestTimeout: 30000,
    retry: { initialRetryTime: 300, retries: 8 },
  });

  const nextConsumer = kafka.consumer({
    groupId: env.CDC_GROUP_ID,
    sessionTimeout: 30000,
    heartbeatInterval: 3000,
    rebalanceTimeout: 60000,
  });
  try {
    await nextConsumer.connect();
    for (const topic of topics) {
      await nextConsumer.subscribe({ topic, fromBeginning: false });
    }

    consumer = nextConsumer;
    cdcConsumerUp.set(1);
    logger.info({ topics, groupId: env.CDC_GROUP_ID }, 'PostgreSQL CDC consumer connected');

    void nextConsumer
      .run({
        eachMessage: async ({ topic, message }) => {
          const change = parseChange(message.value?.toString() ?? null);
          cdcEventsTotal.inc({ table: change.table, operation: change.operation });

          // Broadcast only metadata to admin listeners; clinical row values remain private.
          getIO()?.to('admin:all').emit('data:changed', {
            source: 'postgres-cdc',
            topic,
            table: change.table,
            operation: change.operation,
            occurredAt: new Date().toISOString(),
          });

          logger.debug({ topic, table: change.table, operation: change.operation }, 'CDC event consumed');
        },
      })
      .catch((err) => {
        cdcConsumerUp.set(0);
        logger.warn({ err }, 'PostgreSQL CDC consumer stopped unexpectedly');
      });
  } catch (err) {
    cdcConsumerUp.set(0);
    logger.warn({ err }, 'PostgreSQL CDC consumer unavailable; application remains operational');
    await nextConsumer.disconnect().catch(() => undefined);
    return async () => undefined;
  }

  return async () => {
    cdcConsumerUp.set(0);
    if (consumer) {
      await consumer.disconnect().catch(() => undefined);
      consumer = null;
    }
  };
}
