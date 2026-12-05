import type { PrismaClient } from '../generated/prisma/client';
import { todayInZone } from '../readings/validation';

export async function recordReminders(
  database: Pick<PrismaClient, '$executeRaw'>,
  scheduledAt: Date,
  timezone: string,
) {
  const date = todayInZone(scheduledAt, timezone);
  const count = await database.$executeRaw`
    INSERT INTO daily_reminders (user_id, reading_date)
    SELECT u.id, ${date}::date
    FROM users u
    LEFT JOIN glucose_readings r ON r.user_id = u.id AND r.reading_date = ${date}::date
    WHERE u.role = 'PATIENT' AND u.created_at <= ${scheduledAt.toISOString()}::timestamptz
    GROUP BY u.id
    HAVING count(r.id) < 4
    ON CONFLICT (user_id, reading_date) DO NOTHING
  `;
  return { date, count };
}
