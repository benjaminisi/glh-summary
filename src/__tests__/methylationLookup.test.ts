import * as fs from 'node:fs';
import * as path from 'node:path';
import * as zlib from 'node:zlib';
import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { generateAnnotatedLookupPdf } from '../domain/annotatedLookupPdfGenerator';
import {
  DEFAULT_GOOGLE_DOC_ID,
  getBuiltinMethylationLookupTemplate,
} from '../domain/fallbackLookupSnapshot';
import { annotateLookupSheetWithGenome } from '../domain/genomeAnnotator';
import {
  GDocsApiDocument,
  parseLookupDocxBytes,
  parseLookupGoogleDocsJson,
} from '../domain/lookupDocParser';
import { parseRawGenomeFile } from '../domain/rawGenomeParser';
import { scoreAndSortSections } from '../domain/scoring';
import { DEFAULT_SCORING_CONTROLS } from '../domain/types';
import {
  normalizeGoogleDocInput,
  resolveInitialGoogleDocTarget,
} from '../services/googleDocLoader';

const SAMPLE_DOCX_PATH = path.resolve(__dirname, '../../test-fixtures/sample-lookup.docx');

describe('Google Doc Lookup Sheet Parser & URL Resolution', () => {
  it('parses the built-in Methylation Lookup Sheet with all 8 pathways and 105 markers', () => {
    const sheet = getBuiltinMethylationLookupTemplate();

    expect(sheet.docId).toBe(DEFAULT_GOOGLE_DOC_ID);
    expect(sheet.title).toBe('Methylation SNP Lookup Sheet');
    expect(sheet.howToSteps).toHaveLength(4);
    expect(sheet.symbolsAndTerms).toHaveLength(5);
    expect(sheet.sections).toHaveLength(8);

    const allRows = sheet.sections.flatMap((s) => s.rows);
    expect(allRows).toHaveLength(105);

    const establishedRows = allRows.filter((r) => r.isRiskEstablished);
    const nonChipRows = allRows.filter((r) => r.isStructuralOrSomatic);
    const studyOnlyRows = allRows.filter((r) => !r.isRiskEstablished && !r.isStructuralOrSomatic);

    expect(establishedRows).toHaveLength(41);
    expect(nonChipRows).toHaveLength(2); // MAOA uVNTR + TET2
    expect(studyOnlyRows).toHaveLength(62);

    // Check reference-is-risk markers extracted both alleles from Genotypes column
    const mtrRefRisk = allRows.find((r) => r.rsId === 'rs2275565');
    expect(mtrRefRisk?.isReferenceRisk).toBe(true);
    expect(mtrRefRisk?.riskAllele).toBe('G');
    expect(mtrRefRisk?.studyAlleles).toEqual(['G', 'T']);

    // Check composite rsID extraction
    const slc46a1 = allRows.find((r) => r.rsId === 'rs80338775');
    expect(slc46a1?.isRareFlagged).toBe(true);
    expect(slc46a1?.riskAllele).toBe('A');

    // Check palindromic detection
    const pemt = allRows.find((r) => r.rsId === 'rs12325817');
    expect(pemt?.isPalindromic).toBe(true);
  });

  it('matches local .docx Word XML export row-for-row against the built-in template when fixture is present', async () => {
    if (!fs.existsSync(SAMPLE_DOCX_PATH)) {
      return;
    }
    const docxBytes = new Uint8Array(fs.readFileSync(SAMPLE_DOCX_PATH));
    const fromDocx = await parseLookupDocxBytes(docxBytes, {
      docId: DEFAULT_GOOGLE_DOC_ID,
      sourceUrl: 'https://docs.google.com/document/d/' + DEFAULT_GOOGLE_DOC_ID + '/edit',
      sourceKind: 'live-google-export',
    });
    const fromSnapshot = getBuiltinMethylationLookupTemplate();

    expect(fromDocx.title).toBe(fromSnapshot.title);
    expect(fromDocx.sections).toHaveLength(fromSnapshot.sections.length);

    for (let s = 0; s < fromSnapshot.sections.length; s++) {
      expect(fromDocx.sections[s].heading).toBe(fromSnapshot.sections[s].heading);
      expect(fromDocx.sections[s].rows).toHaveLength(fromSnapshot.sections[s].rows.length);

      for (let r = 0; r < fromSnapshot.sections[s].rows.length; r++) {
        const a = fromDocx.sections[s].rows[r];
        const b = fromSnapshot.sections[s].rows[r];
        expect(a.gene).toBe(b.gene);
        expect(a.rsId).toBe(b.rsId);
        expect(a.isRiskEstablished).toBe(b.isRiskEstablished);
        expect(a.typicalAllele).toBe(b.typicalAllele);
        expect(a.riskAllele).toBe(b.riskAllele);
        expect(a.isReferenceRisk).toBe(b.isReferenceRisk);
        expect(a.isPalindromic).toBe(b.isPalindromic);
      }
    }
  });

  it('parses Google Docs REST API v1 JSON (with tabs structure)', () => {
    const mockApiDoc: GDocsApiDocument = {
      documentId: '1SSIe3hdgBTPPCxTSppzX54kc-QsyoMrHQveSapcnpf8',
      tabs: [
        {
          tabProperties: { tabId: 't.0', title: 'Main' },
          documentTab: {
            body: {
              content: [
                {
                  paragraph: {
                    paragraphStyle: { namedStyleType: 'TITLE' },
                    elements: [{ textRun: { content: 'Custom Pathway Sheet\n' } }],
                  },
                },
                {
                  paragraph: {
                    paragraphStyle: { namedStyleType: 'HEADING_1', headingId: 'h.abc123' },
                    elements: [{ textRun: { content: '1. Folate Cycle\n' } }],
                  },
                },
                {
                  table: {
                    tableRows: [
                      {
                        tableCells: [
                          'Gene',
                          'rsID',
                          'Variant',
                          'Typical (wild type)',
                          'Risk allele',
                          'Genotypes',
                          'What the risk allele does',
                        ].map((txt) => ({
                          content: [{ paragraph: { elements: [{ textRun: { content: txt } }] } }],
                        })),
                      },
                      {
                        tableCells: [
                          'MTHFR',
                          'rs1801133',
                          'C677T',
                          'C',
                          'T',
                          'CC · CT · TT',
                          'Thermolabile enzyme',
                        ].map((txt) => ({
                          content: [{ paragraph: { elements: [{ textRun: { content: txt } }] } }],
                        })),
                      },
                    ],
                  },
                },
              ],
            },
          },
        },
      ],
    };

    const parsed = parseLookupGoogleDocsJson(mockApiDoc, {
      docId: '1SSIe3hdgBTPPCxTSppzX54kc-QsyoMrHQveSapcnpf8',
      tabId: 't.0',
      sourceUrl: 'https://docs.google.com/document/d/1SSIe3hdgBTPPCxTSppzX54kc-QsyoMrHQveSapcnpf8/edit',
      sourceKind: 'live-google-api',
    });

    expect(parsed.title).toBe('Custom Pathway Sheet');
    expect(parsed.sections).toHaveLength(1);
    expect(parsed.sections[0].headingAnchorId).toBe('h.abc123');
    expect(parsed.sections[0].rows[0].rsId).toBe('rs1801133');
    expect(parsed.sections[0].rows[0].riskAllele).toBe('T');
  });

  it('normalizes Google Docs URLs and ?gdoc= query parameters cleanly', () => {
    const full = normalizeGoogleDocInput(
      'https://docs.google.com/document/d/1SSIe3hdgBTPPCxTSppzX54kc-QsyoMrHQveSapcnpf8/edit?tab=t.0#heading=h.hs3o4zu4c1yg'
    );
    expect(full.valid).toBe(true);
    expect(full.docId).toBe('1SSIe3hdgBTPPCxTSppzX54kc-QsyoMrHQveSapcnpf8');
    expect(full.tabId).toBe('t.0');

    const bad = normalizeGoogleDocInput('https://evil.example.com/document/d/1234567890123456789012');
    expect(bad.valid).toBe(false);

    const fromQuery = resolveInitialGoogleDocTarget(
      '?gdoc=https%3A%2F%2Fdocs.google.com%2Fdocument%2Fd%2F1AbCdEfGhIjKlMnOpQrStUvWxYz123456%2Fedit'
    );
    expect(fromQuery.docId).toBe('1AbCdEfGhIjKlMnOpQrStUvWxYz123456');
  });
});

