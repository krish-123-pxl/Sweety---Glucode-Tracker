import { Router, type Response } from 'express';
import { z } from 'zod';
import { calendarDateSchema } from '../calendar-date';
import { ApiError } from '../errors';
import type { PrismaClient } from '../generated/prisma/client';
import type { ReportCache } from './cache';

const querySchema = z.strictObject({ date: calendarDateSchema });
const monthlyQuery = querySchema.extend({
  include: z.literal('readings').optional(),
});
const periods = ['daily', 'month-to-date', 'monthly'] as const;
type Period = (typeof periods)[number];

function rangeFor(period: Period, date: string) {
  if (period === 'daily') return { startDate: date, endDate: date };
  const monthStart = date.slice(0, 7) + '-01';
  if (period === 'month-to-date')
    return { startDate: monthStart, endDate: date };
  const previousEnd = new Date(monthStart + 'T00:00:00Z');
  previousEnd.setUTCDate(0);
  const endDate = previousEnd.toISOString().slice(0, 10);
  return { startDate: endDate.slice(0, 7) + '-01', endDate };
}

function statistics(
  highest: number | null,
  lowest: number | null,
  sum: number,
  count: number,
) {
  return {
    highest,
    lowest,
    average: count ? Math.round((sum * 10) / count) / 10 : null,
    count,
  };
}

export function createReportsRouter(
  database: Pick<PrismaClient, 'glucoseReading' | 'user'>,
  cache?: ReportCache,
) {
  const router = Router();
  for (const period of periods) {
    router.get(
      '/' + period,
      async (
        req,
        res: Response<unknown, { userId: string; reportUserId?: string }>,
      ) => {
        const patientId = res.locals.reportUserId ?? res.locals.userId;
        res.set('Cache-Control', 'no-store');
        const query = (
          period === 'monthly' ? monthlyQuery : querySchema
        ).safeParse(req.query);
        if (!query.success)
          throw new ApiError(
            400,
            'INVALID_INPUT',
            'Supply a single date in YYYY-MM-DD format.',
          );
        const range = rangeFor(period, query.data.date);
        const includeChart =
          'include' in query.data && query.data.include === 'readings';
        // The previous month of January 0001 precedes every supported reading date.
        if (range.endDate.startsWith('0000')) {
          res.json({
            data: {
              ...range,
              ...statistics(null, null, 0, 0),
              ...(includeChart && { chart: [] }),
            },
          });
          return;
        }
        const where = {
          userId: patientId,
          readingDate: {
            gte: new Date(range.startDate + 'T00:00:00Z'),
            lte: new Date(range.endDate + 'T00:00:00Z'),
          },
        };
        let key: string | undefined;
        if (cache?.ready) {
          const owner = await database.user.findUnique({
            where: { id: patientId },
            select: { reportRevision: true },
          });
          if (owner) {
            key = [
              'sweety',
              'report',
              'v1',
              patientId,
              owner.reportRevision,
              period,
              range.startDate,
              range.endDate,
              includeChart ? 'chart' : 'summary',
            ].join(':');
            const hit = await cache.get(key).catch(() => null);
            if (hit !== null) {
              try {
                const body: unknown = JSON.parse(hit);
                res.json(body);
                return;
              } catch {
                /* Replace an unreadable entry on the next fill. */
              }
            }
          }
        }
        async function sendReport(data: object) {
          const body = { data };
          if (cache && key)
            await cache.put(key, JSON.stringify(body)).catch(() => undefined);
          res.json(body);
        }
        if (period === 'daily' || includeChart) {
          const readings = await database.glucoseReading.findMany({
            where,
            select: {
              id: true,
              readingDate: true,
              timeSlot: true,
              glucoseValue: true,
            },
            orderBy: [{ readingDate: 'asc' }, { timeSlot: 'asc' }],
          });
          const values = readings.map((row) => row.glucoseValue);
          const stats = statistics(
            values.length ? Math.max(...values) : null,
            values.length ? Math.min(...values) : null,
            values.reduce((sum, value) => sum + value, 0),
            values.length,
          );
          const detail = includeChart
            ? {
                chart: readings.map(
                  ({ readingDate, timeSlot, glucoseValue }) => ({
                    readingDate: readingDate.toISOString().slice(0, 10),
                    timeSlot,
                    glucoseValue,
                  }),
                ),
              }
            : {
                readings: readings.map(({ id, timeSlot, glucoseValue }) => ({
                  id,
                  timeSlot,
                  glucoseValue,
                })),
              };
          await sendReport({ ...range, ...stats, ...detail });
          return;
        }
        const totals = await database.glucoseReading.aggregate({
          where,
          _max: { glucoseValue: true },
          _min: { glucoseValue: true },
          _sum: { glucoseValue: true },
          _count: true,
        });
        await sendReport({
          ...range,
          ...statistics(
            totals._max.glucoseValue,
            totals._min.glucoseValue,
            totals._sum.glucoseValue ?? 0,
            totals._count,
          ),
        });
      },
    );
  }
  return router;
}
