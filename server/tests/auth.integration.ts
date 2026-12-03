import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { createApp } from '../src/app';
import { createDatabaseClient } from '../src/db/client';

const databaseUrl = process.env.TEST_DATABASE_URL;
if (
  !databaseUrl ||
  !/^\/[a-z0-9_]+_test$/i.test(new URL(databaseUrl).pathname)
) {
  throw new Error(
    'Set TEST_DATABASE_URL to a dedicated PostgreSQL database ending in _test.',
  );
}

const database = createDatabaseClient(databaseUrl);
const config = {
  CLIENT_ORIGIN: 'http://localhost:5173',
  NODE_ENV: 'test',
  JWT_SECRET: 'a'.repeat(64),
} as const;
const app = createApp(config, database);
const runPrefix = `auth-${randomUUID()}-`;
const password = 'Test password!';
const emailFor = (suffix: string) => `${runPrefix}${suffix}@example.test`;
let verifiedTestDatabase = false;

beforeAll(async () => {
  const [target] = await database.$queryRaw<
    { name: string }[]
  >`SELECT current_database() AS name`;
  if (!target?.name.endsWith('_test'))
    throw new Error(
      'Authentication tests require the dedicated test database.',
    );
  verifiedTestDatabase = true;
});

afterAll(async () => {
  try {
    if (verifiedTestDatabase) {
      await database.user.deleteMany({
        where: { email: { startsWith: runPrefix } },
      });
    }
  } finally {
    await database.$disconnect();
  }
});

test('registers with a hash, returns only the profile, and clears the cookie on logout', async () => {
  const agent = request.agent(app);
  const email = emailFor('signup');
  const registration = await agent
    .post('/api/auth/register')
    .set('Origin', config.CLIENT_ORIGIN)
    .send({ name: '  Jamie  ', email: `  ${email.toUpperCase()}  `, password })
    .expect(201);
  expect(registration.body.data).toEqual({
    id: expect.any(String),
    name: 'Jamie',
    email,
  });
  const cookie = registration.headers['set-cookie']?.[0];
  expect(cookie).toMatch(/^sweety_session=/);
  expect(cookie).toContain('HttpOnly');
  expect(cookie).toContain('SameSite=Lax');
  expect(cookie).toContain('Path=/api');
  expect(cookie).toContain('Max-Age=3600');

  const stored = await database.user.findUniqueOrThrow({ where: { email } });
  expect(stored.passwordHash).not.toBe(password);
  expect(await bcrypt.compare(password, stored.passwordHash)).toBe(true);

  const profile = await agent.get('/api/auth/me').expect(200);
  expect(profile.body).toEqual(registration.body);
  expect(profile.headers['cache-control']).toBe('no-store');

  const signOut = await agent
    .post('/api/auth/logout')
    .set('Origin', config.CLIENT_ORIGIN)
    .expect(204);
  expect(signOut.headers['set-cookie']?.[0]).toMatch(/^sweety_session=;/);
  await agent.get('/api/auth/me').expect(401);
});

test('allows only one registration for concurrently submitted equivalent emails', async () => {
  const email = emailFor('duplicate');
  const attempts = await Promise.all(
    [email, email.toUpperCase()].map((candidate) =>
      request(app)
        .post('/api/auth/register')
        .set('Origin', config.CLIENT_ORIGIN)
        .send({ name: 'Jamie', email: candidate, password }),
    ),
  );
  expect(attempts.map(({ status }) => status).sort()).toEqual([201, 409]);
  expect(attempts.find(({ status }) => status === 409)?.body.error.code).toBe(
    'EMAIL_IN_USE',
  );
  expect(await database.user.count({ where: { email } })).toBe(1);
});

test('logs in with a normalized email and keeps invalid credentials indistinguishable', async () => {
  const email = emailFor('login');
  const user = await database.user.create({
    data: {
      name: 'Jamie',
      email,
      passwordHash: await bcrypt.hash(password, 12),
    },
  });
  const agent = request.agent(app);
  const login = await agent
    .post('/api/auth/login')
    .set('Origin', config.CLIENT_ORIGIN)
    .send({ email: email.toUpperCase(), password })
    .expect(200);
  expect(login.body.data).toEqual({ id: user.id, name: user.name, email });
  await agent.get('/api/auth/me').expect(200, login.body);

  const invalid = await Promise.all(
    [email, emailFor('missing')].map((candidate) =>
      request(app)
        .post('/api/auth/login')
        .set('Origin', config.CLIENT_ORIGIN)
        .send({ email: candidate, password: 'incorrect' })
        .expect(401),
    ),
  );
  expect(invalid[0]?.body).toEqual(invalid[1]?.body);
  expect(invalid[0]?.body.error.code).toBe('INVALID_CREDENTIALS');
  expect(invalid[0]?.headers['set-cookie']).toBeUndefined();
});

test('rejects passwords beyond bcrypt’s UTF-8 byte limit', async () => {
  const result = await request(app)
    .post('/api/auth/register')
    .set('Origin', config.CLIENT_ORIGIN)
    .send({
      name: 'Jamie',
      email: emailFor('oversized'),
      password: '🙂'.repeat(19),
    })
    .expect(400);
  expect(result.body.error.code).toBe('INVALID_INPUT');
  expect(result.body.error.message).toContain('72 UTF-8 bytes');
});

test('requires a valid, unexpired session cookie for profile requests', async () => {
  const expired = jwt.sign({}, Buffer.from(config.JWT_SECRET, 'hex'), {
    algorithm: 'HS256',
    subject: randomUUID(),
    issuer: 'sweety-api',
    audience: 'sweety-web',
    expiresIn: -1,
  });
  await request(app).get('/api/auth/me').expect(401);
  await request(app)
    .get('/api/auth/me')
    .set('Cookie', 'sweety_session=invalid')
    .expect(401);
  const result = await request(app)
    .get('/api/auth/me')
    .set('Cookie', `sweety_session=${expired}`)
    .expect(401);
  expect(result.body.error.code).toBe('UNAUTHORIZED');
});

test.each(['register', 'login', 'logout'])(
  'rejects %s from other origins or without an Origin header',
  async (endpoint) => {
    await request(app)
      .post(`/api/auth/${endpoint}`)
      .set('Origin', 'https://untrusted.example')
      .expect(403);
    await request(app).post(`/api/auth/${endpoint}`).expect(403);
  },
);

test('sets Secure on production session cookies', async () => {
  const production = createApp({ ...config, NODE_ENV: 'production' }, database);
  const response = await request(production)
    .post('/api/auth/register')
    .set('Origin', config.CLIENT_ORIGIN)
    .send({ name: 'Jamie', email: emailFor('secure'), password })
    .expect(201);
  expect(response.headers['set-cookie']?.[0]).toMatch(/; Secure(?:;|$)/);
});

test('limits repeated authentication attempts', async () => {
  const freshApp = createApp(config, database);
  for (let count = 0; count < 20; count++) {
    await request(freshApp)
      .post('/api/auth/login')
      .set('Origin', config.CLIENT_ORIGIN)
      .send({})
      .expect(400);
  }
  const limited = await request(freshApp)
    .post('/api/auth/login')
    .set('Origin', config.CLIENT_ORIGIN)
    .send({})
    .expect(429);
  expect(limited.body.error.code).toBe('TOO_MANY_REQUESTS');
  expect(limited.headers['retry-after']).toBeDefined();
});
