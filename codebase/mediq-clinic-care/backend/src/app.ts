import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import crypto from 'crypto';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { openApiSpec } from './config/openapi';
import { errorMiddleware } from './middleware/error.middleware';
import { healthRouter } from './modules/health/health.routes';
import { authRouter } from './modules/auth/auth.routes';
import { usersRouter } from './modules/users/users.routes';
import { doctorsRouter } from './modules/doctors/doctors.routes';
import { appointmentsRouter } from './modules/appointments/appointments.routes';
import { queueRouter } from './modules/queue/queue.routes';
import { availabilityRouter } from './modules/availability/availability.routes';
import { prescriptionsRouter } from './modules/prescriptions/prescriptions.routes';
import { labsRouter } from './modules/labs/labs.routes';
import { followUpsRouter } from './modules/followups/followups.routes';
import { notificationsRouter } from './modules/notifications/notifications.routes';
import { staffRouter } from './modules/staff/staff.routes';
import { adminRouter } from './modules/admin/admin.routes';
import { apiRateLimiter } from './middleware/rateLimit.middleware';
import {
  httpRequestDurationSeconds,
  httpRequestsInFlight,
  httpRequestsTotal,
  metricsText,
  routeLabel,
} from './config/metrics';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  if (env.TRUST_PROXY) app.set('trust proxy', 1);

  app.use((req, res, next) => {
    if (req.path === '/metrics') {
      next();
      return;
    }

    const startedAt = process.hrtime.bigint();
    httpRequestsInFlight.inc();
    res.once('finish', () => {
      const durationSeconds = Number(process.hrtime.bigint() - startedAt) / 1_000_000_000;
      const labels = {
        method: req.method,
        route: routeLabel(req),
        status_code: String(res.statusCode),
      };
      httpRequestsTotal.inc(labels);
      httpRequestDurationSeconds.observe(labels, durationSeconds);
      httpRequestsInFlight.dec();
    });
    next();
  });

  app.use(helmet());
  app.use((req, res, next) => {
    const requestId = req.header('x-request-id')?.trim() || crypto.randomUUID();
    res.setHeader('x-request-id', requestId);
    next();
  });
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || env.NODE_ENV === 'development' || env.corsOriginsList.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error('Origin not allowed by CORS'));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '2mb' }));

  app.get('/metrics', async (req, res) => {
    if (!env.METRICS_ENABLED) {
      res.status(404).end();
      return;
    }

    if (env.NODE_ENV === 'production') {
      const expected = env.METRICS_TOKEN;
      const provided = req.header('authorization');
      if (!expected || provided !== `Bearer ${expected}`) {
        res.status(expected ? 401 : 503).json({ error: 'Metrics endpoint is not configured.' });
        return;
      }
    }

    res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    res.send(await metricsText());
  });

  const v1 = express.Router();
  v1.use('/health', healthRouter);
  v1.use('/auth', authRouter);
  v1.use('/users', usersRouter);
  v1.use('/', doctorsRouter);
  v1.use('/appointments', appointmentsRouter);
  v1.use('/queue', queueRouter);
  v1.use('/doctor-availability', availabilityRouter);
  v1.use('/', prescriptionsRouter);
  v1.use('/', labsRouter);
  v1.use('/follow-ups', followUpsRouter);
  v1.use('/notifications', notificationsRouter);
  v1.use('/staff', staffRouter);
  v1.use('/admin', adminRouter);
  v1.use('/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));
  v1.get('/openapi.json', (_req, res) => {
    res.json(openApiSpec);
  });

  app.use(env.API_PREFIX, apiRateLimiter, v1);

  app.use((_req, res) => {
    res.status(404).json({
      error: {
        code: 'ROUTE_NOT_FOUND',
        message: 'Requested API endpoint does not exist.',
      },
    });
  });

  app.use(errorMiddleware);
  return app;
}
