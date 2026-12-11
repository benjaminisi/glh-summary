/**
 * Strand-Aware Genome Annotator for Google Doc SNP Lookup Sheets
 * ==============================================================
 * Combines a `LookupSheetTemplate` with a client's `ParsedRawGenome` (100% locally):
 *   1. Automatically complements reverse-strand coding notation (`A↔T`, `C↔G`) for
 *      non-palindromic SNPs when raw forward-strand calls match the complement pair
 *      (e.g., `MTHFR rs1801133` C677T where raw forward `AA` -> `TT`, `AG` -> `CT`).
 *   2. Applies verified GRCh38 forward-strand orientation for palindromic (`A/T`, `C/G`)
 *      minus-strand gene SNPs (`PEMT rs12325817` `-744G>C`, chr17 `-` strand, where
 *      forward-strand `G` = coding `C` risk allele and forward-strand `C` = coding `G`
 *      typical allele), plus supports transparent user manual flip overrides on any
 *      palindromic SNP.
 *   3. Accurately scores Reference-is-Risk loci (`MTR rs2275565`, `MAT1A rs7087728`,
 *      `HNMT rs1050891`), indels (`DHFR rs70991108`, `MMACHC rs398124292`), male X-linked
 *      hemizygous 1-base calls (`MAOA`, `MAOB`), `"Not established"` study-only rows,
 *      and non-chip structural/somatic rows (`MAOA uVNTR`, `TET2`).
 */

import {
  AlleleToken,
  AnnotatedLookupBundle,
  AnnotatedLookupRow,
  AnnotatedPathwaySection,
  LookupPathwaySection,
  LookupSheetTemplate,
  LookupTemplateRow,
  ParsedRawGenome,
  RowAnnotationKind,
} from './lookupTypes';
import {
  ArticleSection,
  ParsedReport,
  SectionCounts,
  SnpRow,
  TopicRollup,
  ZygosityStatus,
} from './types';

/**
 * Palindromic (`A/T` or `C/G`) SNPs whose Google Doc notation uses the gene's MINUS (`-`)
 * coding strand rather than the GRCh37/GRCh38 PLUS (`+`) forward genomic strand reported by
 * 23andMe, SelfDecode, AncestryDNA, and standard VCFs:
 *
 * Verified Audit of All Palindromic Established-Risk Loci in the Methylation Sheet:
 *   - `FUT2 rs1047781` (chr19 `+` strand, A/T): Doc A>T is `+` strand -> no flip
 *   - `PEMT rs12325817` (chr17 `-` strand, -744G>C): Doc G>C is `-` coding strand;
 *     forward `+` strand has Ref/Typical = C, Risk = G (freq ~24-44%) -> MUST flip (C↔G)
 *   - `AOC1 rs1049793` (chr7 `+` strand, C/G): Doc C>G is `+` strand -> no flip
 *   - `AOC1 rs2268999` (chr7 `+` strand, A/T): Doc A>T is `+` strand -> no flip
 *   - `ASMT rs5989681` (chrX/Y PAR1 `+` strand, C/G): Doc C>G is `+` strand -> no flip
 *   - `MMAA rs2270655` (chr4 `+` strand, G/C): Doc G>C is `+` strand -> no flip
 *
 * Verified Study-Only (`⚠`, Not established) Palindromic Loci:
 *   - `TCN2 rs1801198`, `MMACHC rs4660306`, `COMT rs4818`, `MAOA rs2064070`, `SARM1 rs9909629`
 *     are all `+` strand genes (`SARM1`, `TCN2`, `MMACHC`, `COMT`, `MAOA` are all `+` strand).
 */
export const MINUS_STRAND_PALINDROMIC_RSIDS: ReadonlySet<string> = new Set([
  'rs12325817',
]);

export interface AnnotateGenomeOptions {
  /**
   * Optional set of lowercase rsIDs for which the user/clinician manually toggled
   * palindromic strand orientation in the UI.
   */
  manualStrandFlipRsIds?: ReadonlySet<string>;
  clientLabel?: string;
}

