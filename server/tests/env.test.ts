import { parseEnvironment } from '../src/config/env';

const requiredVariables = {
  CLIENT_ORIGIN: 'http://localhost:5173',
  DATABASE_URL: 'postgresql://localhost/sweety_test',
  JWT_SECRET: 'a'.repeat(64),
};

test('configuration defaults to the documented timezone and port', () => {
  expect(parseEnvironment(requiredVariables)).toMatchObject({
    PORT: 3000,
    APP_TIMEZONE: 'Asia/Kolkata',
    NODE_ENV: 'development',
  });
});

test.each([
  { PORT: '0' },
  { PORT: '65536' },
  { PORT: 'abc' },
  { NODE_ENV: 'invalid' },
  { CLIENT_ORIGIN: 'file:///tmp' },
  { CLIENT_ORIGIN: 'http://localhost:5173/path' },
  { APP_TIMEZONE: 'invalid/timezone' },
  { DATABASE_URL: 'https://example.test/sweety' },
  { DATABASE_URL: undefined },
  { JWT_SECRET: 'not-a-hex-secret' },
  { JWT_SECRET: undefined },
])('rejects invalid configuration: %j', (invalid) => {
  expect(() =>
    parseEnvironment({ ...requiredVariables, ...invalid }),
  ).toThrow();
});

test('requires an explicit client origin', () => {
  expect(() =>
    parseEnvironment({ ...requiredVariables, CLIENT_ORIGIN: undefined }),
  ).toThrow();
});
