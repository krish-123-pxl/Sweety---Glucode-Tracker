import request from 'supertest';
import { demoPassword, seedDemo } from '../prisma/demo-data';
import { createApp } from '../src/app';
import { useTestDatabase } from './test-database';

const { database, verifyTestDatabase, emailFor } = useTestDatabase('seed');
const origin = 'http://localhost:5173';
const zone = 'Asia/Kolkata';
const app = createApp(
  {
    CLIENT_ORIGIN: origin,
    APP_TIMEZONE: zone,
    JWT_SECRET: 'a'.repeat(64),
    NODE_ENV: 'test',
  },
  database,
);
beforeAll(verifyTestDatabase);

test.each([
  ['2024-02-29T19:00:00Z', '2024-03-01', '2024-02-01', '2024-02-29'],
  ['2024-12-31T19:00:00Z', '2025-01-01', '2024-12-01', '2024-12-31'],
])(
  'seeded reports and login survive a repeat run at %s',
  async (instant, today, start, end) => {
    const email = emailFor(today);
    const run = () => seedDemo(database, zone, new Date(instant), email);
    expect((await run()).count).toBe(5);
    const agent = request.agent(app);
    await agent
      .post('/api/auth/login')
      .set('Origin', origin)
      .send({ email, password: demoPassword })
      .expect(200);
    const before = await agent.get('/api/readings').expect(200);
    expect((await run()).count).toBe(0);
    await agent.get('/api/readings').expect(200, before.body);
    const daily = await agent
      .get('/api/reports/daily?date=' + today)
      .expect(200);
    expect(daily.body.data).toMatchObject({
      count: 3,
      highest: 132,
      lowest: 101,
      average: 119,
    });
    await agent.get('/api/reports/monthly?date=' + today).expect(200, {
      data: {
        startDate: start,
        endDate: end,
        count: 2,
        highest: 135,
        lowest: 96,
        average: 115.5,
      },
    });
  },
);

test('seeding preserves an existing account with different credentials', async () => {
  const email = emailFor('collision');
  await request(app)
    .post('/api/auth/register')
    .set('Origin', origin)
    .send({ name: 'Existing', email, password: 'Another test password!' })
    .expect(201);
  await expect(seedDemo(database, zone, new Date(), email)).rejects.toThrow(
    'different credentials',
  );
  const user = await database.user.findUniqueOrThrow({
    where: { email },
    include: { readings: true },
  });
  expect(user.name).toBe('Existing');
  expect(user.readings).toEqual([]);
});
