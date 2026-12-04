import request from 'supertest';
import express from 'express';
import { createApp } from '../src/app';
import { createDatabaseClient } from '../src/db/client';
import { errorHandler } from '../src/middleware/error-handler';

const database = createDatabaseClient('postgresql://localhost/sweety_test');
const app = createApp(
  {
    CLIENT_ORIGIN: 'http://localhost:5173',
    APP_TIMEZONE: 'Asia/Kolkata',
    NODE_ENV: 'test',
    JWT_SECRET: 'a'.repeat(64),
  },
  database,
);

test('health endpoint responds with service status and security headers', async () => {
  const response = await request(app).get('/api/health');
  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    data: { status: 'ok', service: 'sweety-api' },
  });
  expect(response.headers['x-content-type-options']).toBe('nosniff');
  expect(response.headers['x-powered-by']).toBeUndefined();
});

test('unknown endpoints use the standard error response', async () => {
  const response = await request(app).get('/api/missing');
  expect(response.status).toBe(404);
  expect(response.body.error.code).toBe('NOT_FOUND');
});

test('malformed JSON returns a safe validation error', async () => {
  const response = await request(app)
    .post('/api/missing')
    .set('Content-Type', 'application/json')
    .send('{');
  expect(response.status).toBe(400);
  expect(response.body.error.code).toBe('INVALID_JSON');
});

test('oversized JSON returns 413', async () => {
  const response = await request(app)
    .post('/api/missing')
    .send({ value: 'a'.repeat(17_000) });
  expect(response.status).toBe(413);
  expect(response.body.error.code).toBe('PAYLOAD_TOO_LARGE');
});

test('unexpected exceptions never expose internal error details', async () => {
  const failingApp = express();
  failingApp.get('/', () => {
    throw new Error('private database credentials');
  });
  failingApp.use(errorHandler);
  const response = await request(failingApp).get('/');
  expect(response.status).toBe(500);
  expect(response.body).toEqual({
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' },
  });
});

test('CORS permits only the configured browser origin', async () => {
  const response = await request(app)
    .get('/api/health')
    .set('Origin', 'https://untrusted.example');
  expect(response.headers['access-control-allow-origin']).toBe(
    'http://localhost:5173',
  );
  expect(response.headers['access-control-allow-credentials']).toBe('true');
});
