import 'dotenv/config';
import { Queue, Worker } from 'bullmq';
import Redis from 'ioredis';
import { reminderEnvironment } from '../config/env';
import { createDatabaseClient } from '../db/client';
import { recordReminders } from './process';

async function main() {
  const config = reminderEnvironment.parse(process.env);
  const [hour, minute] = config.REMINDER_TIME.split(':').map(Number);
  const database = createDatabaseClient(config.DATABASE_URL);
  const connection = new Redis(config.REMINDER_REDIS_URL, {
    maxRetriesPerRequest: null,
  });
  const name = 'sweety-daily-reminders';
  const queue = new Queue(name, { connection });
  const worker = new Worker(
    name,
    async (job) => {
      // BullMQ preserves the scheduled occurrence in prevMillis across retries.
      if (!job.opts.prevMillis) throw new Error('Missing scheduled time');
      const { date, count } = await recordReminders(
        database,
        new Date(job.opts.prevMillis),
        job.data.timezone,
      );
      console.info(`Daily reminders for ${date}: ${count} new log entries.`);
    },
    { connection, autorun: false },
  );
  queue.on('error', () => console.error('Reminder queue connection error.'));
  worker.on('error', () => console.error('Reminder worker connection error.'));
  worker.on('failed', (_job, error) =>
    console.error('Daily reminder job failed.', error.name),
  );
  let closing = false;
  async function close() {
    if (closing) return;
    closing = true;
    try {
      await worker.close();
      await queue.close();
    } finally {
      connection.disconnect();
      await database.$disconnect();
    }
  }
  process.once('SIGTERM', () => void close());
  process.once('SIGINT', () => void close());
  try {
    await queue.upsertJobScheduler(
      'daily',
      { pattern: `${minute} ${hour} * * *`, tz: config.APP_TIMEZONE },
      {
        name: 'check-readings',
        data: { timezone: config.APP_TIMEZONE },
        opts: {
          attempts: 4,
          backoff: { type: 'exponential', delay: 5000 },
          removeOnComplete: 30,
          removeOnFail: 100,
        },
      },
    );
    if (!closing) {
      console.info(
        `Daily reminders scheduled for ${config.REMINDER_TIME} (${config.APP_TIMEZONE}).`,
      );
      await worker.run();
    }
  } finally {
    await close();
  }
}

main().catch(() => {
  console.error(
    'Reminder worker stopped. Check worker configuration, PostgreSQL migrations and Redis connectivity/version.',
  );
  process.exitCode = 1;
});
