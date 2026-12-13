import { Kafka, Producer } from 'kafkajs';
import { env } from './env';
import { logger } from './logger';

let producer: Producer | null = null;
let connectPromise: Promise<Producer> | null = null;

function kafkaBrokers(): string[] {
  return env.KAFKA_BROKERS.split(',')
    .map((broker) => broker.trim())
    .filter(Boolean);
}

function getProducer(): Producer {
  if (producer) return producer;

  const brokers = kafkaBrokers();
  if (brokers.length === 0) {
    throw new Error('KAFKA_BROKERS is empty');
  }

  const kafka = new Kafka({
    clientId: env.KAFKA_CLIENT_ID,
    brokers,
    connectionTimeout: 3000,
    requestTimeout: 5000,
    retry: { initialRetryTime: 100, retries: 1 },
  });

  producer = kafka.producer({ allowAutoTopicCreation: true });
  producer.on(producer.events.DISCONNECT, () => {
    logger.warn('Kafka producer disconnected');
    producer = null;
    connectPromise = null;
  });
  return producer;
}

async function connectProducer(): Promise<Producer> {
  const client = getProducer();
  if (connectPromise) return connectPromise;

  connectPromise = client.connect().then(() => client).catch((err) => {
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
}

export async function checkKafkaHealth(): Promise<{ status: 'up' | 'disabled' | 'down'; topic?: string }> {
  if (!env.KAFKA_ENABLED) return { status: 'disabled' };

  try {
    await connectProducer();
    return { status: 'up', topic: env.KAFKA_TOPIC };
  } catch (err) {
    logger.warn({ err }, 'Kafka health check failed');
    return { status: 'down', topic: env.KAFKA_TOPIC };
  }
}

export async function disconnectKafka(): Promise<void> {
  if (!producer) return;
  try {
    await producer.disconnect();
  } finally {
    producer = null;
    connectPromise = null;
  }
}
