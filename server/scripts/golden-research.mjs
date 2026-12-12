/**
 * Golden queries hồi quy cho pipeline tìm kiếm nghiên cứu:
 * chạy qua đúng đường thật (dịch câu hỏi -> 4 nguồn -> dedupe -> OA -> rank -> probe toàn văn)
 * và chấm theo kỳ vọng cố định. Cần mạng + AI_API_KEY; không chạy trong CI mặc định.
 * Chạy: npm --prefix server run golden:research
 */
import { translateQuestion } from '../src/services/ai/queryTranslator.js';
import { collectFromSources } from '../src/services/research/finder.js';
import { dedupeResults, rankResults } from '../src/services/research/ranker.js';
import { enrichFullTextAvailability } from '../src/services/research/oaCandidates.js';
import { probeTopCandidates } from '../src/services/research/probe.js';

const CASES = [
  {
    id: 'volume-sets',
    question: 'Tập kháng lực bao nhiêu set mỗi tuần cho một nhóm cơ để tăng cơ tối ưu?',
    minResults: 3,
    titleAny: ['systematic review', 'resistance training volume enhances'],
    expectLevel1: true,
  },
  {
    id: 'valsalva',
    question: 'Kỹ thuật thở Valsalva khi nâng tạ nặng có an toàn và hiệu quả thế nào?',
    minResults: 2,
    titleAny: ['valsalva', 'bracing', 'breathing', 'respiratory', 'intra-abdominal'],
  },
  {
    id: 'bone-density',
    question: 'Tập kháng lực có giúp tăng mật độ xương ở người lớn tuổi không?',
    minResults: 2,
    titleAny: ['bone', 'osteoporosis', 'density', 'mineral'],
  },
];

async function runPipeline(question) {
  const translated = await translateQuestion(question);
  const { results: raw } = await collectFromSources(translated.queries, {});
  const enriched = await enrichFullTextAvailability(dedupeResults(raw));
  const relevanceInput = { question, queries: translated.queries, concepts: translated.concepts };
  let ranked = rankResults(enriched, { openAccessOnly: true, fullTextOnly: false }, relevanceInput);
  if (!ranked.length && translated.concepts.length) {
    ranked = rankResults(enriched, { openAccessOnly: true, fullTextOnly: false }, {
      question,
      queries: translated.queries,
      concepts: [],
    });
  }
  const pool = ranked.filter((item) => item.hasFullText === true || item.fullTextUrl).slice(0, 20);
  let probed;
  try {
    probed = await probeTopCandidates(pool, { limit: 20 });
  } catch {
    probed = pool.map((item) => ({ ...item, keep: item.hasFullText === true }));
  }
  return probed.filter((item) => item.keep).slice(0, 8);
}

let failures = 0;

// Cache bản dịch: cùng câu hỏi (khác hoa thường/khoảng trắng) không gọi AI lần hai.
const first = await translateQuestion(CASES[0].question);
const second = await translateQuestion('  ' + CASES[0].question.toUpperCase() + '??  ');
const cacheOk = first.cached === false && second.cached === true;
console.log((cacheOk ? 'PASS' : 'FAIL') + ' translation-cache');
if (!cacheOk) failures += 1;

for (const testCase of CASES) {
  const top = await runPipeline(testCase.question);
  const problems = [];
  if (top.length < testCase.minResults) problems.push('chỉ có ' + top.length + ' kết quả (< ' + testCase.minResults + ')');
  const titles = top.map((item) => String(item.title || '').toLowerCase());
  const matched = testCase.titleAny.some((needle) => titles.some((title) => title.includes(needle)));
  if (!matched) problems.push('top 8 không chứa tiêu đề khớp: ' + testCase.titleAny.join(' | '));
  if (testCase.expectLevel1 && !top.some((item) => item.evidenceLevel === 1)) {
    problems.push('không có bài mức 1 trong top 8');
  }
  if (top.some((item) => item.isRetracted)) problems.push('có bài retracted trong top 8');
  console.log((problems.length ? 'FAIL' : 'PASS') + ' ' + testCase.id + ' (' + top.length + ' bài)');
  top.forEach((item, index) => {
    console.log('  ' + (index + 1) + '. [' + item.evidenceLevel + '/5] ' + String(item.title).slice(0, 90));
  });
  for (const problem of problems) console.log('  ! ' + problem);
  if (problems.length) failures += 1;
}

console.log(failures ? 'GOLDEN FAILURES: ' + failures : 'GOLDEN OK');
process.exit(failures ? 1 : 0);
