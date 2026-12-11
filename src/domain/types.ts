/**
 * Core Domain Types for GLH-Summary
 */

export type ZygosityStatus =
  | 'HOMOZYGOUS_RISK' // 2 risk alleles (Orange highlight in PDF, or 2-copy fallback)
  | 'HETEROZYGOUS_RISK' // 1 risk allele (Yellow highlight in PDF, or 1-copy fallback)
  | 'PROTECTIVE' // 1 or 2 copies of a beneficial allele (Green highlight in PDF)
  | 'WILD' // 0 copies of effect allele (No highlight, called genotype)
  | 'UNCALLED'; // "--" or untested genotype in raw genetic data

export type HighlightColorKind = 'ORANGE' | 'YELLOW' | 'GREEN' | 'NONE';

export interface SnpRow {
  id: string;
  pageNumber: number; // 1-indexed page in the original PDF
  yTopPdf: number; // PDF coordinate from bottom (for exact PDF /XYZ navigation)
  yTopViewport: number; // Top-down viewport coordinate (for in-app highlight)
  gene: string;
  rsId: string;
  yourGenotype: string;
  effectAllele: string;
  effectAlleleFrequency: string;
  notes: string;
  highlightColor: HighlightColorKind;
  alleleMatchCount: number | null; // 0, 1, 2, or null if uncalled/indeterminate
  status: ZygosityStatus;
  lookupMeta?: {
    isStudyOnly?: boolean;
    isNonChipMarker?: boolean;
    isRare?: boolean;
    isPalindromic?: boolean;
    isReferenceRisk?: boolean;
    rawGenotype?: string | null;
    wasStrandComplemented?: boolean;
    variantLabel?: string;
    typicalSpec?: string;
    statusNote?: string;
  };
}

export interface ArticleSection {
  id: string;
  orderIndex: number;
  title: string; // Clean title without "Article:" prefix (e.g., "Vitamin B12")
  rawHeading: string; // Original heading (e.g., "Article: Vitamin B12")
  topicId: string;
  topicTitle: string; // Clean parent Topic name (e.g., "Nutrients – Vitamins and Minerals")
  startPage: number; // 1-indexed page where heading appears
  endPage: number; // Last page containing rows of this article
  headingYTopPdf: number; // PDF Y coordinate (bottom-up) for internal /GoTo /XYZ link
  headingYTopViewport: number; // Top-down Y coordinate (0..pageHeight) for in-app scroll
  pageHeight: number;
  externalUrl?: string; // Original Genetic Lifehacks article URL if present
  rows: SnpRow[];
  counts: SectionCounts;
}

export interface TopicRollup {
  id: string;
  orderIndex: number;
  title: string; // Clean title without "Topic:" prefix
  rawHeading: string;
  startPage: number;
  endPage: number;
  headingYTopPdf: number;
  headingYTopViewport: number;
  pageHeight: number;
  articleCount: number;
  articles: ArticleSection[];
  rows: SnpRow[];
  counts: SectionCounts;
}

export interface SectionCounts {
  homozygousCount: number; // HOMOZYGOUS_RISK
  heterozygousCount: number; // HETEROZYGOUS_RISK
  protectiveCount: number; // PROTECTIVE (green)
  wildCount: number; // WILD (unhighlighted called)
  nonRiskCalledCount: number; // wildCount + protectiveCount
  calledCount: number; // homozygous + heterozygous + wild + protective
  uncalledCount: number; // UNCALLED ("--")
  totalListedCount: number; // calledCount + uncalledCount
  // Optional metadata for Lookup Sheet mode ("Not established" study-only SNPs)
  studyCalledCount?: number;
  studyUncalledCount?: number;
  studyTotalCount?: number;
  allRowsTotalCount?: number;
}

export interface ParsedReport {
  fileName: string;
  fileByteLength: number;
  reportFingerprint: string;
  clientLabel?: string; // e.g., "M D" from "Created for: M D"
  reportDateLabel?: string; // e.g., "4/15/26, 10:10 PM" if present
  totalPages: number;
  usedColorGroundTruth: boolean; // False if PDF lacked background colors and fell back to text matching
  warnings: string[];
  topics: TopicRollup[];
  articles: ArticleSection[];
  overallCounts: SectionCounts;
}

export type SummaryViewMode = 'articles' | 'topics';

export interface ScoringControls {
  /**
   * 0 = Pure Homozygous Ratio, 0.5 = 50/50 Ratio & Count (default), 1 = Pure Normalized Count
   */
  homoContinuum: number;
  /**
   * 0 = Ignore Heterozygous SNPs, 0.3 = Default weight (30%), 0.5 = 1-vs-2 allele dosage, 1 = Equal to Homozygous
   */
  hetWeight: number;
  /**
   * 0 = Pure Heterozygous Ratio, 0.5 = 50/50 Ratio & Count (default), 1 = Pure Normalized Count
   */
  hetContinuum: number;
  /**
   * Default false: ratios divide by Measured/Called SNPs only.
   * When true: ratios divide by All Listed SNPs (including "--" uncalled).
   */
  includeUncalledInDenominator: boolean;
  /**
   * Minimum measured (called) SNPs required to display a section (default 1).
   */
  minMeasuredSnps: number;
}

export const DEFAULT_SCORING_CONTROLS: ScoringControls = {
  homoContinuum: 0.5,
  hetWeight: 0.3,
  hetContinuum: 0.5,
  includeUncalledInDenominator: false,
  minMeasuredSnps: 1,
};

export interface ScoredSummaryItem {
  kind: 'article' | 'topic';
  id: string;
  rank: number; // 1-based rank among filtered items
  orderIndex: number;
  title: string;
  subtitle?: string; // Topic badge for articles, or "24 articles" for topics
  topicId: string;
  startPage: number;
  endPage: number;
  headingYTopPdf: number;
  headingYTopViewport: number;
  pageHeight: number;
  externalUrl?: string;
  counts: SectionCounts;
  denominator: number;
  homoRatio: number; // 0..1
  hetRatio: number; // 0..1
  wildRatio: number; // 0..1 (nonRiskCalledCount / denominator)
  normalizedHomoCount: number; // 0..1
  normalizedHetCount: number; // 0..1
  homoTerm: number;
  hetTerm: number;
  score: number;
  isSmallSample: boolean; // True when calledCount > 0 && calledCount <= 2
  rows: SnpRow[];
  matchReason?: string; // Populated when search query matches gene/RSID/notes
}

export type TextComfortSize = 'standard' | 'large' | 'xlarge';
