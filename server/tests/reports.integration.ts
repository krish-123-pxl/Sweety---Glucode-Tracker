import request from 'supertest';
import { createApp } from '../src/app';
import { useTestDatabase } from './test-database';

const { database, emailFor, verifyTestDatabase } = useTestDatabase('reports');
const origin = 'http://localhost:5173';
const entries = new Map<string, string>();
const cache = {
  ready: true,
  get: jest.fn(async (key: string) => entries.get(key) ?? null),
  put: jest.fn(async (key: string, value: string) => {
    entries.set(key, value);
  }),
};
const app = createApp(
  {
    CLIENT_ORIGIN: origin,
    APP_TIMEZONE: 'Asia/Kolkata',
    JWT_SECRET: 'a'.repeat(64),
    NODE_ENV: 'test',
  },
  database,
  cache,
);
const owner = request.agent(app);
const other = request.agent(app);
const base = '/api/reports/';

beforeAll(async () => {
  await verifyTestDatabase();
  for (const [name, agent] of [
    ['owner', owner],
    ['other', other],
  ] as const) {
    await agent
      .post('/api/auth/register')
      .set('Origin', origin)
      .send({ name, email: emailFor(name), password: 'Test password!' })
      .expect(201);
    const fixtures =
      name === 'owner'
        ? [
            ['2024-02-01', 'MORNING_FASTING', 80],
            ['2024-02-15', 'AFTER_DINNER', 101],
            ['2024-02-15', 'MORNING_FASTING', 100],
            ['2024-02-15', 'AFTER_LUNCH', 100],
            ['2024-02-29', 'AFTER_DINNER', 140],
            ['2024-03-01', 'MORNING_FASTING', 220],
          ]
        : [['2024-02-15', 'MORNING_FASTING', 600]];
    for (const [readingDate, timeSlot, glucoseValue] of fixtures)
      await agent
        .post('/api/readings')
        .set('Origin', origin)
        .send({ readingDate, timeSlot, glucoseValue })
        .expect(201);
  }
});

test('reuses reports, isolates users and invalidates creates, edits and deletes across cache outages', async () => {
  const reading = {
    readingDate: '2024-01-17',
    timeSlot: 'AFTER_DINNER',
    glucoseValue: 111,
  };
  const path = base + 'daily?date=' + reading.readingDate;
  await owner.get(path).expect(200);
  cache.put.mockClear();
  await owner.get(path).expect(200);
  expect(cache.put).not.toHaveBeenCalled();
  cache.ready = false;
  const saved = await owner
    .post('/api/readings')
    .set('Origin', origin)
    .send(reading)
    .expect(201);
  cache.ready = true;
  expect((await owner.get(path)).body.data.highest).toBe(111);
  expect((await other.get(path)).body.data.count).toBe(0);
  const target = '/api/readings/' + saved.body.data.id;
  await owner
    .put(target)
    .set('Origin', origin)
    .send({ ...reading, glucoseValue: 155 })
    .expect(200);
  cache.get.mockRejectedValueOnce(new Error('disconnected'));
  cache.put.mockRejectedValueOnce(new Error('disconnected'));
  expect((await owner.get(path)).body.data.highest).toBe(155);
  await owner.delete(target).set('Origin', origin).expect(204);
  expect((await owner.get(path)).body.data.count).toBe(0);
});

test('a delayed cache fill cannot overwrite the report for a newer revision', async () => {
  const date = '2024-01-19';
  const path = base + 'daily?date=' + date;
  let release!: () => void;
  let started!: () => void;
  const paused = new Promise<void>((resolve) => {
    started = resolve;
  });
  const resume = new Promise<void>((resolve) => {
    release = resolve;
  });
  cache.put.mockImplementationOnce(async (key, value) => {
    started();
    await resume;
    entries.set(key, value);
  });
  const pending = owner
    .get(path)
    .expect(200)
    .then((response) => response.body.data.count);
  try {
    await paused;
    await owner
      .post('/api/readings')
      .set('Origin', origin)
      .send({
        readingDate: date,
        timeSlot: 'AFTER_LUNCH',
        glucoseValue: 121,
      })
      .expect(201);
    expect((await owner.get(path)).body.data.count).toBe(1);
  } finally {
    release();
    await pending;
  }
  expect((await owner.get(path)).body.data.count).toBe(1);
});

test('daily statistics use only the signed-in user and list readings in slot order', async () => {
  const { body } = await owner
    .get(base + 'daily?date=2024-02-15')
    .expect('Cache-Control', 'no-store')
    .expect(200);
  expect(body.data).toMatchObject({
    startDate: '2024-02-15',
    endDate: '2024-02-15',
    highest: 101,
    lowest: 100,
    average: 100.3,
    count: 3,
  });
  expect(body.data.readings).toEqual(
    ['MORNING_FASTING', 'AFTER_LUNCH', 'AFTER_DINNER'].map((timeSlot, i) => ({
      id: expect.any(String),
      timeSlot,
      glucoseValue: i === 2 ? 101 : 100,
    })),
  );
});

test.each([
  ['month-to-date', '2024-02-15', '2024-02-01', '2024-02-15', 101, 80, 95.3, 4],
  ['month-to-date', '2024-03-01', '2024-03-01', '2024-03-01', 220, 220, 220, 1],
  ['monthly', '2024-03-17', '2024-02-01', '2024-02-29', 140, 80, 104.2, 5],
  ['monthly', '2023-03-17', '2023-02-01', '2023-02-28', null, null, null, 0],
  ['monthly', '2024-01-01', '2023-12-01', '2023-12-31', null, null, null, 0],
])(
  '%s for %s uses inclusive calendar bounds',
  async (period, date, startDate, endDate, highest, lowest, average, count) => {
    await owner.get(base + period + '?date=' + date).expect(200, {
      data: { startDate, endDate, highest, lowest, average, count },
    });
  },
);

test('monthly chart contains only the owner’s readings in calendar and slot order', async () => {
  const { body } = await owner
    .get(base + 'monthly?date=2024-03-17&include=readings')
    .expect(200);
  expect(
    body.data.chart.map(
      (r: { readingDate: string; timeSlot: string; glucoseValue: number }) => [
        r.readingDate,
        r.timeSlot,
        r.glucoseValue,
      ],
    ),
  ).toEqual([
    ['2024-02-01', 'MORNING_FASTING', 80],
    ['2024-02-15', 'MORNING_FASTING', 100],
    ['2024-02-15', 'AFTER_LUNCH', 100],
    ['2024-02-15', 'AFTER_DINNER', 101],
    ['2024-02-29', 'AFTER_DINNER', 140],
  ]);
});

test('empty daily report includes an empty list', async () => {
  const date = '2024-02-14';
  await owner.get(base + 'daily?date=' + date).expect(200, {
    data: {
      startDate: date,
      endDate: date,
      highest: null,
      lowest: null,
      average: null,
      count: 0,
      readings: [],
    },
  });
});

test.each(['daily', 'month-to-date', 'monthly'])(
  '%s requires authentication and exactly one valid date',
  async (period) => {
    await request(app)
      .get(base + period + '?date=2024-02-01')
      .expect(401);
    for (const query of [
      '',
      '?date=2023-02-29',
      '?date=2024-02-01&date=2024-02-02',
      '?date=2024-02-01&userId=other',
    ])
      await owner.get(base + period + query).expect(400);
  },
);
