import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/shared/infrastructure/prisma.js';

/**
 * IDOR matrix: user 2 must never reach user 1's private resources by id.
 * For each private resource we create it as user 1, then confirm that user 2
 * gets 403/404 (never 200) across GET / PUT / DELETE and nested routes. A
 * "private item leaks" here would be a serious access-control bug (§17/§19).
 */
const app = createApp();
const RUN = randomUUID().slice(0, 8);
const emailFor = (l: string) => `test+${RUN}.${l}@example.test`;
const PASSWORD = 'CorrectHorse9!';
const NOT_FOUND_OR_FORBIDDEN = [403, 404];

async function newUser(label: string): Promise<string> {
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({ name: label, email: emailFor(label), password: PASSWORD });
  return res.body.data.accessToken as string;
}

let victim: string; // user 1 — owns everything
let attacker: string; // user 2 — owns nothing here
const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

beforeAll(async () => {
  victim = await newUser('victim');
  attacker = await newUser('attacker');
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { startsWith: `test+${RUN}.` } } });
  await prisma.$disconnect();
});

async function aGlobalMealId(): Promise<string> {
  const res = await request(app).get('/api/v1/meals?scope=global').set(bearer(victim));
  return res.body.data.items[0].id as string;
}

describe('IDOR — a second user cannot touch the first user\'s private items', () => {
  it('custom meal: GET / PUT / DELETE are blocked for a non-owner', async () => {
    const created = await request(app)
      .post('/api/v1/meals')
      .set(bearer(victim))
      .send({ name: 'Victim Meal', category: 'Snacks', calories: 200 });
    const id = created.body.data.id as string;

    expect((await request(app).get(`/api/v1/meals/${id}`).set(bearer(attacker))).status).toBe(404);
    expect(NOT_FOUND_OR_FORBIDDEN).toContain(
      (await request(app).put(`/api/v1/meals/${id}`).set(bearer(attacker)).send({ calories: 1 })).status,
    );
    expect(NOT_FOUND_OR_FORBIDDEN).toContain(
      (await request(app).delete(`/api/v1/meals/${id}`).set(bearer(attacker))).status,
    );
    // Still intact for the owner.
    expect((await request(app).get(`/api/v1/meals/${id}`).set(bearer(victim))).status).toBe(200);
  });

  it('diary entry: PUT / DELETE are blocked for a non-owner', async () => {
    const mealId = await aGlobalMealId();
    const created = await request(app).post('/api/v1/diary').set(bearer(victim)).send({ mealId });
    const id = created.body.data.entryId as string;

    expect((await request(app).put(`/api/v1/diary/${id}`).set(bearer(attacker)).send({ mealId })).status).toBe(404);
    expect((await request(app).delete(`/api/v1/diary/${id}`).set(bearer(attacker))).status).toBe(404);
    // Owner can still delete it.
    expect((await request(app).delete(`/api/v1/diary/${id}`).set(bearer(victim))).status).toBe(200);
  });

  it('weight entry: DELETE is blocked for a non-owner', async () => {
    const created = await request(app).post('/api/v1/weight').set(bearer(victim)).send({ weightKg: 72 });
    const id = created.body.data.id as string;

    expect((await request(app).delete(`/api/v1/weight/${id}`).set(bearer(attacker))).status).toBe(404);
    // The entry still exists for the owner.
    const list = await request(app).get('/api/v1/weight').set(bearer(victim));
    expect(list.body.data.items.some((w: { id: string }) => w.id === id)).toBe(true);
  });

  it('recipe: GET / PUT / DELETE are blocked for a non-owner', async () => {
    const created = await request(app)
      .post('/api/v1/recipes')
      .set(bearer(victim))
      .send({ name: 'Secret Recipe', ingredients: [] });
    const id = created.body.data.id as string;

    expect((await request(app).get(`/api/v1/recipes/${id}`).set(bearer(attacker))).status).toBe(404);
    expect(NOT_FOUND_OR_FORBIDDEN).toContain(
      (await request(app).put(`/api/v1/recipes/${id}`).set(bearer(attacker)).send({ name: 'Hijacked' })).status,
    );
    expect(NOT_FOUND_OR_FORBIDDEN).toContain(
      (await request(app).delete(`/api/v1/recipes/${id}`).set(bearer(attacker))).status,
    );
  });

  it('meal plan + nested entries + shopping list: all blocked for a non-owner', async () => {
    const mealId = await aGlobalMealId();
    const plan = await request(app)
      .post('/api/v1/meal-plans')
      .set(bearer(victim))
      .send({ name: 'Victim Plan', startDate: '2026-12-21' });
    const planId = plan.body.data.id as string;
    const entry = await request(app)
      .post(`/api/v1/meal-plans/${planId}/entries`)
      .set(bearer(victim))
      .send({ date: '2026-12-21', category: 'Lunch', mealId });
    const entryId = entry.body.data.entries[0].id as string;

    // Read / delete the plan.
    expect((await request(app).get(`/api/v1/meal-plans/${planId}`).set(bearer(attacker))).status).toBe(404);
    expect((await request(app).delete(`/api/v1/meal-plans/${planId}`).set(bearer(attacker))).status).toBe(404);
    // Nested: add an entry, remove an entry, read the shopping list.
    expect(
      (await request(app)
        .post(`/api/v1/meal-plans/${planId}/entries`)
        .set(bearer(attacker))
        .send({ date: '2026-12-21', category: 'Lunch', mealId })).status,
    ).toBe(404);
    expect(
      (await request(app).delete(`/api/v1/meal-plans/${planId}/entries/${entryId}`).set(bearer(attacker))).status,
    ).toBe(404);
    expect((await request(app).get(`/api/v1/meal-plans/${planId}/shopping-list`).set(bearer(attacker))).status).toBe(404);
    // Owner still has an intact plan with its entry.
    const ownerView = await request(app).get(`/api/v1/meal-plans/${planId}`).set(bearer(victim));
    expect(ownerView.body.data.entries).toHaveLength(1);
  });

  it('notification device: DELETE is blocked for a non-owner', async () => {
    const reg = await request(app)
      .post('/api/v1/notifications/devices')
      .set(bearer(victim))
      .send({ pushToken: `ExpoPushToken[idor-${RUN}]`, platform: 'android' });
    const id = reg.body.data.id as string;

    expect(NOT_FOUND_OR_FORBIDDEN).toContain(
      (await request(app).delete(`/api/v1/notifications/devices/${id}`).set(bearer(attacker))).status,
    );
    // Owner's device still present.
    const list = await request(app).get('/api/v1/notifications/devices').set(bearer(victim));
    expect(list.body.data.items.some((d: { id: string }) => d.id === id)).toBe(true);
  });

  it('notification mark-as-read: blocked for a non-owner', async () => {
    // Create a notification row directly for the victim.
    const victimUser = await prisma.user.findUniqueOrThrow({ where: { email: emailFor('victim') } });
    const note = await prisma.notification.create({
      data: { userId: victimUser.id, type: 'test', title: 'Private', body: 'Only for victim' },
    });
    const res = await request(app).post(`/api/v1/notifications/${note.id}/read`).set(bearer(attacker));
    expect(res.status).toBe(404);
    // Still unread for the victim.
    const refreshed = await prisma.notification.findUniqueOrThrow({ where: { id: note.id } });
    expect(refreshed.readAt).toBeNull();
  });
});
