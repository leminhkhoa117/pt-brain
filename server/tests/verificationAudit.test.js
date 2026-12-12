import { describe, expect, it } from 'vitest';
import { summarizeVerificationIssues } from '../src/services/ai/verificationAudit.js';

describe('summarizeVerificationIssues', () => {
  it('đếm passed/failed, lỗi lặp lại và vòng sửa', () => {
    const report = summarizeVerificationIssues([
      { content: { verification: { passed: true, issues: [], factsWarnings: [], rounds: 0, repairHistory: [] } } },
      {
        content: {
          verification: {
            passed: true,
            issues: [],
            factsWarnings: ['Trích nguyên văn không khớp...'],
            rounds: 2,
            repairHistory: [
              { round: 1, issues: ['Số 42.5 không khớp JSON dữ kiện.', 'Thiếu tiêu đề bài.'] },
              { round: 2, issues: ['Số 42.5 không khớp JSON dữ kiện.'] },
            ],
          },
        },
      },
      { content: { verification: { passed: false, issues: ['Số 42.5 không khớp JSON dữ kiện.'], factsWarnings: [], rounds: 2 } } },
      { content: {} },
    ]);
    expect(report).toMatchObject({
      total: 4,
      checked: 3,
      missingVerification: 1,
      passed: 2,
      failed: 1,
      factsWarningsTotal: 1,
      repairRoundsTotal: 4,
      avgRepairRounds: 1.33,
    });
    expect(report.roundsDistribution).toEqual({ 0: 1, 2: 2 });
    expect(report.topIssues).toEqual([{ issue: 'Số 42.5 không khớp JSON dữ kiện.', count: 1 }]);
    expect(report.topRepairIssues[0]).toEqual({ issue: 'Số 42.5 không khớp JSON dữ kiện.', count: 2 });
  });

  it('rỗng thì không chia cho 0', () => {
    expect(summarizeVerificationIssues([])).toMatchObject({ total: 0, checked: 0, avgRepairRounds: 0 });
  });
});
