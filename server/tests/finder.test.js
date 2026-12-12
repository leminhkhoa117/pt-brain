import { describe, it, expect } from 'vitest';
import { dedupeResults, rankResults, scoreResult } from '../src/services/research/ranker.js';
import { assessFullText } from '../src/services/research/fullText.js';
import { reconstructAbstract } from '../src/services/research/openalex.js';
import {
  bestEvidenceLevel,
  evidenceLevelFromPublicationTypes,
  evidenceLevelFromTitle,
} from '../src/services/research/evidence.js';
import { researchSearchSchema } from '../src/validation/research.js';

const paper = (overrides = {}) => ({
  title: 'Paper',
  abstract: 'x'.repeat(300),
  authors: [],
  publicationTypes: [],
  evidenceLevel: 5,
  citationCount: 0,
  isOpenAccess: false,
  year: 2024,
  ...overrides,
});

describe('evidenceLevelFromPublicationTypes', () => {
  it('xếp meta-analysis và systematic review ở mức 1', () => {
    expect(evidenceLevelFromPublicationTypes(['Meta-Analysis']).level).toBe(1);
    expect(evidenceLevelFromPublicationTypes(['Systematic Review']).level).toBe(1);
  });

  it('xếp RCT ở mức 2, quan sát mức 3, case report mức 4', () => {
    expect(evidenceLevelFromPublicationTypes(['Randomized Controlled Trial']).level).toBe(2);
    expect(evidenceLevelFromPublicationTypes(['Cohort Study']).level).toBe(3);
    expect(evidenceLevelFromPublicationTypes(['Case Reports']).level).toBe(4);
  });

  it('suy từ tiêu đề khi publicationTypes chung chung', () => {
    expect(evidenceLevelFromTitle('A Systematic Review of Training Volume').level).toBe(1);
    expect(evidenceLevelFromTitle('Effects of Resistance Training on Strength: A Meta-Analysis').level).toBe(1);
    expect(evidenceLevelFromTitle('The Resistance Training Dose Response: Meta-Regressions Exploring Weekly Volume').level).toBe(1);
    expect(evidenceLevelFromTitle('A Randomized Controlled Trial of Deloading').level).toBe(2);
    expect(evidenceLevelFromTitle('A Cohort Study of Lifters and Injury').level).toBe(3);
    expect(bestEvidenceLevel({ types: ['article'], title: 'Training Volume: A Systematic Review', level: 5 })).toBe(1);
    expect(bestEvidenceLevel({ types: ['Meta-Analysis'], title: 'Plain Title', level: 5 })).toBe(1);
    expect(bestEvidenceLevel({ types: ['Journal Article'], title: 'Plain Title', level: 5 })).toBe(5);
  });

  it('không rõ -> mức 5', () => {
    expect(evidenceLevelFromPublicationTypes(['Journal Article']).level).toBe(5);
    expect(evidenceLevelFromPublicationTypes([]).level).toBe(5);
  });
});

describe('dedupeResults', () => {
  it('gộp cùng DOI và giữ thông tin tốt hơn', () => {
    const merged = dedupeResults([
      paper({ doi: '10.1/ABC', citationCount: 3, abstract: 'ngắn' }),
      paper({
        doi: '10.1/abc',
        citationCount: 50,
        abstract: 'abstract dài hơn '.repeat(20),
        isOpenAccess: true,
        pmid: '123',
        publicationTypes: ['Randomized Controlled Trial'],
      }),
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0].citationCount).toBe(50);
    expect(merged[0].isOpenAccess).toBe(true);
    expect(merged[0].pmid).toBe('123');
    expect(merged[0].evidenceLevel).toBe(2);
  });

  it('gộp theo PMID khi không có DOI, theo title khi không có cả hai', () => {
    expect(
      dedupeResults([paper({ pmid: '1', title: 'A' }), paper({ pmid: '1', title: 'A2' })]),
    ).toHaveLength(1);
    expect(
      dedupeResults([
        paper({ title: 'Same Title', doi: '' }),
        paper({ title: 'Same Title!', doi: '' }),
      ]),
    ).toHaveLength(1);
  });

  it('gộp tiêu đề gần giống khi thiếu DOI/PMID và giữ provenance', () => {
    const merged = dedupeResults([
      paper({
        title: 'Resistance Training Volume Enhances Muscle Hypertrophy',
        source: 'openalex',
        year: 2018,
      }),
      paper({
        title: 'Resistance training volume enhances muscle hypertrophy.',
        source: 'pubmed',
        year: 2019,
      }),
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0].providers.sort()).toEqual(['openalex', 'pubmed']);
  });

  it('không gộp khi năm lệch quá 1 hoặc DOI khác nhau', () => {
    expect(
      dedupeResults([
        paper({ title: 'Resistance Training Volume', doi: '', year: 2010 }),
        paper({ title: 'Resistance Training Volume', doi: '', year: 2020 }),
      ]),
    ).toHaveLength(2);
    expect(
      dedupeResults([
        paper({ title: 'Resistance Training Volume', doi: '10.1/a', year: 2018 }),
        paper({ title: 'Resistance Training Volume', doi: '10.1/b', year: 2018 }),
      ]),
    ).toHaveLength(2);
  });
});

