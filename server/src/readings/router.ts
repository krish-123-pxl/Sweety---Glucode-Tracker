import { Router, type Response } from 'express';
import type { Environment } from '../config/env';
import { ApiError } from '../errors';
import {
  Prisma,
  type GlucoseReading,
  type PrismaClient,
  type TimeSlot,
} from '../generated/prisma/client';
import { requireTrustedOrigin } from '../middleware/trusted-origin';
import { parseReading, parseReadingId } from './validation';

type ReadingsDatabase = Pick<PrismaClient, 'glucoseReading' | '$transaction'>;

function positiveInteger(
  value: unknown,
  fallback: number,
  max: number,
  name: string,
) {
  if (value === undefined) return fallback;
  if (
    typeof value !== 'string' ||
    !/^[1-9]\d*$/.test(value) ||
    Number(value) > max
  )
    throw new ApiError(
      400,
      'INVALID_PAGINATION',
      `Enter a ${name} between 1 and ${max}.`,
    );
  return Number(value);
}
type SessionResponse = Response<unknown, { userId: string }>;
const slotPhrases: Record<TimeSlot, string> = {
  MORNING_FASTING: 'a Morning fasting',
  AFTER_BREAKFAST: 'an After breakfast',
  AFTER_LUNCH: 'an After lunch',
  AFTER_DINNER: 'an After dinner',
};

function notFound() {
  return new ApiError(404, 'READING_NOT_FOUND', 'Reading not found.');
}

function serializeReading({
  id,
  readingDate,
  timeSlot,
  glucoseValue,
  createdAt,
  updatedAt,
}: GlucoseReading) {
  return {
    id,
    readingDate: readingDate.toISOString().slice(0, 10),
    timeSlot,
    glucoseValue,
    createdAt,
    updatedAt,
  };
}

async function saveReading(
  database: ReadingsDatabase,
  userId: string,
  data: ReturnType<typeof parseReading>,
  id?: string,
) {
  try {
    if (id)
      return await database.glucoseReading.update({
        where: { id, userId },
        data,
      });
    return await database.glucoseReading.create({ data: { ...data, userId } });
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError)) throw error;
    if (error.code === 'P2025') throw notFound();
    if (error.code === 'P2003')
      throw new ApiError(401, 'UNAUTHORIZED', 'Please sign in to continue.');
    if (error.code !== 'P2002') throw error;
    // The unique index enforces capacity atomically. Count only to choose the message.
    const otherReadings = await database.glucoseReading.count({
      where: {
        userId,
        readingDate: data.readingDate,
        ...(id ? { id: { not: id } } : {}),
      },
    });
    if (otherReadings >= 4)
      throw new ApiError(
        409,
        'DAILY_LIMIT',
        'You can add only 4 readings per day.',
      );
    throw new ApiError(
      409,
      'DUPLICATE_SLOT',
      `You already have ${slotPhrases[data.timeSlot]} reading for this date.`,
    );
  }
}

export function createReadingsRouter(
  config: Pick<Environment, 'CLIENT_ORIGIN' | 'APP_TIMEZONE'>,
  database: ReadingsDatabase,
) {
  const router = Router();
  const trustedOrigin = requireTrustedOrigin(config.CLIENT_ORIGIN);

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/', async (req, res: SessionResponse) => {
    const requested = positiveInteger(
      req.query.page,
      1,
      Number.MAX_SAFE_INTEGER,
      'page',
    );
    const limit = positiveInteger(req.query.limit, 20, 100, 'limit');
    const where = { userId: res.locals.userId };
    const result = await database.$transaction(
      async (tx) => {
        const total = await tx.glucoseReading.count({ where });
        const totalPages = Math.ceil(total / limit);
        const page = Math.min(requested, Math.max(1, totalPages));
        const rows = await tx.glucoseReading.findMany({
          where,
          orderBy: [{ readingDate: 'desc' }, { timeSlot: 'asc' }],
          skip: (page - 1) * limit,
          take: limit,
        });
        return {
          data: rows.map(serializeReading),
          pagination: { page, limit, total, totalPages },
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
    res.json(result);
  });

  router.get('/:id', async (req, res: SessionResponse) => {
    const reading = await database.glucoseReading.findUnique({
      where: { id: parseReadingId(req.params.id), userId: res.locals.userId },
    });
    if (!reading) throw notFound();
    res.json({ data: serializeReading(reading) });
  });

  router.post('/', trustedOrigin, async (req, res: SessionResponse) => {
    const data = parseReading(req.body, config.APP_TIMEZONE);
    const reading = await saveReading(database, res.locals.userId, data);
    res.status(201).json({ data: serializeReading(reading) });
  });

  router.put('/:id', trustedOrigin, async (req, res: SessionResponse) => {
    const id = parseReadingId(req.params.id);
    const data = parseReading(req.body, config.APP_TIMEZONE);
    const reading = await saveReading(database, res.locals.userId, data, id);
    res.json({ data: serializeReading(reading) });
  });

  router.delete('/:id', trustedOrigin, async (req, res: SessionResponse) => {
    const { count } = await database.glucoseReading.deleteMany({
      where: { id: parseReadingId(req.params.id), userId: res.locals.userId },
    });
    if (!count) throw notFound();
    res.status(204).end();
  });
  return router;
}
