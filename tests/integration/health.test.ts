import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';

const app = createApp();

describe('Phase 1 foundation', () => {
  describe('GET /health', () => {
    it('reports liveness in the standard envelope', async () => {
      const res = await request(app).get('/health');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        success: true,
        data: { status: 'ok' },
      });
      expect(res.headers['x-request-id']).toBeDefined();
    });
  });

  describe('GET /health/ready', () => {
    it('reports readiness with uptime and environment', async () => {
      const res = await request(app).get('/health/ready');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('uptime');
      expect(res.body.data.environment).toBe('test');
    });
  });

  describe('GET /api/v1', () => {
    it('returns the API descriptor', async () => {
      const res = await request(app).get('/api/v1');
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ name: 'macro-api', version: 'v1' });
    });
  });

  describe('unknown routes', () => {
    it('returns a 404 error envelope', async () => {
      const res = await request(app).get('/api/v1/does-not-exist');
      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({ success: false });
      expect(Array.isArray(res.body.errors)).toBe(true);
    });
  });

  describe('malformed JSON', () => {
    it('returns a 400 error envelope', async () => {
      const res = await request(app)
        .post('/api/v1')
        .set('Content-Type', 'application/json')
        .send('{ not valid json');
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });
});
