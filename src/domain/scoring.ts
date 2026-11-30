import {
  ArticleSection,
  DEFAULT_SCORING_CONTROLS,
  ScoredSummaryItem,
  ScoringControls,
  SectionCounts,
  SnpRow,
  SummaryViewMode,
  TopicRollup,
} from './types';

const EPSILON = 1e-9;

export function computeSectionCounts(rows: SnpRow[]): SectionCounts {
  let homozygousCount = 0;
  let heterozygousCount = 0;
  let protectiveCount = 0;
  let wildCount = 0;
  let uncalledCount = 0;

  for (const r of rows) {
    switch (r.status) {
      case 'HOMOZYGOUS_RISK':
        homozygousCount++;
        break;
      case 'HETEROZYGOUS_RISK':
        heterozygousCount++;
        break;
      case 'PROTECTIVE':
        protectiveCount++;
        break;
      case 'WILD':
        wildCount++;
        break;
      case 'UNCALLED':
        uncalledCount++;
        break;
    }
  }

  const nonRiskCalledCount = wildCount + protectiveCount;
  const calledCount = homozygousCount + heterozygousCount + nonRiskCalledCount;
  const totalListedCount = calledCount + uncalledCount;

  return {
    homozygousCount,
    heterozygousCount,
    protectiveCount,
    wildCount,
    nonRiskCalledCount,
    calledCount,
    uncalledCount,
    totalListedCount,
  };
}

export function isDefaultScoringControls(controls: ScoringControls): boolean {
  return (
    Math.abs(controls.homoContinuum - DEFAULT_SCORING_CONTROLS.homoContinuum) < EPSILON &&
    Math.abs(controls.hetWeight - DEFAULT_SCORING_CONTROLS.hetWeight) < EPSILON &&
    Math.abs(controls.hetContinuum - DEFAULT_SCORING_CONTROLS.hetContinuum) < EPSILON &&
    controls.includeUncalledInDenominator ===
      DEFAULT_SCORING_CONTROLS.includeUncalledInDenominator &&
    controls.minMeasuredSnps === DEFAULT_SCORING_CONTROLS.minMeasuredSnps
  );
}

function clamp01(val: number): number {
  if (Number.isNaN(val)) return 0;
  return Math.max(0, Math.min(1, val));
}

export interface ScoreAndFilterOptions {
  viewMode: SummaryViewMode;
  articles: ArticleSection[];
  topics: TopicRollup[];
  controls: ScoringControls;
  topicFilterId?: string; // 'ALL' or specific topicId
  searchQuery?: string;
  onlyStarredIds?: Set<string> | null;
}

export interface ScoredSummaryResult {
  items: ScoredSummaryItem[];
  hiddenByMinSnpsCount: number;
  totalBeforeFilters: number;
  maxWeightedCountScale: number;
}

/**
 * Evaluates whether a section matches a plain-English search query across:
 * 1. Section title / parent topic title
 * 2. Gene symbol (e.g., "MTHFR", "COMT", "VDR")
 * 3. RS ID (e.g., "rs1801133", "i5007876")
 * 4. Notes text (e.g., "homocysteine", "kidney stones", "histamine")
 * Returns `{ matched: boolean, reason?: string }`.
 */
export function matchSectionQuery(
  title: string,
  subtitle: string | undefined,
  rows: SnpRow[],
  rawQuery: string
): { matched: boolean; reason?: string } {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return { matched: true };

  if (title.toLowerCase().includes(q)) {
    return { matched: true };
  }
  if (subtitle && subtitle.toLowerCase().includes(q)) {
    return { matched: true, reason: `In topic "${subtitle}"` };
  }

  // Check RS ID exact/substring match
  const matchingRs = rows.filter((r) => r.rsId.toLowerCase().includes(q));
  if (matchingRs.length > 0) {
    return {
      matched: true,
      reason: `Contains ${matchingRs[0].rsId} (${matchingRs[0].gene})`,
    };
  }

  // Check Gene match
  const matchingGenes = rows.filter((r) => r.gene.toLowerCase().includes(q));
  if (matchingGenes.length > 0) {
    const uniqueGenes = Array.from(new Set(matchingGenes.map((r) => r.gene)));
    return {
      matched: true,
      reason: `Matches gene ${uniqueGenes.slice(0, 2).join(', ')} (${matchingGenes.length} SNP${
        matchingGenes.length === 1 ? '' : 's'
      })`,
    };
  }

  // Check Notes keyword match
  const matchingNotes = rows.filter((r) => r.notes.toLowerCase().includes(q));
  if (matchingNotes.length > 0) {
    return {
      matched: true,
      reason: `Matches "${rawQuery.trim()}" in ${matchingNotes.length} SNP note${
        matchingNotes.length === 1 ? '' : 's'
      }`,
    };
  }

  return { matched: false };
}