describe('Raw Genome Parser (23andMe, SelfDecode PLINK/CSV, AncestryDNA, VCF, GZIP)', () => {
  it('parses 23andMe tab-separated and gzipped raw files with build and date metadata', async () => {
    const rawText = [
      '# This data file generated by 23andMe at: Sat Jan 06 14:22:10 2024',
      '# We are using reference human assembly build 37',
      '# rsid\tchromosome\tposition\tgenotype',
      'rs1801133\t1\t11856378\tAA',
      'rs1801131\t1\t11854476\tAC',
      'rs70991108\t5\t79950781\tDI',
      'rs398124292\t1\t45966084\tII',
      'i5001234\t1\t123456\t--',
    ].join('\n');

    const gzBytes = new Uint8Array(zlib.gzipSync(Buffer.from(rawText, 'utf8')));
    const parsed = await parseRawGenomeFile(gzBytes, { fileName: 'genome_23andme.txt.gz' });

    expect(parsed.platform).toBe('23andMe');
    expect(parsed.buildLabel).toContain('Build 37');
    expect(parsed.genomeDateLabel).toBe('Jan 06 14:22:10 2024');
    expect(parsed.totalVariantsScanned).toBe(5);
    expect(parsed.genotypesByRsId.get('rs1801133')).toBe('AA');
    expect(parsed.genotypesByRsId.get('rs70991108')).toBe('DI');
    expect(parsed.genotypesByRsId.get('rs398124292')).toBe('II');
  });

  it('parses SelfDecode PLINK raw files including GSA-rs prefixed Illumina IDs', async () => {
    const selfDecodePlink = [
      '# This data file generated by PLINK at: Sun Nov  8 06:10:15 2020',
      '#\trsid\tchromosome\tposition\tgenotype',
      'ilmnseq_rs9701872_ilmndup1,rs9701872\t1\t568208\tTT',
      'GSA-rs4680\t22\t19951271\tAA',
      'rs2052129\t7\t150548972\tTT',
    ].join('\n');

    const bytes = new TextEncoder().encode(selfDecodePlink);
    const parsed = await parseRawGenomeFile(bytes, { fileName: 'selfdecode_raw.csv' });

    expect(parsed.platform).toBe('SelfDecode');
    expect(parsed.genomeDateLabel).toBe('Nov 8 06:10:15 2020');
    expect(parsed.genotypesByRsId.get('rs4680')).toBe('AA');
    expect(parsed.genotypesByRsId.get('rs9701872')).toBe('TT');
    expect(parsed.genotypesByRsId.get('rs2052129')).toBe('TT');
  });

  it('parses AncestryDNA 5-column split-allele files and converts 0 0 to "--"', async () => {
    const ancestryTxt = [
      '#AncestryDNA raw data download',
      'rsid,chromosome,position,allele1,allele2',
      'rs1801133,1,11856378,A,G',
      'rs4680,22,19951271,0,0',
    ].join('\n');

    const parsed = await parseRawGenomeFile(new TextEncoder().encode(ancestryTxt));
    expect(parsed.platform).toBe('AncestryDNA');
    expect(parsed.genotypesByRsId.get('rs1801133')).toBe('AG');
    expect(parsed.genotypesByRsId.get('rs4680')).toBe('--');
  });

  it('parses VCF files including SNPs and multi-base deletions/duplications', async () => {
    const vcfText = [
      '##fileformat=VCFv4.2',
      '##reference=GRCh38',
      '#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tCLIENT1',
      'chr1\t11796321\trs1801133\tG\tA\t99\tPASS\t.\tGT:DP\t0/1:34',
      'chr1\t45505412\trs398124292\tC\tCA\t99\tPASS\t.\tGT\t1|1',
      'chr5\t80656000\trs70991108\tACGTACGTACGTACGTACGT\tA\t99\tPASS\t.\tGT\t0/1',
      'chr17\t17500000\trs12325817\tC\tG\t99\tPASS\t.\tGT\t1/1',
    ].join('\n');

    const parsed = await parseRawGenomeFile(new TextEncoder().encode(vcfText));
    expect(parsed.platform).toBe('VCF');
    expect(parsed.buildLabel).toContain('GRCh38');
    expect(parsed.genotypesByRsId.get('rs1801133')).toBe('GA');
    expect(parsed.genotypesByRsId.get('rs398124292')).toBe('II'); // dup/dup
    expect(parsed.genotypesByRsId.get('rs70991108')).toBe('ID'); // ins/del
    expect(parsed.genotypesByRsId.get('rs12325817')).toBe('GG');
  });

  it('rejects PDF files dropped into the raw genome picker with a helpful message', async () => {
    const fakePdf = new TextEncoder().encode('%PDF-1.7 fake content');
    await expect(parseRawGenomeFile(fakePdf)).rejects.toThrow(/PDF document/i);
  });
});