export function collectLookupTargetRsIds(template: LookupSheetTemplate): Set<string> {
  const out = new Set<string>();
  for (const sec of template.sections) {
    for (const row of sec.rows) {
      if (row.rsId) {
        out.add(row.rsId.toLowerCase());
      }
    }
  }
  return out;
}

export function complementBase(base: AlleleToken): AlleleToken {
  switch (base) {
    case 'A':
      return 'T';
    case 'T':
      return 'A';
    case 'C':
      return 'G';
    case 'G':
      return 'C';
    default:
      return base;
  }
}

function formatIndelToken(token: AlleleToken, useDupNotation: boolean): string {
  if (useDupNotation) {
    return token === 'INS' ? 'dup' : 'ref';
  }
  return token === 'INS' ? 'ins' : 'del';
}

function orderDiploidDisplay(
  tokens: [AlleleToken, AlleleToken],
  row: LookupTemplateRow
): [AlleleToken, AlleleToken] {
  const [a, b] = tokens;
  if (a === b) return [a, b];

  if (
    row.typicalAllele &&
    row.riskAllele &&
    row.typicalAllele !== row.riskAllele &&
    ((a === row.typicalAllele && b === row.riskAllele) ||
      (b === row.typicalAllele && a === row.riskAllele))
  ) {
    return [row.typicalAllele, row.riskAllele];
  }

  if (
    row.studyAlleles &&
    ((a === row.studyAlleles[0] && b === row.studyAlleles[1]) ||
      (b === row.studyAlleles[0] && a === row.studyAlleles[1]))
  ) {
    return [row.studyAlleles[0], row.studyAlleles[1]];
  }

  return [a, b];
}

