import { describe, it, expect, afterAll, beforeAll } from 'vitest';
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

async function aGlobalMealId(token: string): Promise<string> {
  const res = await request(app).get('/api/v1/meals?scope=global').set('Authorization', `Bearer ${token}`);
  return res.body.data.items[0].id as string;
}

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { startsWith: `test+${RUN}.` } } });
  await prisma.$disconnect();
});

describe('Diary', () => {
  let token: string;
  let mealId: string;

  beforeAll(async () => {
    token = await newUser('diary');
    mealId = await aGlobalMealId(token);
  });

  it('adds an entry and returns { entryId, meal, addedAt }', async () => {
    const res = await request(app)
      .post('/api/v1/diary')
      .set('Authorization', `Bearer ${token}`)
      .send({ mealId });
    expect(res.status).toBe(201);
    expect(res.body.data).toHaveProperty('entryId');
    expect(res.body.data).toHaveProperty('addedAt');
    expect(res.body.data.meal.id).toBe(mealId);
    expect(typeof res.body.data.meal.calories).toBe('number');
  });

  it('lists entries as an array', async () => {
    const res = await request(app).get('/api/v1/diary').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThanOrEqual(1);
  });

  it('computes a daily summary with remaining calories (backend-calculated)', async () => {
    const res = await request(app).get('/api/v1/diary/summary').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.totals.calories).toBeGreaterThan(0);
    expect(res.body.data).toHaveProperty('remaining');
    expect(res.body.data.goal).toBe(2000);
  });

  it('snapshot preserves history when the source meal changes', async () => {
    // Create a custom meal, log it, edit the meal, confirm the diary snapshot is unchanged.
    const create = await request(app)
      .post('/api/v1/meals')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Snapshot Test', category: 'Lunch', calories: 500 });
    const customId = create.body.data.id as string;
    const logged = await request(app)
      .post('/api/v1/diary')
      .set('Authorization', `Bearer ${token}`)
      .send({ mealId: customId });
    expect(logged.body.data.meal.calories).toBe(500);

    await request(app)
      .put(`/api/v1/meals/${customId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ calories: 9999 });

    const list = await request(app).get('/api/v1/diary').set('Authorization', `Bearer ${token}`);
    const entry = list.body.data.find((e: { entryId: string }) => e.entryId === logged.body.data.entryId);
    expect(entry.meal.calories).toBe(500); // snapshot unchanged
    await prisma.meal.delete({ where: { id: customId } });
  });

  it('enforces ownership on update/delete (404 for others)', async () => {
    const other = await newUser('diary-other');
    const mine = await request(app)
      .post('/api/v1/diary')
      .set('Authorization', `Bearer ${token}`)
      .send({ mealId });
    const entryId = mine.body.data.entryId as string;
    const del = await request(app).delete(`/api/v1/diary/${entryId}`).set('Authorization', `Bearer ${other}`);
    expect(del.status).toBe(404);
    const ok = await request(app).delete(`/api/v1/diary/${entryId}`).set('Authorization', `Bearer ${token}`);
    expect(ok.status).toBe(200);
  });

  it('rejects adding a non-existent meal', async () => {
    const res = await request(app)
      .post('/api/v1/diary')
      .set('Authorization', `Bearer ${token}`)
      .send({ mealId: randomUUID() });
    expect(res.status).toBe(404);
  });
});
