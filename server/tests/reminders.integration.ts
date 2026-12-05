import { recordReminders } from '../src/reminders/process';
import { useTestDatabase } from './test-database';

const { database, verifyTestDatabase, emailFor } = useTestDatabase('reminders');

test('checks the scheduled local day and records incomplete patients once across concurrent runs', async () => {
  await verifyTestDatabase();
  const scheduledAt = new Date('2020-03-01T02:30:00Z');
  const readingDate = new Date('2020-02-29T00:00:00Z');
  const ids: string[] = [];
  for (const [index, count] of [0, 3, 4, 0, 0].entries()) {
    const user = await database.user.create({
      data: {
        name: 'Reminder fixture',
        role: index === 4 ? 'DOCTOR' : 'PATIENT',
        email: emailFor(String(index)),
        passwordHash: 'unused',
      },
    });
    const created = new Date(
      scheduledAt.getTime() + (index === 3 ? 1000 : -1000),
    );
    await database.$executeRaw`UPDATE users SET created_at = ${created.toISOString()}::timestamptz WHERE id = ${user.id}::uuid`;
    ids.push(user.id);
    for (const slot of (
      [
        'MORNING_FASTING',
        'AFTER_BREAKFAST',
        'AFTER_LUNCH',
        'AFTER_DINNER',
      ] as const
    ).slice(0, count)) {
      await database.glucoseReading.create({
        data: {
          userId: user.id,
          readingDate,
          timeSlot: slot,
          glucoseValue: 100,
        },
      });
    }
  }
  const run = () =>
    database.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL TIME ZONE 'Asia/Kolkata'`;
      return recordReminders(tx, scheduledAt, 'America/New_York');
    });
  const results = await Promise.all([run(), run()]);
  expect(results.map((r) => r.date)).toEqual(['2020-02-29', '2020-02-29']);
  const logs = await database.dailyReminder.findMany({
    where: { userId: { in: ids }, readingDate },
  });
  expect(logs.map((log) => log.userId).sort()).toEqual(ids.slice(0, 2).sort());
  expect((await run()).count).toBe(0);
});
