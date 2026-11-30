import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseGeneticReportPdf } from '../domain/pdfParser';

const SAMPLE_PATH = resolve(process.cwd(), 'test-fixtures/sample-19p.pdf');
const hasLocalSample = existsSync(SAMPLE_PATH);

describe.skipIf(!hasLocalSample)('parseGeneticReportPdf — 19-page real sample verification', () => {
  it('accurately parses all topics, 41 articles, 331 SNP rows, and exact highlight categories', async () => {
    const bytes = new Uint8Array(readFileSync(SAMPLE_PATH));
    const report = await parseGeneticReportPdf(bytes, { fileName: 'sample-19p.pdf' });

    expect(report.totalPages).toBe(19);
    expect(report.clientLabel).toBe('M D');
    expect(report.usedColorGroundTruth).toBe(true);
    expect(report.warnings).toHaveLength(0);

    // 2 Broad Topics
    expect(report.topics).toHaveLength(2);
    expect(report.topics[0].title).toBe('Nutrients – Vitamins and Minerals');
    expect(report.topics[0].articleCount).toBe(24);
    expect(report.topics[1].title).toBe('Nutrients – Foods');
    expect(report.topics[1].articleCount).toBe(17);

    // 41 Individual Articles
    expect(report.articles).toHaveLength(41);

    // Exact overall counts verified across all 19 pages
    expect(report.overallCounts.totalListedCount).toBe(331);
    expect(report.overallCounts.homozygousCount).toBe(19);
    expect(report.overallCounts.heterozygousCount).toBe(56);
    expect(report.overallCounts.protectiveCount).toBe(6);
    expect(report.overallCounts.wildCount).toBe(147);
    expect(report.overallCounts.nonRiskCalledCount).toBe(153);
    expect(report.overallCounts.calledCount).toBe(228);
    expect(report.overallCounts.uncalledCount).toBe(103);

    // Spot-check Article 1: MTHFR (multi-line gene names + external link)
    const mthfr = report.articles.find((a) => a.title === 'MTHFR');
    expect(mthfr).toBeDefined();
    expect(mthfr?.startPage).toBe(2);
    expect(mthfr?.externalUrl).toBe('https://www.geneticlifehacks.com/mthfr/');
    expect(mthfr?.rows).toHaveLength(2);
    expect(mthfr?.rows[0].gene).toContain('MTHFR');
    expect(mthfr?.rows[0].gene).toContain('C677T');
    expect(mthfr?.rows[0].rsId).toBe('rs1801133');
    expect(mthfr?.rows[0].yourGenotype).toBe('AG');
    expect(mthfr?.rows[0].effectAllele).toBe('A');
    expect(mthfr?.rows[0].status).toBe('HETEROZYGOUS_RISK');

    // Spot-check Vitamin B12 (2 Homozygous orange, 4 Heterozygous yellow, 1 Wild, 1 Uncalled)
    const b12 = report.articles.find((a) => a.title === 'Vitamin B12');
    expect(b12?.counts).toMatchObject({
      homozygousCount: 2,
      heterozygousCount: 4,
      protectiveCount: 0,
      wildCount: 1,
      uncalledCount: 1,
      totalListedCount: 8,
    });

    // Spot-check Vitamin C (Green protective highlights + tight Gene/RSID spacing)
    const vitC = report.articles.find((a) => a.title === 'Vitamin C');
    expect(vitC).toBeDefined();
    expect(vitC?.counts).toMatchObject({
      homozygousCount: 0,
      heterozygousCount: 0,
      protectiveCount: 2,
      wildCount: 2,
      nonRiskCalledCount: 4,
      uncalledCount: 2,
      totalListedCount: 6,
    });
    expect(vitC?.rows[0].gene).toBe('SLC23A2');
    expect(vitC?.rows[0].rsId).toBe('rs6133175');
    expect(vitC?.rows[0].status).toBe('PROTECTIVE');

    // Spot-check CoQ10 Deficiency (high uncalled "--" rate: 12 of 15)
    const coq10 = report.articles.find((a) => a.title === 'CoQ10 Deficiency');
    expect(coq10?.counts).toMatchObject({
      homozygousCount: 0,
      heterozygousCount: 1,
      wildCount: 2,
      calledCount: 3,
      uncalledCount: 12,
      totalListedCount: 15,
    });

    // Spot-check Mushrooms (1-SNP section at bottom of page 17)
    const mushrooms = report.articles.find((a) => a.title === 'Mushrooms');
    expect(mushrooms?.counts).toMatchObject({
      homozygousCount: 0,
      heterozygousCount: 1,
      calledCount: 1,
      totalListedCount: 1,
    });
    expect(mushrooms?.rows[0].gene).toBe('SLC22A4');
    expect(mushrooms?.rows[0].rsId).toBe('rs1050152');

    // Spot-check Oxalates (23andMe i... IDs, II indels, and 1 green protective row)
    const oxalates = report.articles.find((a) => a.title === 'Oxalates');
    expect(oxalates?.counts).toMatchObject({
      homozygousCount: 1,
      heterozygousCount: 0,
      protectiveCount: 1,
      wildCount: 7,
      uncalledCount: 9,
      totalListedCount: 18,
    });
  }, 30000);
});
