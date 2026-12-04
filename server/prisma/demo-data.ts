import bcrypt from 'bcrypt';
import type { PrismaClient, TimeSlot } from '../src/generated/prisma/client';
import { todayInZone } from '../src/readings/validation';

export const demoEmail = 'demo@sweety.example';
export const demoPassword = 'Sweety-Demo-Only!';

export async function seedDemo(
  database: PrismaClient,
  timeZone: string,
  now = new Date(),
  email = demoEmail,
) {
  const today = new Date(todayInZone(now, timeZone) + 'T00:00:00Z');
  const monthStart = new Date(today);
  monthStart.setUTCDate(1);
  const previousEnd = new Date(monthStart);
  previousEnd.setUTCDate(0);
  const previousStart = new Date(previousEnd);
  previousStart.setUTCDate(1);
  const samples: {
    readingDate: Date;
    timeSlot: TimeSlot;
    glucoseValue: number;
  }[] = [
    {
      readingDate: previousStart,
      timeSlot: 'MORNING_FASTING',
      glucoseValue: 96,
    },
    { readingDate: previousEnd, timeSlot: 'AFTER_DINNER', glucoseValue: 135 },
    { readingDate: monthStart, timeSlot: 'AFTER_BREAKFAST', glucoseValue: 124 },
    { readingDate: today, timeSlot: 'MORNING_FASTING', glucoseValue: 101 },
    { readingDate: today, timeSlot: 'AFTER_LUNCH', glucoseValue: 132 },
  ];
  const passwordHash = await bcrypt.hash(demoPassword, 12);
  return database.$transaction(async (tx) => {
    const created = await tx.user.createMany({
      data: [{ email, name: 'Demo User', passwordHash }],
      skipDuplicates: true,
    });
    const user = await tx.user.findUniqueOrThrow({ where: { email } });
    if (
      !created.count &&
      !(await bcrypt.compare(demoPassword, user.passwordHash))
    ) {
      throw new Error(
        'The demo email belongs to an existing account with different credentials.',
      );
    }
    return tx.glucoseReading.createMany({
      data: samples.map((sample) => ({ ...sample, userId: user.id })),
      skipDuplicates: true,
    });
  });
}
