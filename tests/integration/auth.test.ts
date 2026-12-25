import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/shared/infrastructure/prisma.js';
import { signPurposeToken, fingerprint } from '../../src/shared/security/tokens.js';

const app = createApp();

// Unique namespace per run so repeated runs never collide, and cleanup is scoped.
const RUN = randomUUID().slice(0, 8);
const emailFor = (label: string) => `test+${RUN}.${label}@example.test`;
const PASSWORD = 'CorrectHorse9!';

async function registerUser(label: string) {
  const email = emailFor(label);
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({ name: `User ${label}`, email, password: PASSWORD });
  return { email, res };
}

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { startsWith: `test+${RUN}.` } } });
  await prisma.$disconnect();
});

describe('Auth — registration', () => {
  it('registers a user and returns a session (201)', async () => {
    const { res } = await registerUser('reg');
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveProperty('accessToken');
    expect(res.body.data).toHaveProperty('refreshToken');
    expect(res.body.data.user).toMatchObject({
      email: emailFor('reg'),
      role: 'user',
      dailyCalorieGoal: 2000,
      waterGoalMl: 2000,
    });
    // Never leak the password hash.
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|password_hash|\$argon2/);
  });

  it('rejects duplicate email (409)', async () => {
    await registerUser('dup');
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'Dup', email: emailFor('dup'), password: PASSWORD });
    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
  });

  it('rejects weak password / invalid email (400)', async () => {
    const weak = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'X', email: emailFor('weak'), password: 'short' });
    expect(weak.status).toBe(400);

    const badEmail = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'X', email: 'not-an-email', password: PASSWORD });
    expect(badEmail.status).toBe(400);
  });
});

describe('Auth — login', () => {
  it('logs in with correct credentials', async () => {
    await registerUser('login');
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: emailFor('login'), password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveProperty('accessToken');
  });

  it('rejects wrong password (401) and unknown user (401) identically', async () => {
    await registerUser('wrongpw');
    const wrong = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: emailFor('wrongpw'), password: 'WrongPassword9!' });
    const unknown = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: emailFor('nobody'), password: PASSWORD });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.message).toBe(unknown.body.message);
  });
});

describe('Auth — protected /me', () => {
  it('rejects without a token (401)', async () => {
    const res = await request(app).get('/api/v1/auth/me');
    expect(res.status).toBe(401);
  });

  it('returns the current user with a valid token', async () => {
    const { res: reg } = await registerUser('me');
    const token = reg.body.data.accessToken as string;
    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe(emailFor('me'));
  });

  it('rejects a garbage token (401)', async () => {
    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer not.a.jwt');
    expect(res.status).toBe(401);
  });
});

describe('Auth — refresh-token rotation & reuse detection', () => {
  it('rotates on refresh and detects reuse of a revoked token', async () => {
    const { res: reg } = await registerUser('rotate');
    const r1 = reg.body.data.refreshToken as string;

    // First refresh succeeds and returns a new (rotated) token.
    const first = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: r1 });
    expect(first.status).toBe(200);
    const r2 = first.body.data.refreshToken as string;
    expect(r2).not.toBe(r1);

    // Reusing the old, now-revoked token is rejected...
    const reuse = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: r1 });
    expect(reuse.status).toBe(401);

    // ...and defensively revokes ALL sessions, so r2 no longer works either.
    const afterReuse = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: r2 });
    expect(afterReuse.status).toBe(401);
  });

  it('logout revokes the refresh token', async () => {
    const { res: reg } = await registerUser('logout');
    const rt = reg.body.data.refreshToken as string;
    const out = await request(app).post('/api/v1/auth/logout').send({ refreshToken: rt });
    expect(out.status).toBe(200);
    const refresh = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: rt });
    expect(refresh.status).toBe(401);
  });
});

describe('Auth — email verification & password recovery', () => {
  it('verifies email with a valid purpose token', async () => {
    await registerUser('verify');
    const user = await prisma.user.findUnique({ where: { email: emailFor('verify') } });
    const token = signPurposeToken('verify_email', user!.id, '24h');
    const res = await request(app).post('/api/v1/auth/verify-email').send({ token });
    expect(res.status).toBe(200);
    expect(res.body.data.verified).toBe(true);
    const updated = await prisma.user.findUnique({ where: { id: user!.id } });
    expect(updated!.emailVerifiedAt).not.toBeNull();
  });

  it('forgot-password returns a generic message without leaking existence', async () => {
    await registerUser('forgot');
    const exists = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: emailFor('forgot') });
    const missing = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: emailFor('ghost') });
    expect(exists.status).toBe(200);
    expect(missing.status).toBe(200);
    expect(exists.body.message).toBe(missing.body.message);
  });

  it('change-password requires authentication', async () => {
    const res = await request(app)
      .post('/api/v1/auth/change-password')
      .send({ currentPassword: PASSWORD, newPassword: 'NewPassword9!' });
    expect(res.status).toBe(401);
  });

  it('resets the password with a valid token: new password works, old fails, token is single-use', async () => {
    await registerUser('reset');
    const user = await prisma.user.findUniqueOrThrow({ where: { email: emailFor('reset') } });
    // The reset token is fingerprinted against the current password hash so it
    // is invalidated the moment the password changes (single use) — mint it the
    // same way the forgot-password flow does.
    const token = signPurposeToken('reset_password', user.id, '1h', fingerprint(user.passwordHash));
    const NEW_PASSWORD = 'BrandNewPass9!';

    const reset = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, password: NEW_PASSWORD });
    expect(reset.status).toBe(200);

    // The new password logs in...
    const newLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: emailFor('reset'), password: NEW_PASSWORD });
    expect(newLogin.status).toBe(200);

    // ...the old password no longer works...
    const oldLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: emailFor('reset'), password: PASSWORD });
    expect(oldLogin.status).toBe(401);

    // ...and the same token cannot be replayed (password hash changed).
    const replay = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'YetAnotherPass9!' });
    expect(replay.status).toBe(400);
  });

  it('rejects a reset with a garbage or wrong-purpose token (400)', async () => {
    await registerUser('reset-bad');
    const user = await prisma.user.findUniqueOrThrow({ where: { email: emailFor('reset-bad') } });
    // A token minted for email verification must not work for password reset.
    const wrongPurpose = signPurposeToken('verify_email', user.id, '1h');
    const res = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: wrongPurpose, password: 'WhateverPass9!' });
    expect(res.status).toBe(400);

    const garbage = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: 'not.a.jwt', password: 'WhateverPass9!' });
    expect(garbage.status).toBe(400);
  });
});
