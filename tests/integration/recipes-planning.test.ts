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

describe('Shopping list ingredient sources', () => {
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function newPlan(token: string): Promise<string> {
    const plan = await request(app)
      .post('/api/v1/meal-plans')
      .set(auth(token))
      .send({ name: 'Groceries', startDate: '2026-12-21' });
    return plan.body.data.id as string;
  }

  async function newMeal(token: string, ingredients: string[]): Promise<string> {
    const meal = await request(app)
      .post('/api/v1/meals')
      .set(auth(token))
      .send({ name: `Oatmeal ${randomUUID().slice(0, 6)}`, category: 'Breakfast', calories: 300, ingredients });
    return meal.body.data.id as string;
  }

  it('builds a shopping list from a MEAL entry (free-text ingredients)', async () => {
    const token = await newUser('shop-meal');
    const planId = await newPlan(token);
    const mealId = await newMeal(token, ['50g rolled oats', '2 eggs', '1 tsp honey', 'Lemon juice']);

    const added = await request(app)
      .post(`/api/v1/meal-plans/${planId}/entries`)
      .set(auth(token))
      .send({ date: '2026-12-21', category: 'Breakfast', mealId, servings: 2 });
    expect(added.status).toBe(201);

    const shopping = await request(app).get(`/api/v1/meal-plans/${planId}/shopping-list`).set(auth(token));
    const items: { name: string; unit: string; amount: number }[] = shopping.body.data.items;
    // servings = 2, so every parsed quantity is doubled.
    expect(items).toEqual(
      expect.arrayContaining([
        { name: 'rolled oats', unit: 'g', amount: 100 },
        { name: 'eggs', unit: '', amount: 4 },
        { name: 'honey', unit: 'tsp', amount: 2 },
        { name: 'Lemon juice', unit: '', amount: 2 },
      ]),
    );
    expect(items).toHaveLength(4);
  });

  it('builds a shopping list from a RECIPE entry (structured ingredients)', async () => {
    const token = await newUser('shop-recipe');
    const planId = await newPlan(token);
    const recipe = await request(app)
      .post('/api/v1/recipes')
      .set(auth(token))
      .send({
        name: 'Soup',
        servings: 2,
        ingredients: [{ name: 'Carrot', amount: 100, unit: 'g', calories: 40, protein: 1, carbs: 9, fat: 0 }],
      });
    const added = await request(app)
      .post(`/api/v1/meal-plans/${planId}/entries`)
      .set(auth(token))
      .send({ date: '2026-12-21', category: 'Dinner', recipeId: recipe.body.data.id, servings: 2 });
    expect(added.status).toBe(201);

    const shopping = await request(app).get(`/api/v1/meal-plans/${planId}/shopping-list`).set(auth(token));
    // 100g per 2 servings recipe, scaled to 2 planned servings → 100g.
    expect(shopping.body.data.items).toEqual([{ name: 'Carrot', unit: 'g', amount: 100 }]);
  });

  it('combines MEAL and RECIPE ingredients and merges matching name+unit', async () => {
    const token = await newUser('shop-both');
    const planId = await newPlan(token);

    // Meal contributes "100g oats"; recipe also contributes "oats" in g → merge.
    const mealId = await newMeal(token, ['100g oats', '1 banana']);
    const recipe = await request(app)
      .post('/api/v1/recipes')
      .set(auth(token))
      .send({
        name: 'Granola',
        servings: 1,
        ingredients: [
          { name: 'oats', amount: 50, unit: 'g', calories: 190, protein: 7, carbs: 33, fat: 3 },
          { name: 'Almonds', amount: 30, unit: 'g', calories: 174, protein: 6, carbs: 6, fat: 15 },
        ],
      });

    await request(app)
      .post(`/api/v1/meal-plans/${planId}/entries`)
      .set(auth(token))
      .send({ date: '2026-12-21', category: 'Breakfast', mealId, servings: 1 });
    await request(app)
      .post(`/api/v1/meal-plans/${planId}/entries`)
      .set(auth(token))
      .send({ date: '2026-12-21', category: 'Snacks', recipeId: recipe.body.data.id, servings: 1 });

    const shopping = await request(app).get(`/api/v1/meal-plans/${planId}/shopping-list`).set(auth(token));
    const items: { name: string; unit: string; amount: number }[] = shopping.body.data.items;
    // oats merge: 100 (meal) + 50 (recipe) = 150g on a single row.
    expect(items).toEqual(
      expect.arrayContaining([
        { name: 'oats', unit: 'g', amount: 150 },
        { name: 'Almonds', unit: 'g', amount: 30 },
        { name: 'banana', unit: '', amount: 1 },
      ]),
    );
    expect(items).toHaveLength(3);
  });
});
