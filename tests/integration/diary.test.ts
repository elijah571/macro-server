import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/shared/infrastructure/prisma.js';
import { serializeMeal } from '../../src/modules/meals/meals.types.js';
import { signAccessToken } from '../../src/shared/security/tokens.js';
import { Prisma } from '@prisma/client';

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

  it('edits an entry (change meal + time) and blocks editing someone else\'s (IDOR)', async () => {
    const other = await newUser('diary-edit-other');
    const otherMealId = await aGlobalMealId(token);
    // Create an entry owned by `token`.
    const created = await request(app)
      .post('/api/v1/diary')
      .set('Authorization', `Bearer ${token}`)
      .send({ mealId });
    const entryId = created.body.data.entryId as string;

    // A different user cannot update it.
    const foreign = await request(app)
      .put(`/api/v1/diary/${entryId}`)
      .set('Authorization', `Bearer ${other}`)
      .send({ mealId: otherMealId });
    expect(foreign.status).toBe(404);

    // The owner can change the logged meal and time; the snapshot updates.
    const updated = await request(app)
      .put(`/api/v1/diary/${entryId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ mealId: otherMealId, eatenAt: '2026-12-24T09:00:00Z' });
    expect(updated.status).toBe(200);
    expect(updated.body.data.meal.id).toBe(otherMealId);

    // Updating a non-existent entry is a 404.
    const missing = await request(app)
      .put(`/api/v1/diary/${randomUUID()}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ mealId: otherMealId });
    expect(missing.status).toBe(404);
  });

  it('rejects adding a non-existent meal', async () => {
    const res = await request(app)
      .post('/api/v1/diary')
      .set('Authorization', `Bearer ${token}`)
      .send({ mealId: randomUUID() });
    expect(res.status).toBe(404);
  });

  it('uses the account timezone for day grouping across a midnight and DST boundary', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      name: 'timezone', email: emailFor('timezone'), password: PASSWORD, timezone: 'America/Los_Angeles',
    });
    const auth = { Authorization: `Bearer ${res.body.data.accessToken as string}` };
    await request(app).post('/api/v1/diary').set(auth).send({ mealId, eatenAt: '2026-12-21T07:30:00Z' });
    const december = await request(app).get('/api/v1/diary/day?date=2026-12-20').set(auth);
    expect(december.body.data.entries).toHaveLength(1);
    expect(december.body.data.date).toBe('2026-12-20');

    await request(app).post('/api/v1/diary').set(auth).send({ mealId, eatenAt: '2026-03-08T07:59:00Z' });
    await request(app).post('/api/v1/diary').set(auth).send({ mealId, eatenAt: '2026-03-08T08:01:00Z' });
    const beforeDstMidnight = await request(app).get('/api/v1/diary/day?date=2026-03-07').set(auth);
    const afterDstMidnight = await request(app).get('/api/v1/diary/day?date=2026-03-08').set(auth);
    expect(beforeDstMidnight.body.data.entries).toHaveLength(1);
    expect(afterDstMidnight.body.data.entries).toHaveLength(1);
  });

  it('paginates history beyond the previous 500-entry cap', async () => {
    const user = await prisma.user.create({ data: { name: 'history page', email: emailFor('history-page'), passwordHash: 'test-hash' } });
    const meal = await prisma.meal.findUniqueOrThrow({ where: { id: mealId } });
    await prisma.diaryEntry.createMany({
      data: Array.from({ length: 501 }, (_, index) => ({
        userId: user.id, mealId, eatenAt: new Date(Date.UTC(2025, 0, 1, 0, 0, index % 60) + index * 1000),
        mealSnapshot: serializeMeal(meal) as unknown as Prisma.InputJsonValue,
      })),
    });
    const auth = { Authorization: `Bearer ${signAccessToken(user.id, user.role)}` };
    const first = await request(app).get('/api/v1/diary/history?page=1&pageSize=100').set(auth);
    const sixth = await request(app).get('/api/v1/diary/history?page=6&pageSize=100').set(auth);
    expect(first.body.data.items).toHaveLength(100);
    expect(sixth.body.data.items).toHaveLength(1);
    expect(sixth.body.data.total).toBe(501);
  });
});
