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

describe('Water — /water/today', () => {
  it('starts at 0 and sets an absolute amount', async () => {
    const token = await newUser('water');
    const get0 = await request(app).get('/api/v1/water/today').set('Authorization', `Bearer ${token}`);
    expect(get0.body.data).toMatchObject({ amountMl: 0 });
    expect(get0.body.data.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const put = await request(app)
      .put('/api/v1/water/today')
      .set('Authorization', `Bearer ${token}`)
      .send({ amountMl: 750 });
    expect(put.body.data.amountMl).toBe(750);

    const get1 = await request(app).get('/api/v1/water/today').set('Authorization', `Bearer ${token}`);
    expect(get1.body.data.amountMl).toBe(750);
  });

  it('atomically increments via /add', async () => {
    const token = await newUser('water-add');
    await request(app).put('/api/v1/water/today').set('Authorization', `Bearer ${token}`).send({ amountMl: 200 });
    const add = await request(app)
      .post('/api/v1/water/today/add')
      .set('Authorization', `Bearer ${token}`)
      .send({ amountMl: 300 });
    expect(add.body.data.amountMl).toBe(500);
  });

  it('rejects invalid amounts', async () => {
    const token = await newUser('water-bad');
    const res = await request(app)
      .put('/api/v1/water/today')
      .set('Authorization', `Bearer ${token}`)
      .send({ amountMl: -10 });
    expect(res.status).toBe(400);
  });
});

describe('Weight tracking', () => {
  it('records weights and computes stats + BMI', async () => {
    const token = await newUser('weight');
    // Set height so BMI can be computed.
    await request(app).patch('/api/v1/users/me').set('Authorization', `Bearer ${token}`).send({ heightCm: 180 });

    await request(app).post('/api/v1/weight').set('Authorization', `Bearer ${token}`).send({ weightKg: 85, measuredAt: '2026-01-01' });
    await request(app).post('/api/v1/weight').set('Authorization', `Bearer ${token}`).send({ weightKg: 80, measuredAt: '2026-02-01' });

    const list = await request(app).get('/api/v1/weight').set('Authorization', `Bearer ${token}`);
    expect(list.body.data.items.length).toBe(2);

    const stats = await request(app).get('/api/v1/weight/stats').set('Authorization', `Bearer ${token}`);
    expect(stats.body.data.latest).toBe(80);
    expect(stats.body.data.change).toBe(-5);
    expect(stats.body.data.bmi).toBeCloseTo(24.7, 1);
    expect(stats.body.data.bmiCategory).toBe('normal');
  });

  it('enforces weight bounds (400)', async () => {
    const token = await newUser('weight-bad');
    const res = await request(app).post('/api/v1/weight').set('Authorization', `Bearer ${token}`).send({ weightKg: 0 });
    expect(res.status).toBe(400);
  });
});
