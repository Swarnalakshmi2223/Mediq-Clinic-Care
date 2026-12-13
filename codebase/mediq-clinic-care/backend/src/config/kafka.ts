import { Admin, Consumer, Kafka, Producer } from 'kafkajs';
import { env } from './env';
import { logger } from './logger';
import {
  kafkaDomainEventsConsumedTotal,
  kafkaDomainEventsPublishedTotal,
} from './metrics';
import { getIO } from '../serverAccessor';

let producer: Producer | null = null;
let connectPromise: Promise<Producer> | null = null;
let domainConsumer: Consumer | null = null;
let domainConsumerReady = false;
let topicEnsured = false;

function kafkaBrokers(): string[] {
  return env.KAFKA_BROKERS.split(',')
    .map((broker) => broker.trim())
    .filter(Boolean);
}

function buildKafkaClient(suffix = ''): Kafka {
  const brokers = kafkaBrokers();
  if (brokers.length === 0) {
    throw new Error('KAFKA_BROKERS is empty');
  }
  return new Kafka({
    clientId: suffix ? `${env.KAFKA_CLIENT_ID}-${suffix}` : env.KAFKA_CLIENT_ID,
    brokers,
    connectionTimeout: 10000,
    requestTimeout: 30000,
    retry: { initialRetryTime: 300, retries: 8 },
  });
}

async function ensureTopicExists(kafka: Kafka): Promise<void> {
  if (topicEnsured) return;
  const admin: Admin = kafka.admin();
  try {
    await admin.connect();
    const existingTopics = await admin.listTopics();
    if (!existingTopics.includes(env.KAFKA_TOPIC)) {
      await admin.createTopics({
        waitForLeaders: true,
        topics: [{ topic: env.KAFKA_TOPIC, numPartitions: 1, replicationFactor: 1 }],
      });
      logger.info({ topic: env.KAFKA_TOPIC }, 'Created Kafka domain event topic');
    }
    topicEnsured = true;
  } catch (err) {
    logger.warn({ err, topic: env.KAFKA_TOPIC }, 'Could not ensure Kafka topic creation');
  } finally {
    await admin.disconnect().catch(() => undefined);
  }
}

function getProducer(): Producer {
  if (producer) return producer;
  const kafka = buildKafkaClient();
  producer = kafka.producer({ allowAutoTopicCreation: true });
  producer.on(producer.events.DISCONNECT, () => {
    logger.warn('Kafka producer disconnected; will reconnect on next event');
    producer = null;
    connectPromise = null;
    topicEnsured = false;
  });
  return producer;
}

async function connectProducer(): Promise<Producer> {
  const kafka = buildKafkaClient();
  const client = getProducer();
  if (connectPromise) return connectPromise;

  connectPromise = (async () => {
    await ensureTopicExists(kafka);
    await client.connect();
    return client;
  })().catch((err) => {
    producer = null;
    connectPromise = null;
    throw err;
  });

  return connectPromise;
}

export async function publishDomainEvent(input: {
  eventId: string;
  eventType: string;
  aggregateId: string;
  payloadJson: string;
  createdAt: Date;
}): Promise<void> {
  if (!env.KAFKA_ENABLED) return;

  const client = await connectProducer();
  await client.send({
    topic: env.KAFKA_TOPIC,
    messages: [
      {
        key: input.aggregateId,
        value: JSON.stringify({
          eventId: input.eventId,
          eventType: input.eventType,
          aggregateId: input.aggregateId,
          payload: JSON.parse(input.payloadJson),
          occurredAt: input.createdAt.toISOString(),
        }),
        headers: {
          'content-type': 'application/json',
          'event-type': input.eventType,
          'event-id': input.eventId,
        },
      },
    ],
  });
  kafkaDomainEventsPublishedTotal.inc({ event_type: input.eventType });
}

