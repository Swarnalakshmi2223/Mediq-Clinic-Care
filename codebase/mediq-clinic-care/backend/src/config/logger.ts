import pino from 'pino';
import { env } from './env';

export const logger = pino({
  level: env.NODE_ENV === 'test' ? 'silent' : env.NODE_ENV === 'production' ? 'info' : 'debug',
  redact: {
    paths: [
      'req.headers.authorization',
      'req.body.password',
      'req.body.newPassword',
      'req.body.token',
      'password',
      'passwordHash',
      'accessToken',
      'refreshToken',
      'otp',
    ],
    censor: '[REDACTED]',
  },
});
