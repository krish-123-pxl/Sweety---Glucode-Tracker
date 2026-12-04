import { randomUUID } from 'node:crypto';
import { createDatabaseClient } from '../src/db/client';

// Each suite verifies the connected database before creating its fixtures.
export function useTestDatabase(suite: string) {
  const url = process.env.TEST_DATABASE_URL;
  if (!url || !/^\/[a-z0-9_]+_test$/i.test(new URL(url).pathname)) {
    throw new Error(
      'Set TEST_DATABASE_URL to a dedicated PostgreSQL database ending in _test.',
    );
  }
  const database = createDatabaseClient(url);
  const prefix = `${suite}-${randomUUID()}-`;
  let verified = false;
  async function verifyTestDatabase() {
    const [target] = await database.$queryRaw<
      { name: string }[]
    >`SELECT current_database() AS name`;
    if (!target?.name.endsWith('_test'))
      throw new Error('A dedicated test database is required.');
    verified = true;
  }
  afterAll(async () => {
    try {
      if (verified)
        await database.user.deleteMany({
          where: { email: { startsWith: prefix } },
        });
    } finally {
      await database.$disconnect();
    }
  });
  return {
    database,
    verifyTestDatabase,
    emailFor: (name: string) => `${prefix}${name}@example.test`,
  };
}