export function annotateSingleLookupRow(
  row: LookupTemplateRow,
  genome: ParsedRawGenome,
  manualFlipRsIds: ReadonlySet<string>
): AnnotatedLookupRow {
  if (row.isStructuralOrSomatic || !row.rsId) {
    const isVntr = /vntr|repeat/i.test(`${row.rawRsIdCell} ${row.variant}`);
    return {
      ...row,
      rawGenotype: null,
      alignedGenotype: 'Not in SNP chip',
      wasStrandComplemented: false,
      isDefaultMinusStrandGeneFlip: false,
      isManualStrandFlip: false,
      isHemizygous: false,
      annotationKind: 'NON_CHIP_MARKER',
      riskCopyCount: null,
      statusNote: isVntr
        ? 'Tandem repeat (VNTR) — not assayed in 23andMe / SelfDecode SNP chip files'
        : 'Somatic / sequencing VAF marker — not in germline SNP chip files',
    };
  }

  const rawGenotype = genome.genotypesByRsId.get(row.rsId) ?? null;

  if (!rawGenotype || rawGenotype === '--') {
    return {
      ...row,
      rawGenotype,
      alignedGenotype: '--',
      wasStrandComplemented: false,
      isDefaultMinusStrandGeneFlip: false,
      isManualStrandFlip: false,
      isHemizygous: false,
      annotationKind: 'UNCALLED',
      riskCopyCount: null,
      statusNote:
        rawGenotype === '--'
          ? 'No-call (--) on genotyping chip'
          : 'Not included in this raw data file',
    };
  }

  // Handle Indels (I / D)
  if (row.isIndel) {
    const rawChars = rawGenotype.split('');
    if (!rawChars.every((c) => c === 'I' || c === 'D')) {
      return {
        ...row,
        rawGenotype,
        alignedGenotype: rawGenotype,
        wasStrandComplemented: false,
        isDefaultMinusStrandGeneFlip: false,
        isManualStrandFlip: false,
        isHemizygous: rawChars.length === 1,
        annotationKind: row.isRiskEstablished ? 'UNCALLED' : 'STUDY_CALLED',
        riskCopyCount: null,
        statusNote: `Raw call "${rawGenotype}" could not be mapped to ins/del alleles`,
      };
    }

    const tokens = rawChars.map((c): AlleleToken => (c === 'I' ? 'INS' : 'DEL'));
    const ordered =
      tokens.length === 2
        ? orderDiploidDisplay([tokens[0], tokens[1]], row)
        : tokens;
    const useDup = /dup/i.test(row.riskSpec) || /ref\/dup/i.test(row.genotypesDisplay);
    const alignedGenotype = ordered.map((t) => formatIndelToken(t, useDup)).join('/');
    const isHemizygous = tokens.length === 1;

    if (!row.isRiskEstablished || !row.riskAllele) {
      return {
        ...row,
        rawGenotype,
        alignedGenotype,
        wasStrandComplemented: false,
        isDefaultMinusStrandGeneFlip: false,
        isManualStrandFlip: false,
        isHemizygous,
        annotationKind: 'STUDY_CALLED',
        riskCopyCount: null,
      };
    }

    const matches = tokens.filter((t) => t === row.riskAllele).length;
    const riskCopyCount: 0 | 1 | 2 = isHemizygous
      ? matches >= 1
        ? 2
        : 0
      : (Math.min(2, matches) as 0 | 1 | 2);
    const annotationKind: RowAnnotationKind =
      riskCopyCount === 2
        ? 'HOMOZYGOUS_RISK'
        : riskCopyCount === 1
          ? 'HETEROZYGOUS_RISK'
          : 'TYPICAL';

    return {
      ...row,
      rawGenotype,
      alignedGenotype,
      wasStrandComplemented: false,
      isDefaultMinusStrandGeneFlip: false,
      isManualStrandFlip: false,
      isHemizygous,
      annotationKind,
      riskCopyCount,
      statusNote: `Raw indel call: ${rawGenotype}`,
    };
  }

  // Handle Single-Nucleotide Variants (A, C, G, T)
  const rawChars = rawGenotype.split('');
  if (!rawChars.every((c) => c === 'A' || c === 'C' || c === 'G' || c === 'T')) {
    return {
      ...row,
      rawGenotype,
      alignedGenotype: rawGenotype,
      wasStrandComplemented: false,
      isDefaultMinusStrandGeneFlip: false,
      isManualStrandFlip: false,
      isHemizygous: false,
      annotationKind: 'UNCALLED',
      riskCopyCount: null,
      statusNote: `Unexpected raw allele symbol "${rawGenotype}"`,
    };
  }

  const rawBases = rawChars as AlleleToken[];
  const isHemizygous = rawBases.length === 1;

  const isDefaultMinusStrandGeneFlip = MINUS_STRAND_PALINDROMIC_RSIDS.has(row.rsId);
  const isManualStrandFlip = manualFlipRsIds.has(row.rsId);

  let alignedBases: AlleleToken[] = rawBases;
  let wasStrandComplemented = false;
  let unexpectedAlleleNote: string | undefined;

  const expectedSet = new Set<AlleleToken>();
  if (row.studyAlleles) {
    expectedSet.add(row.studyAlleles[0]);
    expectedSet.add(row.studyAlleles[1]);
  }
  if (row.typicalAllele) expectedSet.add(row.typicalAllele);
  if (row.riskAllele) expectedSet.add(row.riskAllele);

  if (row.isPalindromic) {
    // Palindromic A/T or C/G: both strands share the same two letters!
    const rawInExpected =
      expectedSet.size === 0 || rawBases.every((b) => expectedSet.has(b));
    if (!rawInExpected) {
      unexpectedAlleleNote = `Raw call "${rawGenotype}" outside expected ${Array.from(expectedSet).join('/')} alleles`;
    } else {
      const shouldFlip = isDefaultMinusStrandGeneFlip !== isManualStrandFlip;
      if (shouldFlip) {
        alignedBases = rawBases.map(complementBase);
        wasStrandComplemented = true;
      }
    }
  } else if (expectedSet.size > 0) {
    // Non-palindromic (e.g., C/T vs G/A): unambiguous automatic strand detection!
    const directMatches = rawBases.every((b) => expectedSet.has(b));
    if (directMatches) {
      alignedBases = rawBases;
      wasStrandComplemented = false;
    } else {
      const compBases = rawBases.map(complementBase);
      const compMatches = compBases.every((b) => expectedSet.has(b));
      if (compMatches) {
        alignedBases = compBases;
        wasStrandComplemented = true;
      } else {
        unexpectedAlleleNote = `Raw call "${rawGenotype}" did not match ${Array.from(expectedSet).join('/')} on either strand`;
      }
    }
  }

  if (unexpectedAlleleNote) {
    return {
      ...row,
      rawGenotype,
      alignedGenotype: rawGenotype,
      wasStrandComplemented: false,
      isDefaultMinusStrandGeneFlip,
      isManualStrandFlip,
      isHemizygous,
      annotationKind: row.isRiskEstablished ? 'UNCALLED' : 'STUDY_CALLED',
      riskCopyCount: null,
      statusNote: unexpectedAlleleNote,
    };
  }

  const orderedBases =
    alignedBases.length === 2
      ? orderDiploidDisplay([alignedBases[0], alignedBases[1]], row)
      : alignedBases;
  const alignedGenotype = orderedBases.join('');

  const noteParts: string[] = [];
  if (wasStrandComplemented) {
    if (row.isPalindromic && isDefaultMinusStrandGeneFlip && !isManualStrandFlip) {
      noteParts.push(`Forward raw ${rawGenotype} → minus-strand gene ${alignedGenotype}`);
    } else if (row.isPalindromic && isManualStrandFlip) {
      noteParts.push(`Manual strand flip active (raw ${rawGenotype})`);
    } else {
      noteParts.push(`Forward raw ${rawGenotype} → ${alignedGenotype} (A↔T, C↔G)`);
    }
  } else if (row.isPalindromic && isManualStrandFlip) {
    noteParts.push(`Manual forward strand override active`);
  }
  if (isHemizygous) {
    noteParts.push('Hemizygous (1 X copy)');
  }

  if (!row.isRiskEstablished || !row.riskAllele) {
    return {
      ...row,
      rawGenotype,
      alignedGenotype,
      wasStrandComplemented,
      isDefaultMinusStrandGeneFlip,
      isManualStrandFlip,
      isHemizygous,
      annotationKind: 'STUDY_CALLED',
      riskCopyCount: null,
      statusNote: noteParts.length > 0 ? noteParts.join(' · ') : undefined,
    };
  }

  const matchCount = orderedBases.filter((b) => b === row.riskAllele).length;
  const riskCopyCount: 0 | 1 | 2 = isHemizygous
    ? matchCount >= 1
      ? 2
      : 0
    : (Math.min(2, matchCount) as 0 | 1 | 2);

  const annotationKind: RowAnnotationKind =
    riskCopyCount === 2
      ? 'HOMOZYGOUS_RISK'
      : riskCopyCount === 1
        ? 'HETEROZYGOUS_RISK'
        : 'TYPICAL';

  return {
    ...row,
    rawGenotype,
    alignedGenotype,
    wasStrandComplemented,
    isDefaultMinusStrandGeneFlip,
    isManualStrandFlip,
    isHemizygous,
    annotationKind,
    riskCopyCount,
    statusNote: noteParts.length > 0 ? noteParts.join(' · ') : undefined,
  };
}

