import 'dotenv/config';
import { createApp } from './app';
import { parseEnvironment } from './config/env';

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

const server = createApp(result).listen(result.PORT, () => {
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
    clearTimeout(timeout);
    process.exit(0);
  });
}

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
