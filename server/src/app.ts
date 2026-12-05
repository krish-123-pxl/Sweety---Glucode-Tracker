import express, { type RequestHandler } from 'express';
import { z } from 'zod';
import { ApiError } from './errors';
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
  const requireRole =
    (role: 'PATIENT' | 'DOCTOR'): RequestHandler =>
    async (_req, res, next) => {
      res.set('Cache-Control', 'no-store');
      const user = await database.user.findUnique({
        where: { id: res.locals.userId },
        select: { role: true },
      });
      if (!user) throw new ApiError(401, 'UNAUTHORIZED', 'Please sign in.');
      if (user.role !== role)
        throw new ApiError(403, 'FORBIDDEN', 'Access denied.');
      next();
    };
  app.use('/api/doctor', session.authenticate, requireRole('DOCTOR'));
  app.get('/api/doctor/patients', async (_req, res) => {
    const patients = await database.user.findMany({
      where: {
        role: 'PATIENT',
        assignedDoctors: { some: { doctorId: res.locals.userId } },
      },
      select: { id: true, name: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    res.json({ data: patients });
  });
  app.use(
    '/api/doctor/patients/:patientId/reports',
    async (req, res, next) => {
      const id = z.uuid().safeParse(req.params.patientId);
      const assigned =
        id.success &&
        (await database.user.findFirst({
          where: {
            id: id.data,
            role: 'PATIENT',
            assignedDoctors: { some: { doctorId: res.locals.userId } },
          },
          select: { id: true },
        }));
      if (!assigned)
        throw new ApiError(
          404,
          'PATIENT_NOT_FOUND',
          'Assigned patient not found.',
        );
      res.locals.reportUserId = assigned.id;
      next();
    },
    createReportsRouter(database, reportCache),
  );
  app.use(
    '/api/reports',
    session.authenticate,
    requireRole('PATIENT'),
    createReportsRouter(database, reportCache),
  );
  app.use('/api/auth', createAuthRouter(config, database, session));
  app.use(
    '/api/readings',
    session.authenticate,
    requireRole('PATIENT'),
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
