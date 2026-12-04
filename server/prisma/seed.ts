import 'dotenv/config';
import { createDatabaseClient } from '../src/db/client';
import { seedDemo } from './demo-data';

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url || process.env.NODE_ENV === 'production')
    throw new Error(
      'Configure a development DATABASE_URL to seed the demo account.',
    );
  const database = createDatabaseClient(url);
  try {
    const result = await seedDemo(
      database,
      process.env.APP_TIMEZONE || 'Asia/Kolkata',
    );
    console.log(`Demo account ready. Added ${result.count} sample readings.`);
  } finally {
    await database.$disconnect();
  }
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
