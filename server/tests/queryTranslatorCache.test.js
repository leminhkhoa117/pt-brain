import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ chatCompletion: vi.fn() }));

vi.mock('../src/services/ai/client.js', () => ({
  chatCompletion: mocks.chatCompletion,
  parseJsonLoose: (text) => JSON.parse(text),
}));

import { clearTranslationCache, translateQuestion } from '../src/services/ai/queryTranslator.js';

const payload = JSON.stringify({
  queries: ['resistance training volume AND hypertrophy'],
  concepts: [{ label: 'Volume', terms: ['resistance training volume'] }],
  mesh: ['Resistance Training'],
});

beforeEach(() => {
  vi.clearAllMocks();
  clearTranslationCache();
  mocks.chatCompletion.mockResolvedValue({
    text: payload,
    usage: { input: 5, output: 5, cost: 0 },
    model: 'test-model',
  });
});

describe('translateQuestion cache', () => {
  it('cùng câu hỏi chỉ gọi AI một lần, lần hai lấy từ cache', async () => {
    const first = await translateQuestion('Tập bao nhiêu set mỗi tuần để tăng cơ?');
    const second = await translateQuestion('Tập bao nhiêu set mỗi tuần để tăng cơ?');
    expect(mocks.chatCompletion).toHaveBeenCalledTimes(1);
    expect(first.cached).toBe(false);
    expect(second.cached).toBe(true);
    expect(second.usage).toEqual({ input: 0, output: 0, cost: 0 });
    expect(second.queries).toEqual(first.queries);
  });

  it('chuẩn hoá hoa thường/khoảng trắng/dấu cuối câu trước khi tra cache', async () => {
    await translateQuestion('Tập bao nhiêu set mỗi tuần?');
    const again = await translateQuestion('  TẬP   BAO NHIÊU SET MỖI TUẦN?? ');
    expect(again.cached).toBe(true);
    expect(mocks.chatCompletion).toHaveBeenCalledTimes(1);
  });

  it('câu hỏi khác thì gọi AI lại', async () => {
    await translateQuestion('Câu hỏi một về volume tập?');
    await translateQuestion('Câu hỏi hai về dinh dưỡng cơ bắp?');
    expect(mocks.chatCompletion).toHaveBeenCalledTimes(2);
  });
});