/**
 * Computes deterministic allele-burden hot-spot scores and ranks sections.
 *
 * Mathematical Formula:
 *   N(s)     = includeUncalledInDenominator ? totalListedCount : calledCount
 *   R_homo   = N(s) > 0 ? H2(s) / N(s) : 0
 *   R_het    = N(s) > 0 ? H1(s) / N(s) : 0
 *   C_max    = max(1, max_k (H2(k) + w_het * H1(k)))   [computed over all sections in active view]
 *   K_homo   = H2(s) / C_max
 *   K_het    = H1(s) / C_max
 *   HomoTerm = (1 - alpha_homo) * R_homo + alpha_homo * K_homo
 *   HetTerm  = (1 - alpha_het)  * R_het  + alpha_het  * K_het
 *   Score(s) = HomoTerm + w_het * HetTerm
 */
export function scoreAndSortSections(options: ScoreAndFilterOptions): ScoredSummaryResult {
  const {
    viewMode,
    articles,
    topics,
    controls,
    topicFilterId = 'ALL',
    searchQuery = '',
    onlyStarredIds = null,
  } = options;

  const alphaHomo = clamp01(controls.homoContinuum);
  const wHet = clamp01(controls.hetWeight);
  const alphaHet = clamp01(controls.hetContinuum);
  const minSnps = Math.max(0, Math.floor(controls.minMeasuredSnps));

  const rawSource =
    viewMode === 'articles'
      ? articles.map((a) => ({
          kind: 'article' as const,
          id: a.id,
          orderIndex: a.orderIndex,
          title: a.title,
          subtitle: a.topicTitle,
          topicId: a.topicId,
          startPage: a.startPage,
          endPage: a.endPage,
          headingYTopPdf: a.headingYTopPdf,
          headingYTopViewport: a.headingYTopViewport,
          pageHeight: a.pageHeight,
          externalUrl: a.externalUrl,
          counts: a.counts,
          rows: a.rows,
        }))
      : topics.map((t) => ({
          kind: 'topic' as const,
          id: t.id,
          orderIndex: t.orderIndex,
          title: t.title,
          subtitle: `${t.articleCount} section${t.articleCount === 1 ? '' : 's'}`,
          topicId: t.id,
          startPage: t.startPage,
          endPage: t.endPage,
          headingYTopPdf: t.headingYTopPdf,
          headingYTopViewport: t.headingYTopViewport,
          pageHeight: t.pageHeight,
          externalUrl: undefined,
          counts: t.counts,
          rows: t.rows,
        }));

  // Compute shared count scale across all sections in the active view mode
  // so search or star filters don't unexpectedly alter a section's underlying score.
  let maxWeighted = 0;
  for (const s of rawSource) {
    const weighted = s.counts.homozygousCount + wHet * s.counts.heterozygousCount;
    if (weighted > maxWeighted) {
      maxWeighted = weighted;
    }
  }
  const cMax = Math.max(1, maxWeighted);

  let hiddenByMinSnpsCount = 0;
  const scored: ScoredSummaryItem[] = [];

  for (const s of rawSource) {
    if (viewMode === 'articles' && topicFilterId !== 'ALL' && s.topicId !== topicFilterId) {
      continue;
    }
    if (onlyStarredIds && !onlyStarredIds.has(s.id)) {
      continue;
    }

    const queryResult = matchSectionQuery(s.title, s.subtitle, s.rows, searchQuery);
    if (!queryResult.matched) {
      continue;
    }

    if (s.counts.calledCount < minSnps) {
      hiddenByMinSnpsCount++;
      continue;
    }

    const denom = controls.includeUncalledInDenominator
      ? s.counts.totalListedCount
      : s.counts.calledCount;

    const homoRatio = denom > 0 ? s.counts.homozygousCount / denom : 0;
    const hetRatio = denom > 0 ? s.counts.heterozygousCount / denom : 0;
    const wildRatio = denom > 0 ? s.counts.nonRiskCalledCount / denom : 0;

    const normalizedHomoCount = s.counts.homozygousCount / cMax;
    const normalizedHetCount = s.counts.heterozygousCount / cMax;

    const homoTerm = (1 - alphaHomo) * homoRatio + alphaHomo * normalizedHomoCount;
    const hetTerm = (1 - alphaHet) * hetRatio + alphaHet * normalizedHetCount;
    const score = homoTerm + wHet * hetTerm;

    scored.push({
      ...s,
      rank: 0,
      denominator: denom,
      homoRatio,
      hetRatio,
      wildRatio,
      normalizedHomoCount,
      normalizedHetCount,
      homoTerm,
      hetTerm,
      score,
      isSmallSample: s.counts.calledCount > 0 && s.counts.calledCount <= 2,
      matchReason: queryResult.reason,
    });
  }

  // Deterministic sort with clear tie-breakers
  scored.sort((a, b) => {
    if (Math.abs(b.score - a.score) > EPSILON) {
      return b.score - a.score;
    }
    if (b.counts.homozygousCount !== a.counts.homozygousCount) {
      return b.counts.homozygousCount - a.counts.homozygousCount;
    }
    if (Math.abs(b.homoRatio - a.homoRatio) > EPSILON) {
      return b.homoRatio - a.homoRatio;
    }
    if (b.counts.heterozygousCount !== a.counts.heterozygousCount) {
      return b.counts.heterozygousCount - a.counts.heterozygousCount;
    }
    if (Math.abs(b.hetRatio - a.hetRatio) > EPSILON) {
      return b.hetRatio - a.hetRatio;
    }
    if (b.denominator !== a.denominator) {
      return b.denominator - a.denominator;
    }
    return a.orderIndex - b.orderIndex;
  });

  scored.forEach((item, idx) => {
    item.rank = idx + 1;
  });

  return {
    items: scored,
    hiddenByMinSnpsCount,
    totalBeforeFilters: rawSource.length,
    maxWeightedCountScale: cMax,
  };
}

