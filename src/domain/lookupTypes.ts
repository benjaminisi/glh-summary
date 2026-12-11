/**
 * Domain types for Google Doc SNP Lookup Sheets & Raw Genome Annotation
 */

import { ParsedReport, SectionCounts } from './types';

export type AlleleToken = 'A' | 'C' | 'G' | 'T' | 'INS' | 'DEL';

export type LookupSourceKind =
  | 'live-google-export'
  | 'live-google-api'
  | 'uploaded-docx'
  | 'builtin-snapshot';

export interface LookupTemplateRow {
  id: string;
  sectionId: string;
  orderIndex: number;
  gene: string;
  rawRsIdCell: string;
  rsId: string | null; // Canonical lowercase rs\d+, or null for structural/somatic rows (uVNTR, TET2)
  isDocWarnedAmbiguous: boolean; // Explicit ⚠ in the Google Doc cell
  isPalindromic: boolean; // Allele pair is A/T or C/G
  isStrandAmbiguousFlagged: boolean; // isDocWarnedAmbiguous || isPalindromic
  isRareFlagged: boolean; // "Rare" marker in Google Doc cell
  variant: string;
  typicalSpec: string;
  riskSpec: string;
  isRiskEstablished: boolean;
  isReferenceRisk: boolean; // True when reference/typical allele is also the risk allele
  isIndel: boolean;
  isStructuralOrSomatic: boolean;
  typicalAllele: AlleleToken | null;
  riskAllele: AlleleToken | null;
  studyAlleles: [AlleleToken, AlleleToken] | null;
  genotypesDisplay: string;
  description: string;
}

export interface LookupPathwaySection {
  id: string;
  orderIndex: number;
  heading: string;
  headingAnchorId?: string;
  rows: LookupTemplateRow[];
}

export interface LookupSheetTemplate {
  docId: string;
  sourceUrl: string;
  title: string;
  subtitle: string;
  howToSteps: string[];
  symbolsAndTerms: string[];
  sections: LookupPathwaySection[];
  footerDisclaimer: string;
  fetchedAtIso: string;
  sourceKind: LookupSourceKind;
  statusNotice?: string;
}

export type GenomePlatformKind =
  | '23andMe'
  | 'SelfDecode'
  | 'AncestryDNA'
  | 'VCF'
  | 'TabularRaw';

export interface ParsedRawGenome {
  fileName: string;
  fileByteLength: number;
  genomeFingerprint: string;
  platform: GenomePlatformKind;
  buildLabel?: string; // e.g., "GRCh37 / build 37" or "GRCh38" if detected in header
  genomeDateLabel?: string; // e.g., "Nov 8 06:10:15 2020" or "2024-01-01" if present in header
  totalVariantsScanned: number;
  calledVariantsScanned: number;
  /**
   * Compact map of lowercase rsID -> normalized uppercase raw genotype (e.g. "AG", "TT", "II", "DD", "DI", "--", "T").
   */
  genotypesByRsId: Map<string, string>;
}

export type RowAnnotationKind =
  | 'HOMOZYGOUS_RISK' // 2 risk copies on established-risk SNP
  | 'HETEROZYGOUS_RISK' // 1 risk copy on established-risk SNP
  | 'TYPICAL' // 0 risk copies on established-risk SNP
  | 'STUDY_CALLED' // Genotype found on a "Not established" SNP (neutral informational badge)
  | 'UNCALLED' // "--" or missing from user's raw data chip
  | 'NON_CHIP_MARKER'; // Structural repeat (MAOA uVNTR) or somatic VAF marker (TET2)

export interface AnnotatedLookupRow extends LookupTemplateRow {
  rawGenotype: string | null;
  alignedGenotype: string;
  wasStrandComplemented: boolean;
  isDefaultMinusStrandGeneFlip: boolean;
  isManualStrandFlip: boolean;
  isHemizygous: boolean;
  annotationKind: RowAnnotationKind;
  riskCopyCount: 0 | 1 | 2 | null;
  statusNote?: string;
}

export interface AnnotatedPathwaySection {
  section: LookupPathwaySection;
  rows: AnnotatedLookupRow[];
  counts: SectionCounts;
  startPageInPdf: number; // Populated during PDF layout
}

export interface AnnotatedLookupBundle {
  template: LookupSheetTemplate;
  genome: ParsedRawGenome;
  annotatedSections: AnnotatedPathwaySection[];
  /**
   * Interoperable ParsedReport representation so scoreAndSortSections,FocusControlPanel,
   * CSV export, and Coach Google Drive sharing work seamlessly.
   */
  report: ParsedReport;
}