function computeAnnotatedSectionCounts(rows: AnnotatedLookupRow[]): SectionCounts {
  let homozygousCount = 0;
  let heterozygousCount = 0;
  let wildCount = 0;
  let uncalledEstablishedCount = 0;
  let studyCalledCount = 0;
  let studyUncalledCount = 0;

  for (const r of rows) {
    switch (r.annotationKind) {
      case 'HOMOZYGOUS_RISK':
        homozygousCount++;
        break;
      case 'HETEROZYGOUS_RISK':
        heterozygousCount++;
        break;
      case 'TYPICAL':
        wildCount++;
        break;
      case 'STUDY_CALLED':
        studyCalledCount++;
        break;
      case 'UNCALLED':
        if (r.isRiskEstablished) {
          uncalledEstablishedCount++;
        } else {
          studyUncalledCount++;
        }
        break;
      case 'NON_CHIP_MARKER':
        studyUncalledCount++;
        break;
    }
  }

  // Hot-Spot ratios are computed over Measured Established-Risk SNPs (`calledCount`)
  // while keeping study-only ("Not established") and uncalled counts explicitly visible!
  const calledCount = homozygousCount + heterozygousCount + wildCount;
  const uncalledCount = uncalledEstablishedCount;
  const totalListedCount = calledCount + uncalledCount;
  const studyTotalCount = studyCalledCount + studyUncalledCount;

  return {
    homozygousCount,
    heterozygousCount,
    protectiveCount: 0,
    wildCount,
    nonRiskCalledCount: wildCount,
    calledCount,
    uncalledCount,
    totalListedCount,
    studyCalledCount,
    studyUncalledCount,
    studyTotalCount,
    allRowsTotalCount: rows.length,
  };
}