describe('dedupeResults — mức bằng chứng từ tiêu đề', () => {
  it(' systematic review với type chung chung vẫn lên mức 1', () => {
    const merged = dedupeResults([
      paper({
        title: 'A Systematic Review of The Effects of Different Resistance Training Volumes on Muscle Hypertrophy',
        publicationTypes: ['article'],
        evidenceLevel: 5,
        doi: '10.2478/hukin-2022-0017',
      }),
    ]);
    expect(merged[0].evidenceLevel).toBe(1);
  });
});

describe('rankResults', () => {
  it('ưu tiên bằng chứng mạnh hơn', () => {
    const ranked = rankResults([
      paper({ title: 'Case', evidenceLevel: 4, citationCount: 100 }),
      paper({ title: 'Meta', evidenceLevel: 1, year: 2015 }),
    ]);
    expect(ranked[0].title).toBe('Meta');
  });

  it('lọc theo maxLevel, open access và full text', () => {
    const items = [
      paper({ title: 'Meta', evidenceLevel: 1, isOpenAccess: false }),
      paper({ title: 'RCT', evidenceLevel: 2, isOpenAccess: true }),
      paper({ title: 'PMC', evidenceLevel: 2, pmcid: 'PMC123', isOpenAccess: true }),
    ];
    expect(rankResults(items, { maxLevel: 2 })).toHaveLength(3);
    expect(rankResults(items, { maxLevel: 1 })).toHaveLength(1);
    expect(rankResults(items, { openAccessOnly: true })).toHaveLength(2);
    expect(rankResults(items, { fullTextOnly: true })).toHaveLength(1);
  });

  it('loại bài đã rút (retracted) khỏi kết quả', () => {
    const ranked = rankResults([
      paper({ title: 'Retracted RCT', evidenceLevel: 2, isOpenAccess: true, pmcid: 'PMC9', isRetracted: true }),
      paper({ title: 'Normal Paper', evidenceLevel: 2, isOpenAccess: true, pmcid: 'PMC10' }),
    ]);
    expect(ranked.map((item) => item.title)).toEqual(['Normal Paper']);
  });

  it('nâng mức bằng chứng theo tiêu đề RCT dù metadata gắn mức 5', () => {
    const ranked = rankResults([
      paper({ title: 'A Randomized Controlled Trial of Training Volume', evidenceLevel: 5 }),
    ]);
    expect(ranked[0].evidenceLevel).toBe(2);
  });

  it('điểm cao hơn khi mới, nhiều trích dẫn, open access', () => {
    const old = scoreResult(paper({ year: 2000, citationCount: 0 }), 2026);
    const recent = scoreResult(
      paper({ year: 2026, citationCount: 300, isOpenAccess: true }),
      2026,
    );
    expect(recent).toBeGreaterThan(old);
  });
});

describe('assessFullText', () => {
  it('ưu tiên PMC XML khi có PMCID + open access', () => {
    const info = assessFullText({ pmcid: 'PMC123', isOpenAccess: true, pdfUrl: 'https://x/y.pdf' });
    expect(info).toMatchObject({ hasFullText: true, fullTextSource: 'pmc_xml' });
  });

  it('nhận PDF trực tiếp', () => {
    const info = assessFullText({ pdfUrl: 'https://repo.example/paper.pdf' });
    expect(info).toMatchObject({ hasFullText: true, fullTextSource: 'pdf' });
    expect(info.fullTextLabel).toBe('Có PDF');
  });

  it('landing page không được tính là toàn văn chắc chắn', () => {
    const info = assessFullText({ fullTextUrl: 'https://publisher.example/article' });
    expect(info).toMatchObject({
      hasFullText: false,
      hasFullTextLink: true,
      fullTextSource: 'landing',
    });
  });

  it('chỉ abstract khi không có link', () => {
    const info = assessFullText({ abstract: 'x'.repeat(100) });
    expect(info).toMatchObject({ hasFullText: false, hasFullTextLink: false, fullTextSource: 'abstract' });
  });
});

describe('reconstructAbstract', () => {
  it('dựng lại câu từ inverted index', () => {
    const abstract = reconstructAbstract({
      Resistance: [0],
      training: [1],
      'increases': [2],
      strength: [3],
    });
    expect(abstract).toBe('Resistance training increases strength');
  });

  it('trả về rỗng với input rỗng', () => {
    expect(reconstructAbstract(null)).toBe('');
  });
});

describe('researchSearchSchema', () => {
  it('nhận câu hỏi hợp lệ và filter', () => {
    const parsed = researchSearchSchema.parse({
      question: 'Volume tập tối ưu cho hypertrophy là bao nhiêu?',
      filters: { yearFrom: 2015, maxLevel: 2, openAccessOnly: true, fullTextOnly: true },
    });
    expect(parsed.filters.maxLevel).toBe(2);
    expect(parsed.filters.fullTextOnly).toBe(true);
  });

  it('từ chối câu hỏi quá ngắn và năm ngược', () => {
    expect(() => researchSearchSchema.parse({ question: 'hi' })).toThrow();
    expect(() =>
      researchSearchSchema.parse({ question: 'câu hỏi đủ dài', filters: { yearFrom: 2025, yearTo: 2010 } }),
    ).toThrow();
  });
});
