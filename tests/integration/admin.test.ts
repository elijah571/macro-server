import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/shared/infrastructure/prisma.js';

const app = createApp();
const RUN = randomUUID().slice(0, 8);
const emailFor = (l: string) => `test+${RUN}.${l}@example.test`;
const PASSWORD = 'CorrectHorse9!';

async function newUser(label: string): Promise<{ token: string; id: string; email: string }> {
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({ name: label, email: emailFor(label), password: PASSWORD });
  const user = await prisma.user.findUniqueOrThrow({ where: { email: emailFor(label) } });
  return { token: res.body.data.accessToken as string, id: user.id, email: emailFor(label) };
}

async function newAdmin(label: string): Promise<{ token: string; id: string }> {
  const u = await newUser(label);
  await prisma.user.update({ where: { id: u.id }, data: { role: 'admin' } });
  // Re-login so the access token carries the admin role (defense-in-depth; the
  // authenticate middleware re-reads role from DB anyway).
  const res = await request(app).post('/api/v1/auth/login').send({ email: u.email, password: PASSWORD });
  return { token: res.body.data.accessToken as string, id: u.id };
}

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { startsWith: `test+${RUN}.` } } });
  await prisma.$disconnect();
});

describe('Admin — access control', () => {
  it('forbids ordinary users from every admin route (403)', async () => {
    const user = await newUser('plain');
    const auth = { Authorization: `Bearer ${user.token}` };
    for (const path of ['/api/v1/admin/users', '/api/v1/admin/stats', '/api/v1/admin/audit-logs']) {
      const res = await request(app).get(path).set(auth);
      expect(res.status).toBe(403);
    }
  });

  it('requires authentication (401)', async () => {
    const res = await request(app).get('/api/v1/admin/users');
    expect(res.status).toBe(401);
  });
});

describe('Admin — user management', () => {
  let admin: { token: string; id: string };
  beforeAll(async () => {
    admin = await newAdmin('boss');
  });

  it('lists users and reads stats', async () => {
    const auth = { Authorization: `Bearer ${admin.token}` };
    const users = await request(app).get('/api/v1/admin/users').set(auth);
    expect(users.status).toBe(200);
    expect(Array.isArray(users.body.data.items)).toBe(true);
    const stats = await request(app).get('/api/v1/admin/stats').set(auth);
    expect(stats.body.data.users.total).toBeGreaterThan(0);
    expect(stats.body.data.users.admins).toBeGreaterThanOrEqual(1);
  });

  it('suspends a user, blocking their login, then reactivates', async () => {
    const target = await newUser('target');
    const auth = { Authorization: `Bearer ${admin.token}` };

    const suspend = await request(app).post(`/api/v1/admin/users/${target.id}/suspend`).set(auth);
    expect(suspend.status).toBe(200);
    expect(suspend.body.data.status).toBe('suspended');

    const login = await request(app).post('/api/v1/auth/login').send({ email: target.email, password: PASSWORD });
    expect(login.status).toBe(403);

    const reactivate = await request(app).post(`/api/v1/admin/users/${target.id}/reactivate`).set(auth);
    expect(reactivate.body.data.status).toBe('active');
    const login2 = await request(app).post('/api/v1/auth/login').send({ email: target.email, password: PASSWORD });
    expect(login2.status).toBe(200);
  });

  it('prevents an admin from suspending themselves', async () => {
    const res = await request(app)
      .post(`/api/v1/admin/users/${admin.id}/suspend`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(res.status).toBe(400);
  });

  it('writes audit logs for admin actions', async () => {
    const target = await newUser('audited');
    const auth = { Authorization: `Bearer ${admin.token}` };
    await request(app).post(`/api/v1/admin/users/${target.id}/suspend`).set(auth);
    const logs = await request(app).get('/api/v1/admin/audit-logs?action=admin.user_suspended').set(auth);
    expect(logs.body.data.items.some((l: { targetId: string }) => l.targetId === target.id)).toBe(true);
  });
});
