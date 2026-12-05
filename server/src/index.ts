import 'dotenv/config';
import { createApp } from './app';
import { parseEnvironment } from './config/env';
import { createDatabaseClient } from './db/client';
import { connectReportCache } from './reports/cache';

const result = (() => {
  try {
    return parseEnvironment(process.env);
  } catch {
    console.error(
      'Invalid server configuration. Check the variables in server/.env.example.',
    );
    process.exit(1);
  }
})();

const database = createDatabaseClient(result.DATABASE_URL);
const cache = result.REDIS_URL
  ? connectReportCache(result.REDIS_URL, result.REPORT_CACHE_TTL_SECONDS)
  : undefined;
const server = createApp(result, database, cache).listen(result.PORT, () => {
  console.info(`Sweety API listening on port ${result.PORT}`);
});

server.on('error', () => {
  console.error('Unable to start the HTTP server. Check the configured port.');
  process.exitCode = 1;
});

function shutdown() {
  const timeout = setTimeout(() => process.exit(1), 10_000);
  timeout.unref();
  server.close(() => {
    cache?.close();
    database.$disconnect().then(
      () => {
        clearTimeout(timeout);
        process.exit(0);
      },
      () => {
        console.error('Unable to close the database connection.');
        process.exit(1);
      },
    );
  });
}

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
