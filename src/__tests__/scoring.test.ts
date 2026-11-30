import { describe, expect, it } from 'vitest';
import {
  computeSectionCounts,
  formatControlsAuditSummary,
  isDefaultScoringControls,
  scoreAndSortSections,
} from '../domain/scoring';
import {
  ArticleSection,
  DEFAULT_SCORING_CONTROLS,
  ScoringControls,
  SnpRow,
  TopicRollup,
  ZygosityStatus,
} from '../domain/types';

function makeRows(spec: {
  homo?: number;
  het?: number;
  wild?: number;
  protective?: number;
  uncalled?: number;
  gene?: string;
  rsPrefix?: string;
  note?: string;
}): SnpRow[] {
  const rows: SnpRow[] = [];
  const pushMany = (count: number, status: ZygosityStatus) => {
    for (let i = 0; i < count; i++) {
      rows.push({
        id: `r-${rows.length}`,
        pageNumber: 2,
        yTopPdf: 700,
        yTopViewport: 92,
        gene: spec.gene ?? 'GENE1',
        rsId: `${spec.rsPrefix ?? 'rs100'}${rows.length}`,
        yourGenotype: status === 'UNCALLED' ? '--' : 'AA',
        effectAllele: 'A',
        effectAlleleFrequency: '0.25',
        notes: spec.note ?? 'Sample SNP note',
        highlightColor:
          status === 'HOMOZYGOUS_RISK'
            ? 'ORANGE'
            : status === 'HETEROZYGOUS_RISK'
              ? 'YELLOW'
              : status === 'PROTECTIVE'
                ? 'GREEN'
                : 'NONE',
        alleleMatchCount: status === 'UNCALLED' ? null : 1,
        status,
      });
    }
  };

  pushMany(spec.homo ?? 0, 'HOMOZYGOUS_RISK');
  pushMany(spec.het ?? 0, 'HETEROZYGOUS_RISK');
  pushMany(spec.wild ?? 0, 'WILD');
  pushMany(spec.protective ?? 0, 'PROTECTIVE');
  pushMany(spec.uncalled ?? 0, 'UNCALLED');
  return rows;
}

function makeArticle(
  idx: number,
  title: string,
  rows: SnpRow[],
  topicId = 'topic-1',
  topicTitle = 'Nutrients'
): ArticleSection {
  return {
    id: `art-${idx}`,
    orderIndex: idx,
    title,
    rawHeading: `Article: ${title}`,
    topicId,
    topicTitle,
    startPage: 2 + idx,
    endPage: 2 + idx,
    headingYTopPdf: 740,
    headingYTopViewport: 52,
    pageHeight: 792,
    rows,
    counts: computeSectionCounts(rows),
  };
}

