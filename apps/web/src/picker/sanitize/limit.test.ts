import { describe, expect, it } from 'vitest';
import { createLimiter } from './limit';

describe('createLimiter', () => {
  it('starts waiting tasks in call order', async () => {
    const limit = createLimiter(1);
    const started: number[] = [];

    await Promise.all(
      [1, 2, 3, 4].map((id) =>
        limit(() => {
          started.push(id);
          return Promise.resolve();
        }),
      ),
    );

    expect(started).toEqual([1, 2, 3, 4]);
  });

  it('frees the slot of a task that fails', async () => {
    const limit = createLimiter(1);

    const failing = limit(() => Promise.reject(new Error('boom')));
    const next = limit(() => Promise.resolve('ran'));

    await expect(failing).rejects.toThrow('boom');
    await expect(next).resolves.toBe('ran');
  });
});
