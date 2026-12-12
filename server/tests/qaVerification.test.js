import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  chatCompletion: vi.fn(),
  chatCompletionStream: vi.fn(),
}));

vi.mock('../src/services/ai/client.js', () => ({
  chatCompletion: mocks.chatCompletion,
  chatCompletionStream: mocks.chatCompletionStream,
  parseJsonLoose: (text) => JSON.parse(text),
}));

import { askAboutPaper, askAboutPaperStream } from '../src/services/ai/paperSummarizer.js';

const sourceText =
  'Participants trained for 8 weeks. Squat 1RM improved by 18.9 kg (p = 0.22).';
const content = { metadata: { title: 'Training study' }, quickRead: { lines: [] } };
const usage = { input: 10, output: 10, cost: 0 };

beforeEach(() => {
  vi.clearAllMocks();
});

describe('askAboutPaper verification', () => {
  it('sửa 1 vòng khi số liệu không khớp bài', async () => {
    mocks.chatCompletion
      .mockResolvedValueOnce({ text: 'Nhóm tập tăng 999.9 kg sau 8 tuần.', usage, model: 'm1' })
      .mockResolvedValueOnce({ text: 'Squat tăng 18.9 kg.', usage, model: 'm1' });
    const result = await askAboutPaper({
      content,
      sourceText,
      question: 'Tăng bao nhiêu?',
      history: [],
    });
    expect(mocks.chatCompletion).toHaveBeenCalledTimes(2);
    expect(result.answer).toContain('18.9');
    expect(result.verification.passed).toBe(true);
    expect(result.verification.rounds).toBe(1);
  });

  it('không sửa khi đạt ngay từ đầu', async () => {
    mocks.chatCompletion.mockResolvedValueOnce({
      text: 'Squat tăng 18.9 kg.',
      usage,
      model: 'm1',
    });
    const result = await askAboutPaper({
      content,
      sourceText,
      question: 'Tăng bao nhiêu?',
      history: [],
    });
    expect(mocks.chatCompletion).toHaveBeenCalledTimes(1);
    expect(result.verification).toMatchObject({ passed: true, rounds: 0 });
  });
});

describe('askAboutPaperStream verification', () => {
  it('gắn lưu ý đối chiếu khi stream chứa số không khớp', async () => {
    const deltas = [];
    mocks.chatCompletionStream.mockImplementation(async ({ onDelta }) => {
      onDelta('Tăng 999.9 kg.');
      return { text: 'Tăng 999.9 kg.', usage, model: 'm1' };
    });
    const result = await askAboutPaperStream({
      content,
      sourceText,
      question: 'Tăng bao nhiêu?',
      history: [],
      onDelta: (text) => deltas.push(text),
    });
    expect(result.verification.passed).toBe(false);
    expect(result.answer).toContain('Lưu ý');
    expect(deltas.join('')).toContain('Lưu ý');
  });
});
