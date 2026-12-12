import { describe, expect, it } from 'vitest';
import {
  buildFullTextSynthesisPayload,
  verifySynthesisAnswer,
} from '../src/services/research/synthesize.js';

describe('buildFullTextSynthesisPayload', () => {
  it('gộp metadata paper + nội dung Summary fulltext, giới hạn 8 bài', () => {
    const summaries = Array.from({ length: 10 }, (_, index) => ({
      _id: `s${index}`,
      paperId: `p${index}`,
      content: {
        tldr: `Tóm tắt ${index}`,
        studyType: 'RCT',
        mainResults: [{ finding: 'Tăng hypertrophy', numbers: 'p = 0.01' }],
        practicalTakeaways: ['Tăng volume từ từ'],
        conclusion: { summary: 'Volume cao hơn có lợi.' },
      },
    }));
    const papers = summaries.map((summary, index) => ({
      _id: summary.paperId,
      title: `Paper ${index}`,
      authors: ['Author'],
      year: 2024,
    }));

    const payload = buildFullTextSynthesisPayload(summaries, papers);
    expect(payload).toHaveLength(8);
    expect(payload[0]).toMatchObject({
      id: 1,
      summaryId: 's0',
      title: 'Paper 0',
      tldr: 'Tóm tắt 0',
      studyType: 'RCT',
    });
    expect(payload[0].mainResults[0]).toMatchObject({
      finding: 'Tăng hypertrophy',
      numbers: 'p = 0.01',
    });
  });


  it('không lỗi khi thiếu paper hoặc content', () => {
    const payload = buildFullTextSynthesisPayload(
      [{ _id: 's1', paperId: 'missing', content: null }],
      [],
    );
    expect(payload[0]).toMatchObject({
      title: 'Không rõ tiêu đề',
      tldr: '',
      mainResults: [],
    });
  });
});

describe('verifySynthesisAnswer', () => {
  const payload = [
    { id: 1, title: 'Paper A', mainResults: [{ numbers: '18.9 kg, p = 0.22' }] },
    { id: 2, title: 'Paper B', mainResults: [{ numbers: '42%' }] },
  ];

  it('đạt khi trích dẫn và số liệu đều nằm trong payload', () => {
    const result = verifySynthesisAnswer('Nhóm 1 set tăng 18.9 kg [1], bài B đạt 42% [2].', payload);
    expect(result.passed).toBe(true);
    expect(result.issues).toEqual([]);
  });

  it('bắt trích dẫn ngoài danh sách nguồn', () => {
    const result = verifySynthesisAnswer('Kết quả rất rõ [9].', payload);
    expect(result.passed).toBe(false);
    expect(result.issues.join(' ')).toContain('[9]');
  });

  it('bắt số liệu không có trong payload', () => {
    const result = verifySynthesisAnswer('Nhóm tập tăng 999.9 kg [1].', payload);
    expect(result.passed).toBe(false);
    expect(result.issues.join(' ')).toContain('999.9');
  });
});

describe('buildFullTextSynthesisPayload — retracted', () => {
  it('loại bài đã rút khỏi payload tổng hợp', () => {
    const summaries = [
      { _id: 's1', paperId: 'p1', content: { tldr: 'A' } },
      { _id: 's2', paperId: 'p2', content: { tldr: 'B' } },
    ];
    const papers = [
      { _id: 'p1', title: 'Retracted', isRetracted: true },
      { _id: 'p2', title: 'Kept' },
    ];
    const payload = buildFullTextSynthesisPayload(summaries, papers);
    expect(payload).toHaveLength(1);
    expect(payload[0].title).toBe('Kept');
    expect(payload[0].id).toBe(1);
  });
});

