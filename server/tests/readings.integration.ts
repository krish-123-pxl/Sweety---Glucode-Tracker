import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app';
import { useTestDatabase } from './test-database';

const { database, emailFor, verifyTestDatabase } = useTestDatabase('readings');
const origin = 'http://localhost:5173';
const app = createApp(
  {
    CLIENT_ORIGIN: origin,
    APP_TIMEZONE: 'Asia/Kolkata',
    JWT_SECRET: 'a'.repeat(64),
    NODE_ENV: 'test',
  },
  database,
);
const owner = request.agent(app);
const other = request.agent(app);
const base = '/api/readings';
const emptyPage = {
  data: [],
  pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
};
const input = {
  readingDate: '2024-02-29',
  timeSlot: 'AFTER_LUNCH',
  glucoseValue: 40,
};
const ids: string[] = [];
const add = (data = input) => owner.post(base).set('Origin', origin).send(data);

beforeAll(async () => {
  await verifyTestDatabase();
  for (const [name, agent] of [
    ['owner', owner],
    ['other', other],
  ] as const) {
    const { body } = await agent
      .post('/api/auth/register')
      .set('Origin', origin)
      .send({ name, email: emailFor(name), password: 'Test password!' })
      .expect(201);
    ids.push(body.data.id);
  }
});
afterEach(async () => {
  if (ids.length === 0) return;
  await database.glucoseReading.deleteMany({ where: { userId: { in: ids } } });
});

test('creates, lists in calendar and slot order, retrieves, edits and deletes a reading', async () => {
  await owner.get(base).expect(200, emptyPage);
  const { body } = await add().expect(201);
  expect(body.data).toMatchObject(input);
  const path = `${base}/${body.data.id}`;
  await owner.get(path).expect(200, body);
  const morning = await add({
    ...input,
    timeSlot: 'MORNING_FASTING',
    glucoseValue: 600,
  }).expect(201);
  const nextDay = await add({ ...input, readingDate: '2024-03-01' }).expect(
    201,
  );
  const history = await owner.get(base).expect(200);
  const first = await owner.get(base + '?page=1&limit=2').expect(200);
  expect(first.body).toEqual({
    data: [nextDay.body.data, morning.body.data],
    pagination: { page: 1, limit: 2, total: 3, totalPages: 2 },
  });
  await owner.get(base + '?page=99&limit=2').expect(200, {
    data: [body.data],
    pagination: { page: 2, limit: 2, total: 3, totalPages: 2 },
  });
  expect(history.headers['cache-control']).toBe('no-store');
  expect(history.body.data).toEqual([
    nextDay.body.data,
    morning.body.data,
    body.data,
  ]);
  const edited = {
    readingDate: '2024-03-02',
    timeSlot: 'AFTER_DINNER',
    glucoseValue: 120,
  };
  const update = await owner
    .put(path)
    .set('Origin', origin)
    .send(edited)
    .expect(200);
  expect(update.body.data).toMatchObject({ ...edited, id: body.data.id });
  await owner.get(path).expect(200, update.body);
  await owner.delete(path).set('Origin', origin).expect(204);
  await owner.get(path).expect(404);
});

test.each(['page=0', 'page=1.5', 'limit=101', 'limit=-1', 'page=1&page=2'])(
  'rejects invalid pagination %s',
  async (query) => {
    await owner.get(base + '?' + query).expect(400);
  },
);

test('scopes every operation to the session owner and rejects a supplied userId', async () => {
  const { body } = await add().expect(201);
  const path = `${base}/${body.data.id}`;
  await other.get(base).expect(200, emptyPage);
  await other
    .post(base)
    .set('Origin', origin)
    .send({ ...input, userId: ids[0] })
    .expect(400);
  await other.post(base).set('Origin', origin).send(input).expect(201);
  await other.get(path).expect(404);
  await other
    .put(path)
    .set('Origin', origin)
    .send({ ...input, glucoseValue: 500 })
    .expect(404);
  await other.delete(path).set('Origin', origin).expect(404);
  await owner.get(path).expect(200, body);
});

test('permits one simultaneous submission per slot and returns the duplicate slot label', async () => {
  const responses = await Promise.all([add(), add()]);
  expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
  expect(responses.find((r) => r.status === 409)?.body.error).toEqual({
    code: 'DUPLICATE_SLOT',
    message: 'You already have an After lunch reading for this date.',
  });
  expect((await owner.get(base)).body.data).toHaveLength(1);
});

test('enforces four per day while allowing edits to a reading on a full day', async () => {
  const { body } = await add().expect(201);
  const path = `${base}/${body.data.id}`;
  for (const timeSlot of [
    'MORNING_FASTING',
    'AFTER_BREAKFAST',
    'AFTER_DINNER',
  ]) {
    await add({ ...input, timeSlot }).expect(201);
  }
  const fullDay = {
    error: {
      code: 'DAILY_LIMIT',
      message: 'You can add only 4 readings per day.',
    },
  };
  await add().expect(409, fullDay);
  await owner
    .put(path)
    .set('Origin', origin)
    .send({ ...input, glucoseValue: 600 })
    .expect(200);
  await owner
    .put(path)
    .set('Origin', origin)
    .send({ ...input, timeSlot: 'MORNING_FASTING' })
    .expect(409, {
      error: {
        code: 'DUPLICATE_SLOT',
        message: 'You already have a Morning fasting reading for this date.',
      },
    });
  const outside = await add({ ...input, readingDate: '2024-03-01' }).expect(
    201,
  );
  const outsidePath = `${base}/${outside.body.data.id}`;
  await owner
    .put(outsidePath)
    .set('Origin', origin)
    .send(input)
    .expect(409, fullDay);
  await owner.get(outsidePath).expect(200, outside.body);
});

test('rejects invalid creates and edits without changing the stored reading', async () => {
  const { body } = await add().expect(201);
  const path = `${base}/${body.data.id}`;
  for (const [invalid, message] of [
    [{ glucoseValue: null }, 'Please enter a glucose value.'],
    [{ glucoseValue: 40.5 }, 'Value must be between 40 and 600 mg/dl.'],
    [{ readingDate: '9999-12-31' }, 'Date cannot be in the future.'],
    [
      { readingDate: '2024-02-30' },
      'Please enter a valid date in YYYY-MM-DD format.',
    ],
    [{ timeSlot: 'MIDNIGHT' }, 'Please select a valid time slot.'],
  ] as const) {
    const payload = { ...input, ...invalid };
    const expected = { error: { code: 'INVALID_INPUT', message } };
    await owner
      .post(base)
      .set('Origin', origin)
      .send(payload)
      .expect(400, expected);
    await owner
      .put(path)
      .set('Origin', origin)
      .send(payload)
      .expect(400, expected);
  }
  await owner.get(path).expect(200, body);
});

test('protects all routes, checks write origins and validates reading IDs', async () => {
  const anon = request(app);
  const path = `${base}/${randomUUID()}`;
  for (const req of [
    anon.get(base),
    anon.get(path),
    anon.post(base),
    anon.put(path),
    anon.delete(path),
  ]) {
    await req.set('Origin', origin).expect(401);
  }
  for (const req of [owner.post(base), owner.put(path), owner.delete(path)]) {
    await req.set('Origin', 'https://other.example').expect(403);
  }
  await owner.get(`${base}/invalid`).expect(400);
  await owner.get(path).expect(404);
});
