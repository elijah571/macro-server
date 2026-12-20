import { describe, expect, it } from 'vitest';
import { RefreshCoordinator } from '../../../macro/src/services/refreshCoordinator.ts';

describe('mobile refresh coordination', () => {
  it('shares one refresh across five simultaneous unauthorized requests', async () => {
    const coordinator = new RefreshCoordinator();
    let refreshCount = 0;
    let release;
    const refresh = () => {
      refreshCount += 1;
      return new Promise((resolve) => { release = resolve; });
    };
    const waiting = Array.from({ length: 5 }, () => coordinator.run(refresh));
    await Promise.resolve();
    expect(refreshCount).toBe(1);
    release(true);
    expect(await Promise.all(waiting)).toEqual([true, true, true, true, true]);
  });

  it('clears the in-flight promise after failure so a later login can refresh', async () => {
    const coordinator = new RefreshCoordinator();
    await expect(coordinator.run(async () => false)).resolves.toBe(false);
    await expect(coordinator.run(async () => true)).resolves.toBe(true);
  });
});
