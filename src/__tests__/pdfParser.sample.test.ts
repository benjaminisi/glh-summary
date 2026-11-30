import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseGeneticReportPdf } from '../domain/pdfParser';

const SAMPLE_FORMAT_A = resolve(process.cwd(), 'test-fixtures/sample-19p.pdf');
const SAMPLE_FORMAT_B = resolve(process.cwd(), 'test-fixtures/sample-cheatsheet-4p.pdf');
const SAMPLE_FORMAT_C = resolve(process.cwd(), 'test-fixtures/sample-expanded-5p.pdf');

describe.skipIf(!existsSync(SAMPLE_FORMAT_A))(
  'parseGeneticReportPdf — Format A (19-page All-Topics Summary Report)',
  () => {
    it('accurately parses all topics, 41 articles, 331 SNP rows, and exact highlight categories', async () => {
      const bytes = new Uint8Array(readFileSync(SAMPLE_FORMAT_A));
      // Pass an arbitrary generic filename to prove zero filename-based format branching
      const report = await parseGeneticReportPdf(bytes, { fileName: 'arbitrary-input.pdf' });

      expect(report.totalPages).toBe(19);
      expect(report.clientLabel).toBe('M D');
      expect(report.usedColorGroundTruth).toBe(true);
      expect(report.warnings).toHaveLength(0);

      expect(report.topics).toHaveLength(2);
      expect(report.topics[0].title).toBe('Nutrients – Vitamins and Minerals');
      expect(report.topics[0].articleCount).toBe(24);
      expect(report.topics[1].title).toBe('Nutrients – Foods');
      expect(report.topics[1].articleCount).toBe(17);

      expect(report.articles).toHaveLength(41);
      expect(report.overallCounts).toMatchObject({
        totalListedCount: 331,
        homozygousCount: 19,
        heterozygousCount: 56,
        protectiveCount: 6,
        wildCount: 147,
        nonRiskCalledCount: 153,
        calledCount: 228,
        uncalledCount: 103,
      });

      const vitC = report.articles.find((a) => a.title === 'Vitamin C');
      expect(vitC?.rows[0].gene).toBe('SLC23A2');
      expect(vitC?.rows[0].rsId).toBe('rs6133175');
      expect(vitC?.rows[0].status).toBe('PROTECTIVE');
    }, 30000);
  }
);

describe.skipIf(!existsSync(SAMPLE_FORMAT_B))(
  'parseGeneticReportPdf — Format B (4-page Cheat Sheet – All Reports Combined)',
  () => {
    it('ignores "Your flagged variants" callout, strips "You carry X of Y", and parses all 9 articles & 72 rows', async () => {
      const bytes = new Uint8Array(readFileSync(SAMPLE_FORMAT_B));
      const report = await parseGeneticReportPdf(bytes, { fileName: 'unnamed.pdf' });

      expect(report.totalPages).toBe(4);
      expect(report.reportDateLabel).toBe('November 29, 2026');
      expect(report.usedColorGroundTruth).toBe(true);
      expect(report.warnings).toHaveLength(0);

      // Topic detected from "Vitamins Summary Report" (while ignoring "Topic Summary Report")
      expect(report.topics).toHaveLength(1);
      expect(report.topics[0].title).toBe('Vitamins');
      expect(report.topics[0].articleCount).toBe(9);

      // 9 Articles, clean titles without trailing "You carry X of Y"
      expect(report.articles).toHaveLength(9);
      expect(report.articles[0].title).toBe('BCO1 Gene: Converting Beta-Carotene to Vitamin A');
      expect(report.articles[0].externalUrl).toBe(
        'https://www.geneticlifehacks.com/beta-carotene-conversion-to-vitamin-a/'
      );

      // Verify merged "Effect Allele (Freq %)" column split cleanly into allele + %
      expect(report.articles[0].rows[1]).toMatchObject({
        gene: 'BCO1',
        rsId: 'rs12934922',
        yourGenotype: 'AT',
        effectAllele: 'T',
        effectAlleleFrequency: '41%',
        status: 'HETEROZYGOUS_RISK',
      });

      // Exact ground-truth totals across all 4 pages (matching "You carry 15 of 56" + 16 "—")
      expect(report.overallCounts).toMatchObject({
        totalListedCount: 72,
        homozygousCount: 5,
        heterozygousCount: 10,
        protectiveCount: 0,
        wildCount: 41,
        calledCount: 56,
        uncalledCount: 16,
      });

      // Spot-check Carnitine (4-line note on CPT2 rs1799822 GG Orange)
      const carnitine = report.articles.find((a) => a.title.startsWith('Carnitine:'));
      expect(carnitine?.counts).toMatchObject({
        homozygousCount: 1,
        heterozygousCount: 1,
        wildCount: 6,
        uncalledCount: 3,
        totalListedCount: 11,
      });
      const cpt2 = carnitine?.rows.find((r) => r.rsId === 'rs1799822');
      expect(cpt2?.status).toBe('HOMOZYGOUS_RISK');
      expect(cpt2?.notes).toContain('encephalitis from severe enterovirus illness');
    }, 30000);
  }
);

describe.skipIf(!existsSync(SAMPLE_FORMAT_C))(
  'parseGeneticReportPdf — Format C (5-page Expanded Cheat Sheet with TOC & Overview/Lifehacks)',
  () => {
    it('skips Page 1 Contents TOC, detects Heart Health topic, skips OVERVIEW/LIFEHACKS prose, and merges multi-page Articles', async () => {
      const bytes = new Uint8Array(readFileSync(SAMPLE_FORMAT_C));
      const report = await parseGeneticReportPdf(bytes, { fileName: 'unnamed-2.pdf' });

      expect(report.totalPages).toBe(5);
      expect(report.reportDateLabel).toBe('November 29, 2026');
      expect(report.usedColorGroundTruth).toBe(true);
      expect(report.warnings).toHaveLength(0);

      // Broad Topic "Heart Health" detected on Page 2
      expect(report.topics).toHaveLength(1);
      expect(report.topics[0].title).toBe('Heart Health');
      expect(report.topics[0].startPage).toBe(2);
      expect(report.topics[0].articleCount).toBe(10);

      expect(report.articles).toHaveLength(10);

      // Exact ground-truth totals across pages 2-5
      expect(report.overallCounts).toMatchObject({
        totalListedCount: 39,
        homozygousCount: 2,
        heterozygousCount: 4,
        protectiveCount: 0,
        wildCount: 19,
        calledCount: 25,
        uncalledCount: 14,
      });

      // Verify multi-page Article spanning Page 3 -> Page 4 ("7 Genetic Variants that Increase your Risk of Blood Clots")
      const clotting7 = report.articles.find((a) =>
        a.title.startsWith('7 Genetic Variants that Increase your Risk of Blood Clots')
      );
      expect(clotting7).toBeDefined();
      expect(clotting7?.startPage).toBe(3);
      expect(clotting7?.endPage).toBe(4);
      expect(clotting7?.counts).toMatchObject({
        homozygousCount: 0,
        heterozygousCount: 0,
        wildCount: 5,
        uncalledCount: 3,
        totalListedCount: 8,
      });

      // Verify Elevated Fibrinogen (2 Orange Homozygous + 1 Yellow Heterozygous, ignoring yellow "You carry an effect allele" badge)
      const fib = report.articles.find((a) => a.title.startsWith('Elevated Fibrinogen:'));
      expect(fib?.counts).toMatchObject({
        homozygousCount: 2,
        heterozygousCount: 1,
        wildCount: 1,
        uncalledCount: 3,
        totalListedCount: 7,
      });
    }, 30000);
  }
);
