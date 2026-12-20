import { describe, expect, it } from 'vitest';
import { scheduledForDate } from '../../src/modules/notifications/notifications.worker.js';

describe('notification local time conversion', () => {
  it('uses the correct offsets on both US daylight saving transitions', () => {
    expect(scheduledForDate('America/Los_Angeles', '2026-03-08', '08:00').toISOString()).toBe('2026-03-08T15:00:00.000Z');
    expect(scheduledForDate('America/Los_Angeles', '2026-11-01', '08:00').toISOString()).toBe('2026-11-01T16:00:00.000Z');
  });

  it('moves a reminder in a nonexistent spring wall-time hour forward to the next valid time', () => {
    expect(scheduledForDate('America/Los_Angeles', '2026-03-08', '02:30').toISOString()).toBe('2026-03-08T10:30:00.000Z');
  });
});
