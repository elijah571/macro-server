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

const customMealIds: string[] = [];

afterAll(async () => {
  await prisma.meal.deleteMany({ where: { id: { in: customMealIds } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: `test+${RUN}.` } } });
  await prisma.$disconnect();
});

describe('Meals — listing & search', () => {
  let token: string;
  beforeAll(async () => {
    token = await newUser('list');
  });

  it('lists global seed meals in { items } with pagination meta', async () => {
    const res = await request(app).get('/api/v1/meals').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data.items)).toBe(true);
    expect(res.body.data.items.length).toBeGreaterThan(0);
    expect(res.body.meta).toHaveProperty('total');
    // Flat shape matches the frontend Meal contract.
    const meal = res.body.data.items[0];
    expect(meal).toHaveProperty('calories');
    expect(typeof meal.calories).toBe('number');
    expect(meal).toHaveProperty('ingredients');
  });

  it('filters by category and search', async () => {
    const res = await request(app)
      .get('/api/v1/meals?category=Breakfast&search=oat')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.items.every((m: { category: string }) => m.category === 'Breakfast')).toBe(true);
  });
});

describe('Meals — custom CRUD & ownership', () => {
  let tokenA: string;
  let tokenB: string;
  let mealId: string;

  beforeAll(async () => {
    tokenA = await newUser('ownerA');
    tokenB = await newUser('ownerB');
  });

  it('creates a custom meal (201)', async () => {
    const res = await request(app)
      .post('/api/v1/meals')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'My Protein Shake',
        category: 'Snacks',
        calories: 250,
        protein: 30,
        carbs: 10,
        fat: 5,
        ingredients: ['Whey', 'Milk'],
      });
    expect(res.status).toBe(201);
    expect(res.body.data.isCustom).toBe(true);
    mealId = res.body.data.id;
    customMealIds.push(mealId);
  });

  it('owner can update their meal', async () => {
    const res = await request(app)
      .put(`/api/v1/meals/${mealId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ calories: 260 });
    expect(res.status).toBe(200);
    expect(res.body.data.calories).toBe(260);
  });

  it("another user cannot see or edit someone else's custom meal (IDOR)", async () => {
    const get = await request(app).get(`/api/v1/meals/${mealId}`).set('Authorization', `Bearer ${tokenB}`);
    expect(get.status).toBe(404);
    const put = await request(app)
      .put(`/api/v1/meals/${mealId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ calories: 999 });
    expect([403, 404]).toContain(put.status);
  });

  it('owner can delete their meal', async () => {
    const res = await request(app).delete(`/api/v1/meals/${mealId}`).set('Authorization', `Bearer ${tokenA}`);
    expect(res.status).toBe(200);
    const get = await request(app).get(`/api/v1/meals/${mealId}`).set('Authorization', `Bearer ${tokenA}`);
    expect(get.status).toBe(404);
  });

  it('validates meal input (400)', async () => {
    const res = await request(app)
      .post('/api/v1/meals')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: '', category: 'Nope', calories: -5 });
    expect(res.status).toBe(400);
  });
});

describe('Meals — favorites', () => {
  it('adds and lists a favorite global meal', async () => {
    const token = await newUser('fav');
    const list = await request(app).get('/api/v1/meals?scope=global').set('Authorization', `Bearer ${token}`);
    const globalMeal = list.body.data.items[0];
    const add = await request(app)
      .post(`/api/v1/meals/${globalMeal.id}/favorite`)
      .set('Authorization', `Bearer ${token}`);
    expect(add.status).toBe(200);
    const favs = await request(app).get('/api/v1/meals/favorites').set('Authorization', `Bearer ${token}`);
    expect(favs.body.data.items.some((m: { id: string }) => m.id === globalMeal.id)).toBe(true);
  });
});
