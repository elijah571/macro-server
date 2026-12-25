import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../../src/app.js';
import { prisma } from '../../src/shared/infrastructure/prisma.js';
import { reminderSweep, deliverSendJob } from '../../src/modules/notifications/notifications.worker.js';
import { getRemindersQueue } from '../../src/modules/notifications/notifications.queue.js';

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

describe('Notifications', () => {
  it('registers a device and lists it (no token leak)', async () => {
    const token = await newUser('device');
    const auth = { Authorization: `Bearer ${token}` };
    const reg = await request(app)
      .post('/api/v1/notifications/devices')
      .set(auth)
      .send({ pushToken: `ExponentPushToken[${RUN}]`, platform: 'expo' });
    expect(reg.status).toBe(201);
    const list = await request(app).get('/api/v1/notifications/devices').set(auth);
    expect(list.body.data.items.length).toBe(1);
    // The raw push token must not be returned.
    expect(JSON.stringify(list.body)).not.toContain('ExponentPushToken');
    const id = list.body.data.items[0].id as string;
    const removed = await request(app).delete(`/api/v1/notifications/devices/${id}`).set(auth);
    expect(removed.status).toBe(200);
    expect((await request(app).get('/api/v1/notifications/devices').set(auth)).body.data.items).toHaveLength(0);
  });

  it('does not allow another account to claim an existing push token', async () => {
    const first = await newUser('device-owner');
    const second = await newUser('device-other');
    const pushToken = `ExpoPushToken[shared-${RUN}]`;
    await request(app).post('/api/v1/notifications/devices').set('Authorization', `Bearer ${first}`).send({ pushToken, platform: 'android' });
    const conflict = await request(app).post('/api/v1/notifications/devices').set('Authorization', `Bearer ${second}`).send({ pushToken, platform: 'android' });
    expect(conflict.status).toBe(409);
  });

  it('returns default preferences and updates them', async () => {
    const token = await newUser('prefs');
    const auth = { Authorization: `Bearer ${token}` };
    const get = await request(app).get('/api/v1/notifications/preferences').set(auth);
    expect(get.body.data.mealReminders).toBe(true);
    expect(get.body.data.breakfastTime).toBe('08:00');
    expect(get.body.data.waterTime).toBe('10:00');
    expect(get.body.data.weightTime).toBe('08:00');

    const patch = await request(app)
      .patch('/api/v1/notifications/preferences')
      .set(auth)
      .send({ mealReminders: false, breakfastTime: '07:15' });
    expect(patch.body.data.mealReminders).toBe(false);
    expect(patch.body.data.breakfastTime).toBe('07:15');
  });

  it('schedules all three reminder categories in the user timezone without duplicates', async () => {
    const token = await newUser('reminder-sweep');
    const auth = { Authorization: `Bearer ${token}` };
    await request(app).patch('/api/v1/users/me').set(auth).send({ timezone: 'UTC' });
    // Pin a deterministic instant so the test never depends on the real clock.
    // All three reminder times are set to this instant's UTC HH:MM so each is due.
    const fixedNow = new Date('2026-06-15T08:00:00.000Z');
    const reminderTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: false }).format(fixedNow);
    await request(app).patch('/api/v1/notifications/preferences').set(auth).send({
      mealReminders: true, waterReminders: true, weightReminders: true,
      breakfastTime: reminderTime, waterTime: reminderTime, weightTime: reminderTime,
    });
    await reminderSweep(fixedNow);
    await reminderSweep(fixedNow);
    const list = await request(app).get('/api/v1/notifications').set(auth);
    const types = list.body.data.items.map((item: { type: string }) => item.type);
    expect(types.filter((type: string) => type === 'reminder.water')).toHaveLength(1);
    expect(types.filter((type: string) => type === 'reminder.weight')).toHaveLength(1);
    expect(types.filter((type: string) => type === 'reminder.breakfast')).toHaveLength(1);
  });

  it('does not create reminders for disabled categories', async () => {
    const token = await newUser('reminder-disabled');
    const auth = { Authorization: `Bearer ${token}` };
    const currentTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
    await request(app).patch('/api/v1/users/me').set(auth).send({ timezone: 'UTC' });
    await request(app).patch('/api/v1/notifications/preferences').set(auth).send({
      mealReminders: false, waterReminders: false, weightReminders: false,
      breakfastTime: currentTime, waterTime: currentTime, weightTime: currentTime,
    });
    await reminderSweep();
    const list = await request(app).get('/api/v1/notifications').set(auth);
    expect(list.body.data.items).toHaveLength(0);
  });

  it('rejects an invalid reminder time (400)', async () => {
    const token = await newUser('prefs-bad');
    const res = await request(app)
      .patch('/api/v1/notifications/preferences')
      .set('Authorization', `Bearer ${token}`)
      .send({ breakfastTime: '25:99' });
    expect(res.status).toBe(400);
  });

  it('dispatches a test notification and records history', async () => {
    const token = await newUser('history');
    const auth = { Authorization: `Bearer ${token}` };
    const test = await request(app).post('/api/v1/notifications/test').set(auth);
    expect(test.status).toBe(200);
    // In the test environment the queue is disabled, so the endpoint uses its
    // synchronous fallback (queued=false) and never writes a job to the shared
    // dev Redis queue. This keeps test jobs out of the dev worker entirely.
    expect(getRemindersQueue()).toBeNull();
    expect(test.body.data.queued).toBe(false);

    // Synchronous fallback persists the notification immediately.
    const list = await request(app).get('/api/v1/notifications').set(auth);
    expect(list.body.data.items.length).toBeGreaterThanOrEqual(1);
  });

  it('skips a send job for a deleted user instead of an FK error', async () => {
    // Register, capture the id, then delete the user — simulating a job that was
    // enqueued before the account was removed.
    const reg = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'ghost', email: emailFor('ghost'), password: PASSWORD });
    const userId = reg.body.data.user.id as string;
    await prisma.user.delete({ where: { id: userId } });

    // deliverSendJob must NOT throw notifications_user_id_fkey; it skips safely.
    const delivered = await deliverSendJob({ userId, type: 'test', title: 'Hi', body: 'There' });
    expect(delivered).toBe(false);
    const count = await prisma.notification.count({ where: { userId } });
    expect(count).toBe(0);
  });

  it('delivers a send job for an existing user', async () => {
    const reg = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'live', email: emailFor('live'), password: PASSWORD });
    const userId = reg.body.data.user.id as string;
    const delivered = await deliverSendJob({ userId, type: 'test', title: 'Hi', body: 'There' });
    expect(delivered).toBe(true);
    const count = await prisma.notification.count({ where: { userId } });
    expect(count).toBe(1);
  });
});