/**
 * Generates plain-English audit lines describing the exact active control settings
 * for display on saved/shared PDFs and coach messages.
 */
export function formatControlsAuditSummary(
  controls: ScoringControls,
  viewMode: SummaryViewMode
): { isDefault: boolean; headline: string; detailLines: string[] } {
  const isDefault = isDefaultScoringControls(controls);
  const viewLabel =
    viewMode === 'articles' ? 'Individual Sections (Articles)' : 'Broad Categories (Topics)';

  const homoPctCount = Math.round(controls.homoContinuum * 100);
  const homoPctRatio = 100 - homoPctCount;
  const homoBasis =
    homoPctCount === 0
      ? '100% Ratio (Density)'
      : homoPctCount === 100
        ? '100% Absolute Count'
        : `${homoPctRatio}% Ratio / ${homoPctCount}% Count Blend`;

  const hetWeightPct = Math.round(controls.hetWeight * 100);
  const hetPctCount = Math.round(controls.hetContinuum * 100);
  const hetPctRatio = 100 - hetPctCount;
  const hetSummary =
    hetWeightPct === 0
      ? '0% (Not included in ranking)'
      : `${hetWeightPct}% weight (${
          hetPctCount === 0
            ? '100% Ratio'
            : hetPctCount === 100
              ? '100% Count'
              : `${hetPctRatio}% Ratio / ${hetPctCount}% Count`
        })`;

  const denomSummary = controls.includeUncalledInDenominator
    ? 'All Listed SNPs (including untested "--" rows)'
    : 'Measured / Called SNPs only (excluding untested "--" rows)';

  const minSnpsSummary =
    controls.minMeasuredSnps <= 1
      ? 'All sections shown (minimum 1 measured SNP)'
      : `Sections with at least ${controls.minMeasuredSnps} measured SNPs`;

  return {
    isDefault,
    headline: isDefault
      ? `Default Hot-Spot Ranking — ${viewLabel}`
      : `Custom Focus Ranking — ${viewLabel}`,
    detailLines: [
      `View Level: ${viewLabel}`,
      `Homozygous (2 Risk Alleles) Focus: ${homoBasis}`,
      `Heterozygous (1 Risk Allele) Contribution: ${hetSummary}`,
      `Ratio Denominator: ${denomSummary}`,
      `Small-Section Filter: ${minSnpsSummary}`,
    ],
  };
}