function mapAnnotatedRowToSnpRow(row: AnnotatedLookupRow, pageNum: number): SnpRow {
  let status: ZygosityStatus = 'UNCALLED';
  let highlightColor: SnpRow['highlightColor'] = 'NONE';

  switch (row.annotationKind) {
    case 'HOMOZYGOUS_RISK':
      status = 'HOMOZYGOUS_RISK';
      highlightColor = 'ORANGE';
      break;
    case 'HETEROZYGOUS_RISK':
      status = 'HETEROZYGOUS_RISK';
      highlightColor = 'YELLOW';
      break;
    case 'TYPICAL':
      status = 'WILD';
      highlightColor = 'NONE';
      break;
    case 'STUDY_CALLED':
      status = 'WILD';
      highlightColor = 'NONE';
      break;
    case 'UNCALLED':
    case 'NON_CHIP_MARKER':
      status = 'UNCALLED';
      highlightColor = 'NONE';
      break;
  }

  return {
    id: row.id,
    pageNumber: pageNum,
    yTopPdf: 720,
    yTopViewport: 60,
    gene: row.gene,
    rsId: row.rawRsIdCell,
    yourGenotype:
      row.wasStrandComplemented && row.rawGenotype
        ? `${row.alignedGenotype} (raw: ${row.rawGenotype})`
        : row.alignedGenotype,
    effectAllele: row.isRiskEstablished ? row.riskSpec : 'Not established',
    effectAlleleFrequency: row.typicalSpec,
    notes: row.variant ? `${row.variant} — ${row.description}` : row.description,
    highlightColor,
    alleleMatchCount: row.riskCopyCount,
    status,
    lookupMeta: {
      isStudyOnly: !row.isRiskEstablished && !row.isStructuralOrSomatic,
      isNonChipMarker: row.isStructuralOrSomatic,
      isRare: row.isRareFlagged,
      isPalindromic: row.isPalindromic,
      isReferenceRisk: row.isReferenceRisk,
      rawGenotype: row.rawGenotype,
      wasStrandComplemented: row.wasStrandComplemented,
      variantLabel: row.variant,
      typicalSpec: row.typicalSpec,
      statusNote: row.statusNote,
    },
  };
}

