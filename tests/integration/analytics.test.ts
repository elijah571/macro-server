import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/shared/infrastructure/prisma.js';

const app = createApp();
const RUN = randomUUID().slice(0, 8);
const emailFor = (l: string) => `test+${RUN}.${l}@example.test`;
const PASSWORD = 'CorrectHorse9!';

async function newUser(label: string): Promise<string> {
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({ name: label, email: emailFor(label), password: PASSWORD });
  return res.body.data.accessToken as string;
}

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { startsWith: `test+${RUN}.` } } });
  await prisma.$disconnect();
});

describe('Analytics dashboard', () => {
  it('aggregates diary + water + goals and reflects new logs immediately', async () => {
    const token = await newUser('dash');
    const auth = { Authorization: `Bearer ${token}` };

    const meal = (await request(app).get('/api/v1/meals?scope=global').set(auth)).body.data.items[0];

    const before = await request(app).get('/api/v1/analytics/dashboard').set(auth);
    expect(before.body.data.calories.consumed).toBe(0);
    expect(before.body.data.calories.goal).toBe(2000);

    await request(app).post('/api/v1/diary').set(auth).send({ mealId: meal.id });
    await request(app).put('/api/v1/water/today').set(auth).send({ amountMl: 500 });

    // Cache must be invalidated by the mutations above.
    const after = await request(app).get('/api/v1/analytics/dashboard').set(auth);
    expect(after.body.data.calories.consumed).toBe(meal.calories);
    expect(after.body.data.water.amountMl).toBe(500);
    expect(after.body.data.mealsLogged).toBe(1);
  });

  it('returns weekly and monthly ranges with per-day buckets', async () => {
    const token = await newUser('range');
    const weekly = await request(app).get('/api/v1/analytics/weekly').set('Authorization', `Bearer ${token}`);
    expect(weekly.status).toBe(200);
    expect(weekly.body.data.days).toBe(7);
    expect(weekly.body.data.perDay).toHaveLength(7);
    expect(weekly.body.data).toHaveProperty('goalAchievementPercent');
  });
});
