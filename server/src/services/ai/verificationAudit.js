/**
 * Tổng hợp lỗi kiểm chứng từ các Summary đã lưu để biết writer hay sai ở đâu,
 * làm cơ sở sửa prompt. Hàm thuần, không đụng DB.
 */
export function summarizeVerificationIssues(summaries = []) {
  const issueCounts = new Map();
  const repairIssueCounts = new Map();
  const roundCounts = new Map();
  let checked = 0;
  let passed = 0;
  let failed = 0;
  let factsWarningsTotal = 0;
  let repairRoundsTotal = 0;

  const bump = (map, issue) => {
    const key = String(issue || '').trim().slice(0, 200);
    if (!key) return;
    map.set(key, (map.get(key) || 0) + 1);
  };

  for (const summary of summaries) {
    const verification = summary?.content?.verification;
    if (!verification || typeof verification !== 'object') continue;
    checked += 1;
    if (verification.passed) passed += 1;
    else failed += 1;
    for (const issue of verification.issues || []) bump(issueCounts, issue);
    for (const entry of verification.repairHistory || []) {
      for (const issue of entry?.issues || []) bump(repairIssueCounts, issue);
    }
    factsWarningsTotal += (verification.factsWarnings || []).length;
    const rounds = Number(verification.rounds || 0);
    repairRoundsTotal += rounds;
    roundCounts.set(rounds, (roundCounts.get(rounds) || 0) + 1);
  }

  const toList = (map) =>
    [...map.entries()]
      .map(([issue, count]) => ({ issue, count }))
      .sort((a, b) => b.count - a.count);

  return {
    total: summaries.length,
    checked,
    missingVerification: summaries.length - checked,
    passed,
    failed,
    factsWarningsTotal,
    repairRoundsTotal,
    avgRepairRounds: checked ? Number((repairRoundsTotal / checked).toFixed(2)) : 0,
    roundsDistribution: Object.fromEntries(
      [...roundCounts.entries()].sort((a, b) => a[0] - b[0]),
    ),
    topIssues: toList(issueCounts).slice(0, 20),
    topRepairIssues: toList(repairIssueCounts).slice(0, 20),
  };
}
