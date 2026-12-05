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
    const doctorEmail = email.replace('@', '+doctor@');
    await tx.user.createMany({
      data: [
        {
          email: doctorEmail,
          name: 'Demo Doctor',
          role: 'DOCTOR',
          passwordHash,
        },
      ],
      skipDuplicates: true,
    });
    const doctor = await tx.user.findUniqueOrThrow({
      where: { email: doctorEmail },
    });
    if (
      doctor.role !== 'DOCTOR' ||
      !(await bcrypt.compare(demoPassword, doctor.passwordHash))
    ) {
      throw new Error('The demo doctor email belongs to an existing account.');
    }
    let count = 0;
    for (const patient of [
      { email, name: 'Demo User', offset: 0 },
      { email: email.replace('@', '+asha@'), name: 'Asha Patel', offset: -8 },
      { email: email.replace('@', '+dev@'), name: 'Dev Shah', offset: 14 },
      { email: email.replace('@', '+mira@'), name: 'Mira Das', offset: 6 },
    ]) {
      const created = await tx.user.createMany({
        data: [{ email: patient.email, name: patient.name, passwordHash }],
        skipDuplicates: true,
      });
      const user = await tx.user.findUniqueOrThrow({
        where: { email: patient.email },
      });
      if (
        user.role !== 'PATIENT' ||
        (!created.count &&
          !(await bcrypt.compare(demoPassword, user.passwordHash)))
      ) {
        throw new Error(
          'The demo patient email belongs to an existing account with different credentials or role.',
        );
      }
      await tx.doctorPatient.createMany({
        data: [{ doctorId: doctor.id, patientId: user.id }],
        skipDuplicates: true,
      });
      const added = await tx.glucoseReading.createMany({
        data: samples.map((sample) => ({
          ...sample,
          userId: user.id,
          glucoseValue: sample.glucoseValue + patient.offset,
        })),
        skipDuplicates: true,
      });
      count += added.count;
    }
    await tx.user.createMany({
      data: [
        {
          email: email.replace('@', '+unassigned@'),
          name: 'Unassigned Demo Patient',
          passwordHash,
        },
      ],
      skipDuplicates: true,
    });
    return { count };
  });
}