describe('Strand-Aware Genome Annotation, Scoring & Audited PDF Export', () => {
  it('accurately aligns strands, handles palindromic PEMT, reference-is-risk, indels, and study-only markers', async () => {
    const template = getBuiltinMethylationLookupTemplate();

    const raw23andMe = [
      '# This data file generated by 23andMe at: Mon Dec 01 10:00:00 2025',
      '# rsid\tchromosome\tposition\tgenotype',
      // Section 1: MTHFR rs1801133 (minus strand C677T: Typical C, Risk T). Raw forward AA -> TT (2 risk copies!)
      'rs1801133\t1\t11856378\tAA',
      // Section 1: MTHFR rs1801131 (minus strand A1298C: Typical A, Risk C). Raw forward TG -> AC (1 risk copy!)
      'rs1801131\t1\t11854476\tTG',
      // Section 1: SHMT1 rs1979277 ("Not established" Study alleles C/T). Raw forward AG -> CT (STUDY_CALLED, neutral!)
      'rs1979277\t17\t18232000\tAG',
      // Section 1: DHFR rs70991108 ("Not established" ins/del). Raw II -> ins/ins (STUDY_CALLED)
      'rs70991108\t5\t79950781\tII',
      // Section 2: MTR rs2275565 (Reference-is-Risk: Typical G (reference), Risk G, GG/GT/TT). Raw GG -> 2 risk copies!
      'rs2275565\t1\t237048500\tGG',
      // Section 2: MMACHC rs398124292 (Reference / dup). Raw DI -> ref/dup (1 risk copy!)
      'rs398124292\t1\t45966084\tDI',
      // Section 2: FUT2 rs1047781 (+ strand palindromic A/T: Typical A, Risk T). Raw AA -> AA (0 risk copies / TYPICAL)
      'rs1047781\t19\t49206631\tAA',
      // Section 3: PEMT rs12325817 (- strand palindromic -744G>C: Typical G, Risk C).
      // Forward + strand GG complements to coding CC (2 risk copies / HOMOZYGOUS_RISK)!
      'rs12325817\t17\t17409560\tGG',
      // Section 3: CHDH rs12676 (Typical G, Risk T). Raw GG -> GG (TYPICAL)
      'rs12676\t3\t53850000\tGG',
      // Section 5: ASMT rs5989681 (+ strand palindromic C/G: Typical C, Risk G). Raw CC -> CC (TYPICAL)
      'rs5989681\tX\t1615024\tCC',
      // Section 5: HNMT rs1050891 (Reference-is-Risk: A is risk, AA/AG/GG). Raw GG -> 0 risk copies (TYPICAL)
      'rs1050891\t2\t138759000\tGG',
    ].join('\n');

    const genome = await parseRawGenomeFile(new TextEncoder().encode(raw23andMe), {
      fileName: 'client_23andme.txt',
    });

    const bundle = annotateLookupSheetWithGenome(template, genome, {
      clientLabel: 'Test Client',
    });

    const findRow = (rsId: string) =>
      bundle.annotatedSections.flatMap((s) => s.rows).find((r) => r.rsId === rsId)!;

    // 1. MTHFR C677T reverse-strand complement
    const mthfr677 = findRow('rs1801133');
    expect(mthfr677.wasStrandComplemented).toBe(true);
    expect(mthfr677.alignedGenotype).toBe('TT');
    expect(mthfr677.annotationKind).toBe('HOMOZYGOUS_RISK');
    expect(mthfr677.riskCopyCount).toBe(2);

    // 2. MTHFR A1298C reverse-strand complement & canonical Typical-first display
    const mthfr1298 = findRow('rs1801131');
    expect(mthfr1298.wasStrandComplemented).toBe(true);
    expect(mthfr1298.alignedGenotype).toBe('AC');
    expect(mthfr1298.annotationKind).toBe('HETEROZYGOUS_RISK');
    expect(mthfr1298.riskCopyCount).toBe(1);

    // 3. "Not established" row is STUDY_CALLED and never counted as risk or typical in denominator
    const shmt1 = findRow('rs1979277');
    expect(shmt1.alignedGenotype).toBe('CT');
    expect(shmt1.annotationKind).toBe('STUDY_CALLED');
    expect(shmt1.riskCopyCount).toBeNull();

    const sec1 = bundle.annotatedSections[0];
    expect(sec1.counts.homozygousCount).toBe(1);
    expect(sec1.counts.heterozygousCount).toBe(1);
    expect(sec1.counts.wildCount).toBe(0);
    expect(sec1.counts.calledCount).toBe(2); // Only the 2 measured established-risk SNPs!
    expect(sec1.counts.studyCalledCount).toBe(2); // SHMT1 + DHFR

    // 4. Reference-is-Risk loci
    expect(findRow('rs2275565').annotationKind).toBe('HOMOZYGOUS_RISK');
    expect(findRow('rs1050891').annotationKind).toBe('TYPICAL');

    // 5. Indel duplication (MMACHC c.271dup)
    const mmachcDup = findRow('rs398124292');
    expect(mmachcDup.alignedGenotype).toBe('ref/dup');
    expect(mmachcDup.annotationKind).toBe('HETEROZYGOUS_RISK');

    // 6. Palindromic minus-strand PEMT rs12325817 vs plus-strand FUT2/ASMT
    const pemt = findRow('rs12325817');
    expect(pemt.wasStrandComplemented).toBe(true);
    expect(pemt.alignedGenotype).toBe('CC');
    expect(pemt.annotationKind).toBe('HOMOZYGOUS_RISK');

    expect(findRow('rs1047781').alignedGenotype).toBe('AA');
    expect(findRow('rs1047781').annotationKind).toBe('TYPICAL');
    expect(findRow('rs5989681').alignedGenotype).toBe('CC');
    expect(findRow('rs5989681').annotationKind).toBe('TYPICAL');

    // 7. Manual strand flip override on PEMT inverts it cleanly
    const flippedBundle = annotateLookupSheetWithGenome(template, genome, {
      manualStrandFlipRsIds: new Set(['rs12325817']),
    });
    const pemtFlipped = flippedBundle.annotatedSections
      .flatMap((s) => s.rows)
      .find((r) => r.rsId === 'rs12325817')!;
    expect(pemtFlipped.alignedGenotype).toBe('GG');
    expect(pemtFlipped.annotationKind).toBe('TYPICAL');

    // 8. Prioritized Summary Scoring & Audited Annotated PDF Generation
    const scored = scoreAndSortSections({
      viewMode: 'articles',
      articles: bundle.report.articles,
      topics: bundle.report.topics,
      controls: DEFAULT_SCORING_CONTROLS,
    });
    expect(scored.items.length).toBeGreaterThan(0);

    const combinedPdf = await generateAnnotatedLookupPdf({
      bundle,
      scoredItems: scored.items,
      starredIds: new Set(['pathway-1']),
      controls: DEFAULT_SCORING_CONTROLS,
      viewMode: 'articles',
      mode: 'combined',
    });

    expect(combinedPdf.summaryPageCount).toBe(1);
    expect(combinedPdf.totalPageCount).toBeGreaterThan(combinedPdf.summaryPageCount);

    const loadedDoc = await PDFDocument.load(combinedPdf.pdfBytes);
    expect(loadedDoc.getPageCount()).toBe(combinedPdf.totalPageCount);

    const summaryOnlyPdf = await generateAnnotatedLookupPdf({
      bundle,
      scoredItems: scored.items,
      starredIds: new Set(),
      controls: DEFAULT_SCORING_CONTROLS,
      viewMode: 'articles',
      mode: 'summary-only',
    });
    expect(summaryOnlyPdf.totalPageCount).toBe(1);
  });
});
