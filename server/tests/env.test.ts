import { parseEnvironment } from '../src/config/env';

test('configuration defaults to the documented timezone and port', () => {
  expect(
    parseEnvironment({ CLIENT_ORIGIN: 'http://localhost:5173' }),
  ).toMatchObject({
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
])('rejects invalid configuration: %j', (invalid) => {
  expect(() =>
    parseEnvironment({ CLIENT_ORIGIN: 'http://localhost:5173', ...invalid }),
  ).toThrow();
});

test('requires an explicit client origin', () => {
  expect(() => parseEnvironment({})).toThrow();
});
