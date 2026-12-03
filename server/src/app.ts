import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { createAuthRouter, type AuthDatabase } from './auth/router';
import type { Environment } from './config/env';
import { errorHandler } from './middleware/error-handler';

export function createApp(
  config: Pick<Environment, 'CLIENT_ORIGIN' | 'JWT_SECRET' | 'NODE_ENV'>,
  database: AuthDatabase,
) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: config.CLIENT_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ data: { status: 'ok', service: 'sweety-api' } });
  });

  app.use('/api/auth', createAuthRouter(config, database));

  app.use((_req, res) => {
    res
      .status(404)
      .json({ error: { code: 'NOT_FOUND', message: 'Endpoint not found.' } });
  });
  app.use(errorHandler);
  return app;
}