describe('scoreAndSortSections — mathematical & UX invariants', () => {
  const artSingleSnp = makeArticle(0, 'Hunter-Gatherer', makeRows({ homo: 1 })); // 1/1 = 100%, count=1
  const artDenseMedium = makeArticle(
    1,
    'Vitamin B12',
    makeRows({ homo: 3, het: 2, wild: 1, gene: 'MTRR', note: 'homocysteine pathway' })
  ); // 3/6 = 50%, count=3
  const artLargeHighCount = makeArticle(
    2,
    'Histamine',
    makeRows({ homo: 6, het: 0, wild: 18, uncalled: 6, gene: 'AOC1' })
  ); // 6/24 = 25% called (or 6/30 = 20% listed), count=6
  const artHetHeavy = makeArticle(
    3,
    'Vitamin K',
    makeRows({ homo: 0, het: 8, wild: 2, gene: 'VKORC1' })
  ); // 0% homo, 80% het, 8 het count

  const articles = [artSingleSnp, artDenseMedium, artLargeHighCount, artHetHeavy];
  const topics: TopicRollup[] = [
    {
      id: 'topic-1',
      orderIndex: 0,
      title: 'Nutrients',
      rawHeading: 'Topic: Nutrients',
      startPage: 2,
      endPage: 5,
      headingYTopPdf: 740,
      headingYTopViewport: 52,
      pageHeight: 792,
      articleCount: articles.length,
      articles,
      rows: articles.flatMap((a) => a.rows),
      counts: computeSectionCounts(articles.flatMap((a) => a.rows)),
    },
  ];

  it('uses balanced defaults (1: 50/50, 2: 30% weight, 3: 50/50) and flags small samples', () => {
    expect(DEFAULT_SCORING_CONTROLS).toEqual({
      homoContinuum: 0.5,
      hetWeight: 0.3,
      hetContinuum: 0.5,
      includeUncalledInDenominator: false,
      minMeasuredSnps: 1,
    });
    expect(isDefaultScoringControls(DEFAULT_SCORING_CONTROLS)).toBe(true);

    const res = scoreAndSortSections({
      viewMode: 'articles',
      articles,
      topics,
      controls: DEFAULT_SCORING_CONTROLS,
    });

    // Histamine: 0.625, Vitamin B12: 0.600, Hunter-Gatherer (1 SNP): 0.5833, Vitamin K: 0.320
    expect(res.items.map((i) => i.title)).toEqual([
      'Histamine',
      'Vitamin B12',
      'Hunter-Gatherer',
      'Vitamin K',
    ]);
    expect(res.items.find((i) => i.title === 'Hunter-Gatherer')?.isSmallSample).toBe(true);
    expect(res.items.find((i) => i.title === 'Vitamin B12')?.isSmallSample).toBe(false);
  });

  it('sorts strictly by Homozygous Ratio at pure Ratio pole (0 / 0 / 0) and Pure Count at (1 / 0 / 0)', () => {
    const pureRatio = scoreAndSortSections({
      viewMode: 'articles',
      articles,
      topics,
      controls: {
        ...DEFAULT_SCORING_CONTROLS,
        homoContinuum: 0,
        hetWeight: 0,
        hetContinuum: 0,
      },
    });
    expect(pureRatio.items.map((i) => i.title)).toEqual([
      'Hunter-Gatherer', // 100%
      'Vitamin B12', // 50%
      'Histamine', // 25%
      'Vitamin K', // 0%
    ]);

    const pureCount = scoreAndSortSections({
      viewMode: 'articles',
      articles,
      topics,
      controls: {
        ...DEFAULT_SCORING_CONTROLS,
        homoContinuum: 1,
        hetWeight: 0,
        hetContinuum: 0,
      },
    });
    expect(pureCount.items.map((i) => i.title)).toEqual([
      'Histamine', // 6 homo
      'Vitamin B12', // 3 homo
      'Hunter-Gatherer', // 1 homo
      'Vitamin K', // 0 homo
    ]);
  });

  it('preserves exact biological allele-burden proportionality in Count mode (8 Het * 0.5 = 4 > 3 Homo)', () => {
    const controls: ScoringControls = {
      ...DEFAULT_SCORING_CONTROLS,
      homoContinuum: 1,
      hetWeight: 0.5,
      hetContinuum: 1,
    };
    const res = scoreAndSortSections({
      viewMode: 'articles',
      articles,
      topics,
      controls,
    });

    expect(res.items[0].title).toBe('Histamine');
    expect(res.items[1].title).toBe('Vitamin B12');
    expect(res.items[2].title).toBe('Vitamin K');
    expect(res.items[1].score).toBeCloseTo(res.items[2].score, 6);

    const resHigherHet = scoreAndSortSections({
      viewMode: 'articles',
      articles,
      topics,
      controls: { ...controls, hetWeight: 0.6 },
    });
    expect(resHigherHet.items.map((i) => i.title)).toEqual([
      'Histamine', // 6.0
      'Vitamin K', // 0.6 * 8 = 4.8
      'Vitamin B12', // 3 + 0.6 * 2 = 4.2
      'Hunter-Gatherer', // 1.0
    ]);
  });

  it('includes uncalled "--" rows in ratio denominator when toggled on', () => {
    const resExcluded = scoreAndSortSections({
      viewMode: 'articles',
      articles: [artLargeHighCount],
      topics,
      controls: DEFAULT_SCORING_CONTROLS,
    });
    expect(resExcluded.items[0].homoRatio).toBeCloseTo(6 / 24, 6);

    const resIncluded = scoreAndSortSections({
      viewMode: 'articles',
      articles: [artLargeHighCount],
      topics,
      controls: { ...DEFAULT_SCORING_CONTROLS, includeUncalledInDenominator: true },
    });
    expect(resIncluded.items[0].homoRatio).toBeCloseTo(6 / 30, 6);
  });

  it('filters small-denominator sections via minMeasuredSnps and reports hidden count', () => {
    const res = scoreAndSortSections({
      viewMode: 'articles',
      articles,
      topics,
      controls: { ...DEFAULT_SCORING_CONTROLS, minMeasuredSnps: 3 },
    });
    expect(res.hiddenByMinSnpsCount).toBe(1); // Hunter-Gatherer (1 SNP) hidden
    expect(res.items.map((i) => i.title)).toEqual(['Histamine', 'Vitamin B12', 'Vitamin K']);
  });

  it('searches across section titles, genes, RS IDs, and notes with plain-English reasons', () => {
    const byGene = scoreAndSortSections({
      viewMode: 'articles',
      articles,
      topics,
      controls: DEFAULT_SCORING_CONTROLS,
      searchQuery: 'mtrr',
    });
    expect(byGene.items).toHaveLength(1);
    expect(byGene.items[0].title).toBe('Vitamin B12');
    expect(byGene.items[0].matchReason).toContain('Matches gene MTRR');

    const byNote = scoreAndSortSections({
      viewMode: 'articles',
      articles,
      topics,
      controls: DEFAULT_SCORING_CONTROLS,
      searchQuery: 'homocysteine',
    });
    expect(byNote.items).toHaveLength(1);
    expect(byNote.items[0].matchReason).toContain('homocysteine');
  });

  it('formats clear human-readable audit summaries for default and custom settings', () => {
    const defAudit = formatControlsAuditSummary(DEFAULT_SCORING_CONTROLS, 'articles');
    expect(defAudit.isDefault).toBe(true);
    expect(defAudit.headline).toContain('Default');

    const customAudit = formatControlsAuditSummary(
      {
        homoContinuum: 0.4,
        hetWeight: 0.5,
        hetContinuum: 1,
        includeUncalledInDenominator: true,
        minMeasuredSnps: 3,
      },
      'topics'
    );
    expect(customAudit.isDefault).toBe(false);
    expect(customAudit.detailLines.join(' | ')).toContain('60% Ratio / 40% Count');
    expect(customAudit.detailLines.join(' | ')).toContain('50% weight (100% Count)');
  });
});