export async function startDomainEventConsumer(): Promise<() => Promise<void>> {
  if (!env.KAFKA_ENABLED) {
    domainConsumerReady = false;
    return async () => undefined;
  }

  let stopped = false;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  const connectAndRun = async () => {
    if (stopped) return;
    try {
      const kafka = buildKafkaClient('domain-consumer');
      await ensureTopicExists(kafka);
      const consumer = kafka.consumer({
        groupId: `${env.KAFKA_CLIENT_ID}-domain-consumer`,
        sessionTimeout: 30000,
        heartbeatInterval: 3000,
        rebalanceTimeout: 60000,
      });
      consumer.on(consumer.events.DISCONNECT, () => {
        domainConsumerReady = false;
        if (!stopped) {
          logger.warn('Kafka domain event consumer disconnected; scheduling reconnect');
        }
      });
      consumer.on(consumer.events.CRASH, () => {
        domainConsumerReady = false;
        domainConsumer = null;
        if (!stopped) {
          retryTimer = setTimeout(() => void connectAndRun(), 5000);
          retryTimer.unref();
        }
      });

      await consumer.connect();
      await consumer.subscribe({ topic: env.KAFKA_TOPIC, fromBeginning: false });
      domainConsumer = consumer;
      domainConsumerReady = true;
      logger.info({ topic: env.KAFKA_TOPIC }, 'Kafka domain event consumer connected');

      void consumer
        .run({
          eachMessage: async ({ message }) => {
            const raw = message.value?.toString();
            if (!raw) return;
            try {
              const evt = JSON.parse(raw) as {
                eventId?: string;
                eventType?: string;
                aggregateId?: string;
                occurredAt?: string;
              };
              const eventType = evt.eventType || 'UNKNOWN';
              kafkaDomainEventsConsumedTotal.inc({ event_type: eventType });
              getIO()?.to('admin:all').emit('kafka:event', {
                eventId: evt.eventId,
                eventType,
                aggregateId: evt.aggregateId,
                occurredAt: evt.occurredAt ?? new Date().toISOString(),
              });
            } catch {
              // ignore malformed message
            }
          },
        })
        .catch((err) => {
          domainConsumerReady = false;
          logger.warn({ err }, 'Kafka domain event consumer stopped');
        });
    } catch (err) {
      domainConsumerReady = false;
      logger.warn({ err }, 'Kafka domain consumer unavailable; will retry in background');
      if (!stopped) {
        retryTimer = setTimeout(() => void connectAndRun(), 10000);
        retryTimer.unref();
      }
    }
  };

  await connectAndRun();

  return async () => {
    stopped = true;
    domainConsumerReady = false;
    if (retryTimer) clearTimeout(retryTimer);
    if (domainConsumer) {
      await domainConsumer.disconnect().catch(() => undefined);
      domainConsumer = null;
    }
  };
}

export async function checkKafkaHealth(): Promise<{
  status: 'UP' | 'DOWN' | 'DEGRADED' | 'NOT_CONFIGURED';
  topic?: string;
  consumerReady?: boolean;
}> {
  if (!env.KAFKA_ENABLED) return { status: 'NOT_CONFIGURED' };

  try {
    await connectProducer();
    return {
      status: domainConsumerReady ? 'UP' : 'DEGRADED',
      topic: env.KAFKA_TOPIC,
      consumerReady: domainConsumerReady,
    };
  } catch (err) {
    logger.warn({ err }, 'Kafka health check failed');
    return { status: 'DOWN', topic: env.KAFKA_TOPIC, consumerReady: false };
  }
}

export async function disconnectKafka(): Promise<void> {
  if (domainConsumer) {
    await domainConsumer.disconnect().catch(() => undefined);
    domainConsumer = null;
    domainConsumerReady = false;
  }
  if (!producer) return;
  try {
    await producer.disconnect();
  } finally {
    producer = null;
    connectPromise = null;
    topicEnsured = false;
  }
}