function combineSectionCounts(list: SectionCounts[]): SectionCounts {
  let homozygousCount = 0;
  let heterozygousCount = 0;
  let wildCount = 0;
  let uncalledCount = 0;
  let studyCalledCount = 0;
  let studyUncalledCount = 0;
  let allRowsTotalCount = 0;

  for (const c of list) {
    homozygousCount += c.homozygousCount;
    heterozygousCount += c.heterozygousCount;
    wildCount += c.wildCount;
    uncalledCount += c.uncalledCount;
    studyCalledCount += c.studyCalledCount ?? 0;
    studyUncalledCount += c.studyUncalledCount ?? 0;
    allRowsTotalCount += c.allRowsTotalCount ?? c.totalListedCount;
  }

  const calledCount = homozygousCount + heterozygousCount + wildCount;
  const totalListedCount = calledCount + uncalledCount;

  return {
    homozygousCount,
    heterozygousCount,
    protectiveCount: 0,
    wildCount,
    nonRiskCalledCount: wildCount,
    calledCount,
    uncalledCount,
    totalListedCount,
    studyCalledCount,
    studyUncalledCount,
    studyTotalCount: studyCalledCount + studyUncalledCount,
    allRowsTotalCount,
  };
}

/**
 * Annotates an entire Google Doc Lookup Sheet against a user's ParsedRawGenome.
 */
export function annotateLookupSheetWithGenome(
  template: LookupSheetTemplate,
  genome: ParsedRawGenome,
  options: AnnotateGenomeOptions = {}
): AnnotatedLookupBundle {
  const manualFlipRsIds = options.manualStrandFlipRsIds ?? new Set<string>();

  const annotatedSections: AnnotatedPathwaySection[] = template.sections.map(
    (section: LookupPathwaySection, idx: number) => {
      const annotatedRows = section.rows.map((r) =>
        annotateSingleLookupRow(r, genome, manualFlipRsIds)
      );
      const counts = computeAnnotatedSectionCounts(annotatedRows);
      return {
        section,
        rows: annotatedRows,
        counts,
        startPageInPdf: idx + 1,
      };
    }
  );

  const topicId = `topic-${template.docId}`;
  const articles: ArticleSection[] = annotatedSections.map((aSec, idx) => {
    const pageNum = idx + 1;
    const snpRows = aSec.rows.map((r) => mapAnnotatedRowToSnpRow(r, pageNum));
    return {
      id: aSec.section.id,
      orderIndex: aSec.section.orderIndex,
      title: aSec.section.heading,
      rawHeading: aSec.section.heading,
      topicId,
      topicTitle: `${aSec.counts.calledCount} risk-scored · ${aSec.counts.studyCalledCount ?? 0} study-only · ${aSec.rows.length} total markers`,
      startPage: pageNum,
      endPage: pageNum,
      headingYTopPdf: 740,
      headingYTopViewport: 48,
      pageHeight: 792,
      externalUrl: aSec.section.headingAnchorId
        ? `https://docs.google.com/document/d/${template.docId}/edit?tab=t.0#heading=${aSec.section.headingAnchorId}`
        : template.sourceUrl,
      rows: snpRows,
      counts: aSec.counts,
    };
  });

  const overallCounts = combineSectionCounts(annotatedSections.map((s) => s.counts));

  const topicRollup: TopicRollup = {
    id: topicId,
    orderIndex: 1,
    title: template.title,
    rawHeading: template.title,
    startPage: 1,
    endPage: articles.length,
    headingYTopPdf: 740,
    headingYTopViewport: 48,
    pageHeight: 792,
    articleCount: articles.length,
    articles,
    rows: articles.flatMap((a) => a.rows),
    counts: overallCounts,
  };

  const report: ParsedReport = {
    fileName: `${genome.fileName} (${genome.platform})`,
    fileByteLength: genome.fileByteLength,
    reportFingerprint: `${genome.genomeFingerprint}_${template.docId}`,
    clientLabel: options.clientLabel,
    reportDateLabel: genome.genomeDateLabel,
    totalPages: articles.length,
    usedColorGroundTruth: true,
    warnings: [],
    topics: [topicRollup],
    articles,
    overallCounts,
  };

  return {
    template,
    genome,
    annotatedSections,
    report,
  };
}
