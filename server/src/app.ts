import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { createAuthRouter } from './auth/router';
import { createSession } from './auth/session';
import type { PrismaClient } from './generated/prisma/client';
import { createReadingsRouter } from './readings/router';
import { createReportsRouter } from './reports/router';
import type { ReportCache } from './reports/cache';
import type { Environment } from './config/env';
import { errorHandler } from './middleware/error-handler';

export function createApp(
  config: Pick<
    Environment,
    'CLIENT_ORIGIN' | 'JWT_SECRET' | 'NODE_ENV' | 'APP_TIMEZONE'
  >,
  database: Pick<PrismaClient, 'user' | 'glucoseReading' | '$transaction'>,
  reportCache?: ReportCache,
) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: config.CLIENT_ORIGIN, credentials: true }));
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ data: { status: 'ok', service: 'sweety-api' } });
  });

  const session = createSession(config);
  app.use(
    '/api/reports',
    session.authenticate,
    createReportsRouter(database, reportCache),
  );
  app.use('/api/auth', createAuthRouter(config, database, session));
  app.use(
    '/api/readings',
    session.authenticate,
    createReadingsRouter(config, database),
  );

  app.use((_req, res) => {
    res
      .status(404)
      .json({ error: { code: 'NOT_FOUND', message: 'Endpoint not found.' } });
  });
  app.use(errorHandler);
  return app;
}
