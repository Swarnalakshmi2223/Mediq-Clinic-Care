import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import jwt from 'jsonwebtoken';
import { UserRole } from '@prisma/client';
import { createApp } from './app';
import { env } from './config/env';
import { logger } from './config/logger';
import { connectMongo, disconnectMongo } from './config/mongo';
import { prisma } from './config/prisma';
import { setIO } from './serverAccessor';
import { startBackgroundSchedulers } from './jobs/reminderWorker';
import { disconnectKafka, startDomainEventConsumer } from './config/kafka';
import { disconnectRedis } from './config/redis';
import { startCdcWorker } from './jobs/cdcWorker';

async function bootstrap() {
  const app = createApp();
  const server = http.createServer(app);

  const io = new SocketIOServer(server, {
    cors: {
      origin: env.NODE_ENV === 'development' ? true : env.corsOriginsList,
      credentials: true,
    },
  });

  // Server-side room authorization: clients never pick arbitrary rooms
  io.use(async (socket, next) => {
    try {
      const token =
        (socket.handshake.auth?.token as string | undefined) ||
        (socket.handshake.headers.authorization?.replace('Bearer ', '') ?? '');

      if (!token) {
        return next(new Error('Authentication token required'));
      }

      const payload = jwt.verify(token, env.JWT_ACCESS_SECRET) as {
        sub: string;
        role: UserRole;
        type: string;
      };
      if (payload.type !== 'access') {
        return next(new Error('Invalid access token'));
      }

      const user = await prisma.user.findUnique({
        where: { id: payload.sub },
        include: {
          patientProfile: { select: { id: true } },
          doctorProfile: { select: { id: true, clinicId: true } },
          staffProfile: { select: { id: true, clinicId: true } },
        },
      });

      if (!user || !user.isActive) {
        return next(new Error('Inactive user'));
      }

      socket.data.user = {
        id: user.id,
        role: user.role,
        patientId: user.patientProfile?.id,
        doctorId: user.doctorProfile?.id,
        staffId: user.staffProfile?.id,
        clinicId: user.doctorProfile?.clinicId ?? user.staffProfile?.clinicId,
      };
      return next();
    } catch {
      return next(new Error('Unauthorized socket connection'));
    }
  });

  io.on('connection', (socket) => {
    const u = socket.data.user as {
      id: string;
      role: UserRole;
      patientId?: string;
      doctorId?: string;
      clinicId?: string;
    };

    socket.join(`user:${u.id}`);
    if (u.patientId) socket.join(`patient:${u.patientId}`);
    if (u.doctorId) socket.join(`doctor:${u.doctorId}`);
    if (u.clinicId) socket.join(`clinic:${u.clinicId}`);
    if (u.role === 'ADMIN') socket.join('admin:all');
    if (u.role === 'CLINIC_STAFF' && u.clinicId) socket.join(`staff:${u.clinicId}`);

    socket.emit('socket:ready', {
      connectedAt: new Date().toISOString(),
      role: u.role,
    });
  });

  setIO(io);

  await connectMongo();
  const stopSchedulers = startBackgroundSchedulers();
  const stopDomainConsumer = await startDomainEventConsumer();
  const stopCdcWorker = await startCdcWorker();

  const shutdown = async (exitCode = 0) => {
    logger.info('Shutting down MediQ BFF...');
    stopSchedulers();
    io.close();
    server.close();
    await stopCdcWorker();
    await stopDomainConsumer();
    await prisma.$disconnect();
    await disconnectMongo();
    await disconnectRedis();
    await disconnectKafka();
    process.exit(exitCode);
  };

  server.once('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      logger.error(
        { port: env.PORT, code: err.code },
        `MediQ BFF could not start because port ${env.PORT} is already in use.`
      );
    } else {
      logger.error({ err }, 'MediQ BFF failed while binding its HTTP server.');
    }
    void shutdown(1);
  });

  server.listen(env.PORT, () => {
    logger.info(`MediQ BFF listening on http://localhost:${env.PORT}${env.API_PREFIX}`);
  });

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  logger.error({ err }, 'Failed to start MediQ BFF');
  process.exit(1);
});
