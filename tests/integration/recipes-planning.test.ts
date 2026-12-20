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

describe('Recipes', () => {
  it('creates a recipe and computes total + per-serving nutrition', async () => {
    const token = await newUser('recipe');
    const res = await request(app)
      .post('/api/v1/recipes')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Protein Pancakes',
        servings: 2,
        instructions: ['Mix', 'Cook'],
        ingredients: [
          { name: 'Oats', amount: 100, unit: 'g', calories: 380, protein: 13, carbs: 67, fat: 7 },
          { name: 'Egg', amount: 2, unit: 'pc', calories: 140, protein: 12, carbs: 1, fat: 10 },
        ],
      });
    expect(res.status).toBe(201);
    expect(res.body.data.nutrition.total.calories).toBe(520);
    expect(res.body.data.nutrition.perServing.calories).toBe(260); // 520 / 2 servings
    expect(res.body.data.isOwner).toBe(true);
  });

  it('keeps private recipes invisible to other users', async () => {
    const owner = await newUser('rowner');
    const other = await newUser('rother');
    const created = await request(app)
      .post('/api/v1/recipes')
      .set('Authorization', `Bearer ${owner}`)
      .send({ name: 'Secret', ingredients: [] });
    const id = created.body.data.id;
    const res = await request(app).get(`/api/v1/recipes/${id}`).set('Authorization', `Bearer ${other}`);
    expect(res.status).toBe(404);
  });
});

describe('Meal planning', () => {
  it('builds a plan, adds a recipe entry, and generates a shopping list', async () => {
    const token = await newUser('planner');
    const auth = { Authorization: `Bearer ${token}` };

    const recipe = await request(app)
      .post('/api/v1/recipes')
      .set(auth)
      .send({
        name: 'Salad',
        servings: 1,
        ingredients: [{ name: 'Lettuce', amount: 100, unit: 'g', calories: 15, protein: 1, carbs: 3, fat: 0 }],
      });

    const plan = await request(app)
      .post('/api/v1/meal-plans')
      .set(auth)
      .send({ name: 'This Week', startDate: '2026-12-21' });
    expect(plan.status).toBe(201);
    const planId = plan.body.data.id;

    const withEntry = await request(app)
      .post(`/api/v1/meal-plans/${planId}/entries`)
      .set(auth)
      .send({ date: '2026-12-21', category: 'Lunch', recipeId: recipe.body.data.id, servings: 2 });
    expect(withEntry.status).toBe(201);
    expect(withEntry.body.data.plannedCaloriesPerDay[0].calories).toBe(30); // 15 * 2 servings

    const shopping = await request(app).get(`/api/v1/meal-plans/${planId}/shopping-list`).set(auth);
    expect(shopping.body.data.items[0]).toMatchObject({ name: 'Lettuce', amount: 200 }); // 100 * 2
    const entryId = withEntry.body.data.entries[0].id as string;
    const removed = await request(app).delete(`/api/v1/meal-plans/${planId}/entries/${entryId}`).set(auth);
    expect(removed.status).toBe(200);
    const emptyShopping = await request(app).get(`/api/v1/meal-plans/${planId}/shopping-list`).set(auth);
    expect(emptyShopping.body.data.items).toHaveLength(0);
  });

  it('rejects an entry with neither recipe nor meal (400)', async () => {
    const token = await newUser('planner-bad');
    const auth = { Authorization: `Bearer ${token}` };
    const plan = await request(app).post('/api/v1/meal-plans').set(auth).send({ name: 'P', startDate: '2026-12-21' });
    const res = await request(app)
      .post(`/api/v1/meal-plans/${plan.body.data.id}/entries`)
      .set(auth)
      .send({ date: '2026-12-21', category: 'Lunch' });
    expect(res.status).toBe(400);
  });
});
