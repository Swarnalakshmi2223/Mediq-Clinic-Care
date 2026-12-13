import {
  Counter,
  Gauge,
  Histogram,
  Registry,
  collectDefaultMetrics,
} from 'prom-client';

export const metricsRegistry = new Registry();

collectDefaultMetrics({
  register: metricsRegistry,
  prefix: 'mediq_node_',
});

export const httpRequestsTotal = new Counter({
  name: 'mediq_http_requests_total',
  help: 'Total number of HTTP requests handled by the MediQ BFF.',
  labelNames: ['method', 'route', 'status_code'],
  registers: [metricsRegistry],
});

export const httpRequestDurationSeconds = new Histogram({
  name: 'mediq_http_request_duration_seconds',
  help: 'HTTP request duration in seconds.',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10],
  registers: [metricsRegistry],
});

export const httpRequestsInFlight = new Gauge({
  name: 'mediq_http_requests_in_flight',
  help: 'Current number of HTTP requests being processed.',
  registers: [metricsRegistry],
});

export const dependencyUp = new Gauge({
  name: 'mediq_dependency_up',
  help: 'Whether a MediQ dependency is reachable (1 up, 0 down).',
  labelNames: ['dependency'],
  registers: [metricsRegistry],
});

export const dependencyEnabled = new Gauge({
  name: 'mediq_dependency_enabled',
  help: 'Whether a MediQ dependency is enabled (1 enabled, 0 disabled).',
  labelNames: ['dependency'],
  registers: [metricsRegistry],
});

export const cdcEventsTotal = new Counter({
  name: 'mediq_cdc_events_total',
  help: 'Total PostgreSQL CDC events consumed from Kafka.',
  labelNames: ['table', 'operation'],
  registers: [metricsRegistry],
});

export const cdcConsumerUp = new Gauge({
  name: 'mediq_cdc_consumer_up',
  help: 'Whether the Debezium CDC consumer is connected to Kafka.',
  registers: [metricsRegistry],
});

export const cdcConsumerEnabled = new Gauge({
  name: 'mediq_cdc_consumer_enabled',
  help: 'Whether the PostgreSQL CDC consumer is enabled.',
  registers: [metricsRegistry],
});

export const kafkaDomainEventsPublishedTotal = new Counter({
  name: 'mediq_kafka_domain_events_published_total',
  help: 'Total domain events published to Kafka.',
  labelNames: ['event_type'],
  registers: [metricsRegistry],
});

export const kafkaDomainEventsConsumedTotal = new Counter({
  name: 'mediq_kafka_domain_events_consumed_total',
  help: 'Total domain events consumed from Kafka.',
  labelNames: ['event_type'],
  registers: [metricsRegistry],
});

export function recordDependencyStatus(
  dependency: string,
  status: 'UP' | 'DOWN' | 'NOT_CONFIGURED' | 'DEGRADED' | 'up' | 'down' | 'disabled'
): void {
  const normalized = status.toUpperCase();
  const isEnabled = normalized !== 'NOT_CONFIGURED' && normalized !== 'DISABLED';
  const isUp = normalized === 'UP' || normalized === 'DEGRADED';
  dependencyEnabled.set({ dependency }, isEnabled ? 1 : 0);
  dependencyUp.set({ dependency }, isEnabled && isUp ? 1 : 0);
}

export function routeLabel(req: { baseUrl?: string; path: string; route?: { path?: string } }): string {
  if (req.route?.path) return `${req.baseUrl ?? ''}${req.route.path}`;
  return req.path.startsWith('/metrics') ? '/metrics' : 'unmatched';
}

export async function metricsText(): Promise<string> {
  return metricsRegistry.metrics();
}
