import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { parseGeneticReportPdf } from '../domain/pdfParser';

/**
 * Builds anonymized synthetic Genetic Lifehacks-style PDFs in memory using pdf-lib
 * so all 3 formats and edge cases run in CI without committing any real personal genetic data.
 */
async function buildSyntheticAllTopicsPdf(options: {
  includeHighlights: boolean;
  spanPageBreak: boolean;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const p1 = doc.addPage([612, 792]);
  p1.drawText('Created for: Jane Sample', { x: 55, y: 720, size: 11, font: fontRegular });
  p1.drawText('Summary Report Overview and Guide', { x: 180, y: 680, size: 14, font: fontBold });
  p1.drawText('Article: Guide Example', { x: 78, y: 640, size: 10, font: fontBold });
  p1.drawText('IL-6', { x: 55, y: 615, size: 9, font: fontRegular });
  p1.drawText('rs1800795', { x: 96, y: 615, size: 9, font: fontRegular });
  p1.drawText('CC', { x: 164, y: 615, size: 9, font: fontRegular });
  p1.drawText('C', { x: 218, y: 615, size: 9, font: fontRegular });
  p1.drawText('Topic: Methylation & Detox', { x: 57, y: 120, size: 14, font: fontBold });

  const p2 = doc.addPage([612, 792]);
  p2.drawText('Article: Core Methylation', { x: 78, y: 745, size: 10, font: fontBold });

  const drawTableHeader = (page: typeof p2, y: number) => {
    page.drawText('Gene', { x: 60, y, size: 9, font: fontBold });
    page.drawText('RS ID', { x: 104, y, size: 9, font: fontBold });
    page.drawText('Your', { x: 160, y: y + 6, size: 9, font: fontBold });
    page.drawText('Genotype', { x: 150, y: y - 6, size: 9, font: fontBold });
    page.drawText('Effect', { x: 208, y: y + 6, size: 9, font: fontBold });
    page.drawText('Allele', { x: 208, y: y - 6, size: 9, font: fontBold });
    page.drawText('Frequency', { x: 252, y: y - 6, size: 9, font: fontBold });
    page.drawText('Notes About Effect Allele', { x: 340, y, size: 9, font: fontBold });
  };

  const drawRow = (
    page: typeof p2,
    y: number,
    gene: string,
    rsId: string,
    geno: string,
    eff: string,
    freq: string,
    note: string,
    pill: 'ORANGE' | 'YELLOW' | 'GREEN' | 'NONE'
  ) => {
    if (options.includeHighlights && pill !== 'NONE') {
      const color =
        pill === 'ORANGE'
          ? rgb(0.9647, 0.7176, 0.4863)
          : pill === 'YELLOW'
            ? rgb(1, 0.949, 0.8157)
            : rgb(0.8824, 0.9765, 0.8667);
      page.drawRectangle({ x: 156, y: y - 3, width: 24, height: 14, color });
    }
    page.drawText(gene, { x: 54, y, size: 9, font: fontRegular });
    page.drawText(rsId, { x: 95, y, size: 9, font: fontRegular });
    page.drawText(geno, { x: 162, y, size: 9, font: fontRegular });
    page.drawText(eff, { x: 217, y, size: 9, font: fontRegular });
    if (freq) {
      page.drawText(freq, { x: 265, y, size: 9, font: fontRegular });
    }
    page.drawText(note, { x: 310, y, size: 9, font: fontRegular });
  };

  drawTableHeader(p2, 710);
  drawRow(p2, 680, 'COMT', 'rs4680', 'AA', 'A', '0.48', 'Slower COMT breakdown', 'ORANGE');
  drawRow(p2, 655, 'MAO-A', 'rs6323', 'GT', 'T', '0.35', 'Moderate MAO-A change', 'YELLOW');
  drawRow(p2, 630, 'SOD2', 'rs4880', 'CC', 'T', '0.50', 'Typical antioxidant response', 'NONE');
  drawRow(p2, 605, 'GSTM1', 'i5001234', '--', 'D', '0.01', 'Deletion not tested on chip', 'NONE');
  drawRow(p2, 580, 'FOXO3', 'rs2802292', 'GG', 'G', '0.38', 'Longevity protective allele', 'GREEN');

  if (options.spanPageBreak) {
    const p3 = doc.addPage([612, 792]);
    drawTableHeader(p3, 735);
    drawRow(p3, 705, 'AHCY', 'rs819147', 'TT', 'T', '0.22', 'Continued on next page', 'ORANGE');
  }

  return doc.save();
}

async function buildSyntheticCheatSheetAndExpandedPdf(): Promise<{
  cheatSheetBytes: Uint8Array;
  expandedBytes: Uint8Array;
}> {
  // 1. Synthetic Format B (Cheat Sheet – All Reports Combined)
  const docB = await PDFDocument.create();
  const regB = await docB.embedFont(StandardFonts.Helvetica);
  const boldB = await docB.embedFont(StandardFonts.HelveticaBold);

  const b1 = docB.addPage([612, 792]);
  b1.drawText('Report generated November 29, 2026', { x: 28.5, y: 708, size: 10, font: regB });
  b1.drawText('Your flagged variants (1)', { x: 39.7, y: 680, size: 11, font: boldB });
  // Flagged callout rsID right around x=104 BEFORE any table — must NOT be parsed as a section row!
  b1.drawText('PNPO', { x: 40, y: 660, size: 9.5, font: boldB });
  b1.drawText('rs17679445', { x: 105, y: 660, size: 9.5, font: boldB });
  b1.drawText('AG', { x: 212, y: 660, size: 9.5, font: boldB });

  b1.drawText('Topic Summary Report', { x: 28.5, y: 622, size: 10, font: boldB });
  b1.drawText('Cheat Sheet - All Reports Combined', { x: 28.5, y: 594, size: 20, font: boldB });
  b1.drawText('Vitamins Summary Report', { x: 28.5, y: 502, size: 10, font: boldB });

  b1.drawText('Article: BCO1 Gene: Beta-Carotene', { x: 35.2, y: 475, size: 11.5, font: boldB });
  b1.drawText('You carry 1 of 2', { x: 511, y: 475, size: 9.5, font: regB });

  // 5-column header
  b1.drawText('Gene', { x: 39.2, y: 450, size: 10, font: boldB });
  b1.drawText('RS ID', { x: 104.3, y: 450, size: 10, font: boldB });
  b1.drawText('Your', { x: 208.6, y: 450, size: 10, font: boldB });
  b1.drawText('genotype', { x: 197.4, y: 438, size: 10, font: boldB });
  b1.drawText('Effect Allele', { x: 267.1, y: 450, size: 10, font: boldB });
  b1.drawText('(Freq %)', { x: 275.5, y: 438, size: 10, font: boldB });
  b1.drawText('What it means for your result', { x: 342.9, y: 450, size: 10, font: boldB });

  // Row 1: Pale cream row background + Orange genotype pill on top
  b1.drawRectangle({ x: 186.7, y: 408, width: 65.2, height: 21, color: rgb(1, 0.996, 0.914) });
  b1.drawRectangle({ x: 208, y: 411, width: 23, height: 14, color: rgb(0.9647, 0.7176, 0.4863) });
  b1.drawText('BCO1', { x: 39.2, y: 414, size: 10, font: boldB });
  b1.drawText('rs7501331', { x: 104.3, y: 414, size: 10, font: regB });
  b1.drawText('TT', { x: 213, y: 414, size: 10, font: boldB });
  b1.drawText('T', { x: 278.6, y: 414, size: 10, font: boldB });
  b1.drawText('21%', { x: 292, y: 414, size: 9.5, font: regB });
  b1.drawText('reduced conversion', { x: 342.9, y: 414, size: 10, font: regB });

  // Row 2: Uncalled em-dash "-"
  b1.drawText('BCO1', { x: 39.2, y: 390, size: 10, font: boldB });
  b1.drawText('rs119478057', { x: 104.3, y: 390, size: 10, font: regB });
  b1.drawText('-', { x: 216, y: 390, size: 10, font: boldB });
  b1.drawText('T', { x: 278.6, y: 390, size: 10, font: boldB });
  b1.drawText('0.10%', { x: 292, y: 390, size: 9.5, font: regB });
  b1.drawText('Not in your data file.', { x: 342.9, y: 390, size: 10, font: regB });

  // 2. Synthetic Format C (Expanded Cheat Sheet with TOC + OVERVIEW/LIFEHACKS prose)
  const docC = await PDFDocument.create();
  const regC = await docC.embedFont(StandardFonts.Helvetica);
  const boldC = await docC.embedFont(StandardFonts.HelveticaBold);

  const c1 = docC.addPage([612, 792]);
  c1.drawText('Cheat Sheet', { x: 28.5, y: 680, size: 22, font: boldC });
  c1.drawText('Contents', { x: 28.5, y: 610, size: 16, font: boldC });
  c1.drawText('1. Heart Health', { x: 34, y: 580, size: 11, font: boldC });
  c1.drawText('(34 articles)', { x: 120, y: 580, size: 9.5, font: regC });
  c1.drawText('2. Sleep and Circadian Rhythm', { x: 34, y: 556, size: 11, font: boldC });
  c1.drawText('(18 articles)', { x: 205, y: 556, size: 9.5, font: regC });

  const c2 = docC.addPage([612, 792]);
  c2.drawText('Heart Health', { x: 28.5, y: 746, size: 16, font: boldC });
  c2.drawText('Back to contents', { x: 517, y: 746, size: 9, font: regC });
  c2.drawText('Article: Factor V Clotting', { x: 35.2, y: 690, size: 11.5, font: boldC });
  c2.drawText('OVERVIEW', { x: 41.2, y: 668, size: 8.5, font: boldC });
  // Prose mentioning rs6025 inside OVERVIEW at x=110 BEFORE table header — must be ignored!
  c2.drawText('Variant', { x: 41.2, y: 654, size: 9.5, font: regC });
  c2.drawText('rs6025', { x: 110, y: 654, size: 9.5, font: regC });
  c2.drawText('is discussed here.', { x: 155, y: 654, size: 9.5, font: regC });

  // 5-column header
  c2.drawText('Gene', { x: 39.2, y: 610, size: 10, font: boldC });
  c2.drawText('RS ID', { x: 104.3, y: 610, size: 10, font: boldC });
  c2.drawText('Your', { x: 208.6, y: 610, size: 10, font: boldC });
  c2.drawText('genotype', { x: 197.4, y: 598, size: 10, font: boldC });
  c2.drawText('Effect Allele', { x: 267.1, y: 610, size: 10, font: boldC });
  c2.drawText('(Freq %)', { x: 275.5, y: 598, size: 10, font: boldC });
  c2.drawText('What it means for your result', { x: 342.9, y: 610, size: 10, font: boldC });

  c2.drawRectangle({ x: 208, y: 569, width: 23, height: 14, color: rgb(1, 0.949, 0.8157) });
  c2.drawText('F5', { x: 39.2, y: 572, size: 10, font: boldC });
  c2.drawText('rs6025', { x: 104.3, y: 572, size: 10, font: regC });
  c2.drawText('CT', { x: 213, y: 572, size: 10, font: boldC });
  c2.drawText('T', { x: 278.6, y: 572, size: 10, font: boldC });
  c2.drawText('2.0%', { x: 292, y: 572, size: 9.5, font: regC });
  c2.drawText('heterozygous carrier', { x: 342.9, y: 572, size: 10, font: regC });

  return {
    cheatSheetBytes: await docB.save(),
    expandedBytes: await docC.save(),
  };
}

describe('parseGeneticReportPdf — synthetic edge cases across all 3 formats', () => {
  it('ignores Page 1 Overview Guide rows, merges multi-page Article tables, and separates Green protective rows', async () => {
    const pdfBytes = await buildSyntheticAllTopicsPdf({
      includeHighlights: true,
      spanPageBreak: true,
    });
    const report = await parseGeneticReportPdf(pdfBytes, { fileName: 'synthetic.pdf' });

    expect(report.clientLabel).toBe('Jane Sample');
    expect(report.usedColorGroundTruth).toBe(true);
    expect(report.warnings).toHaveLength(0);
    expect(report.topics).toHaveLength(1);
    expect(report.topics[0].title).toBe('Methylation & Detox');

    expect(report.articles).toHaveLength(1);
    const core = report.articles[0];
    expect(core.title).toBe('Core Methylation');
    expect(core.startPage).toBe(2);
    expect(core.endPage).toBe(3);
    expect(core.counts).toMatchObject({
      homozygousCount: 2,
      heterozygousCount: 1,
      protectiveCount: 1,
      wildCount: 1,
      nonRiskCalledCount: 2,
      calledCount: 5,
      uncalledCount: 1,
      totalListedCount: 6,
    });
  });

  it('gracefully falls back to allele copy matching and warns when PDF lacks background highlight graphics', async () => {
    const pdfBytes = await buildSyntheticAllTopicsPdf({
      includeHighlights: false,
      spanPageBreak: false,
    });
    const report = await parseGeneticReportPdf(pdfBytes, { fileName: 'no-colors.pdf' });

    expect(report.usedColorGroundTruth).toBe(false);
    expect(report.warnings).toHaveLength(1);
    expect(report.warnings[0]).toContain('Background graphics');

    const core = report.articles[0];
    expect(core.counts).toMatchObject({
      homozygousCount: 2,
      heterozygousCount: 1,
      wildCount: 1,
      uncalledCount: 1,
      totalListedCount: 5,
    });
  });

  it('transparently parses Cheat Sheet (Format B) and Expanded Cheat Sheet (Format C) without filename hints', async () => {
    const { cheatSheetBytes, expandedBytes } = await buildSyntheticCheatSheetAndExpandedPdf();

    const parsedB = await parseGeneticReportPdf(cheatSheetBytes, { fileName: 'unknown1.pdf' });
    expect(parsedB.reportDateLabel).toBe('November 29, 2026');
    expect(parsedB.topics).toHaveLength(1);
    expect(parsedB.topics[0].title).toBe('Vitamins');
    expect(parsedB.articles).toHaveLength(1);
    expect(parsedB.articles[0].title).toBe('BCO1 Gene: Beta-Carotene');
    expect(parsedB.overallCounts).toMatchObject({
      homozygousCount: 1, // Orange inner pill won over pale cream row background!
      heterozygousCount: 0,
      wildCount: 0,
      uncalledCount: 1,
      totalListedCount: 2, // Flagged variant callout at top was ignored!
    });

    const parsedC = await parseGeneticReportPdf(expandedBytes, { fileName: 'unknown2.pdf' });
    expect(parsedC.topics).toHaveLength(1);
    expect(parsedC.topics[0].title).toBe('Heart Health');
    expect(parsedC.articles).toHaveLength(1);
    expect(parsedC.articles[0].title).toBe('Factor V Clotting');
    expect(parsedC.overallCounts).toMatchObject({
      homozygousCount: 0,
      heterozygousCount: 1,
      wildCount: 0,
      uncalledCount: 0,
      totalListedCount: 1, // OVERVIEW prose rs6025 mention was ignored!
    });
  });
});
