import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/shared/infrastructure/prisma.js';

const app = createApp();
const RUN = randomUUID().slice(0, 8);
const emailFor = (label: string) => `test+${RUN}.${label}@example.test`;
const PASSWORD = 'CorrectHorse9!';

async function newUser(label: string): Promise<{ token: string; email: string }> {
  const email = emailFor(label);
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({ name: `User ${label}`, email, password: PASSWORD });
  return { token: res.body.data.accessToken as string, email };
}

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { startsWith: `test+${RUN}.` } } });
  await prisma.$disconnect();
});

describe('Profile — GET /users/me', () => {
  it('returns a rich profile with completion tracking', async () => {
    const { token, email } = await newUser('profile');
    const res = await request(app).get('/api/v1/users/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.profile).toMatchObject({ email, role: 'user', emailVerified: false });
    expect(res.body.data.profile.completion).toMatchObject({ complete: false, percent: 0 });
    expect(res.body.data.profile.completion.missing).toContain('heightCm');
  });

  it('rejects unauthenticated access (401)', async () => {
    const res = await request(app).get('/api/v1/users/me');
    expect(res.status).toBe(401);
  });
});

describe('Profile — PATCH /users/me', () => {
  it('updates measurements and recomputes completion + conversions', async () => {
    const { token } = await newUser('update');
    const res = await request(app)
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({
        heightCm: 180,
        weightKg: 75,
        gender: 'male',
        activityLevel: 'moderate',
        fitnessGoal: 'lose',
        dateOfBirth: '1995-06-15',
        dietaryPreferences: ['vegan', 'Vegan', 'halal'],
        timezone: 'Europe/London',
      });
    expect(res.status).toBe(200);
    const p = res.body.data.profile;
    expect(p.measurements.height).toMatchObject({ cm: 180, feet: 5 });
    expect(p.measurements.weight.lb).toBeGreaterThan(165);
    expect(p.age).toBeGreaterThanOrEqual(30);
    // De-duplicated case-insensitively.
    expect(p.dietaryPreferences).toEqual(['vegan', 'halal']);
    expect(p.completion).toMatchObject({ complete: true, percent: 100 });
  });

  it('rejects invalid values (400)', async () => {
    const { token } = await newUser('invalid');
    const res = await request(app)
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ heightCm: 5, gender: 'alien', timezone: 'Not/AZone' });
    expect(res.status).toBe(400);
  });

  it('blocks mass assignment of protected fields (role/email/goals)', async () => {
    const { token, email } = await newUser('massassign');
    const res = await request(app)
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ role: 'admin', email: 'hacker@evil.test', dailyCalorieGoal: 9999 });
    // .strict() schema → unknown keys are a validation error.
    expect(res.status).toBe(400);
    const user = await prisma.user.findUnique({ where: { email } });
    expect(user?.role).toBe('user');
    expect(user?.email).toBe(email);
  });
});

describe('Settings — GET/PATCH /settings', () => {
  it('reads and updates calorie/water goals', async () => {
    const { token } = await newUser('settings');
    const get = await request(app).get('/api/v1/settings').set('Authorization', `Bearer ${token}`);
    expect(get.body.data).toEqual({ dailyCalorieGoal: 2000, waterGoalMl: 2000 });

    const patch = await request(app)
      .patch('/api/v1/settings')
      .set('Authorization', `Bearer ${token}`)
      .send({ dailyCalorieGoal: 2400 });
    expect(patch.status).toBe(200);
    expect(patch.body.data).toEqual({ dailyCalorieGoal: 2400, waterGoalMl: 2000 });
  });

  it('rejects out-of-range goals (400)', async () => {
    const { token } = await newUser('settings-bad');
    const res = await request(app)
      .patch('/api/v1/settings')
      .set('Authorization', `Bearer ${token}`)
      .send({ dailyCalorieGoal: 50 });
    expect(res.status).toBe(400);
  });
});

describe('Account — deactivate & delete', () => {
  it('requires the correct password to deactivate, then blocks login', async () => {
    const { token, email } = await newUser('deactivate');
    const wrong = await request(app)
      .post('/api/v1/users/me/deactivate')
      .set('Authorization', `Bearer ${token}`)
      .send({ password: 'WrongPassword9!' });
    expect(wrong.status).toBe(400);

    const ok = await request(app)
      .post('/api/v1/users/me/deactivate')
      .set('Authorization', `Bearer ${token}`)
      .send({ password: PASSWORD });
    expect(ok.status).toBe(200);

    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: PASSWORD });
    expect(login.status).toBe(403);
  });

  it('requires the correct password to delete and cascades owned data', async () => {
    const { token, email } = await newUser('delete');

    // Wrong password is rejected and the account survives.
    const wrong = await request(app)
      .delete('/api/v1/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ password: 'WrongPassword9!' });
    expect(wrong.status).toBe(400);
    expect(await prisma.user.findUnique({ where: { email } })).not.toBeNull();

    // Create an owned private record so we can confirm the cascade.
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    await request(app).post('/api/v1/weight').set('Authorization', `Bearer ${token}`).send({ weightKg: 70 });
    expect(await prisma.weightLog.count({ where: { userId: user.id } })).toBe(1);

    // Correct password hard-deletes the account and its data.
    const res = await request(app)
      .delete('/api/v1/users/me')
      .set('Authorization', `Bearer ${token}`)
      .send({ password: PASSWORD });
    expect(res.status).toBe(200);
    expect(await prisma.user.findUnique({ where: { email } })).toBeNull();
    expect(await prisma.weightLog.count({ where: { userId: user.id } })).toBe(0);
  });
});
