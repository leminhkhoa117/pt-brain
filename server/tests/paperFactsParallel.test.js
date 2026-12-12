import { describe, expect, it } from 'vitest';
import { mapWithConcurrency } from '../src/services/ai/paperFacts.js';

describe('mapWithConcurrency', () => {
  it('giữ thứ tự kết quả dù hoàn thành ngược thứ tự', async () => {
    const results = await mapWithConcurrency([30, 10, 20], 3, async (ms, index) => {
      await new Promise((resolve) => setTimeout(resolve, ms));
      return index;
    });
    expect(results).toEqual([0, 1, 2]);
  });

  it('không vượt quá giới hạn song song nhưng vẫn chạy song song', async () => {
    let active = 0;
    let maxActive = 0;
    const results = await mapWithConcurrency([1, 2, 3, 4, 5, 6], 2, async (value) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 15));
      active -= 1;
      return value * 2;
    });
    expect(results).toEqual([2, 4, 6, 8, 10, 12]);
    expect(maxActive).toBe(2);
  });
});
