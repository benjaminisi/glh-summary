import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { parseGeneticReportPdf } from '../domain/pdfParser';

/**
 * Builds anonymized synthetic Genetic Lifehacks-style PDFs in memory using pdf-lib
 * so edge cases run in CI without committing any real personal genetic data.
 */
async function buildSyntheticReportPdf(options: {
  includeHighlights: boolean;
  spanPageBreak: boolean;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  // Page 1: Overview Guide (with an example row that MUST be ignored) + Topic banner
  const p1 = doc.addPage([612, 792]);
  p1.drawText('Created for: Jane Sample', { x: 55, y: 720, size: 11, font: fontRegular });
  p1.drawText('Summary Report Overview and Guide', { x: 180, y: 680, size: 14, font: fontBold });
  // Simulated text inside guide before Topic banner (should be ignored!)
  p1.drawText('Article: Guide Example', { x: 78, y: 640, size: 10, font: fontBold });
  p1.drawText('IL-6', { x: 55, y: 615, size: 9, font: fontRegular });
  p1.drawText('rs1800795', { x: 96, y: 615, size: 9, font: fontRegular });
  p1.drawText('CC', { x: 164, y: 615, size: 9, font: fontRegular });
  p1.drawText('C', { x: 218, y: 615, size: 9, font: fontRegular });

  // First real Topic banner at bottom of Page 1
  p1.drawText('Topic: Methylation & Detox', { x: 57, y: 120, size: 14, font: fontBold });

  // Page 2: Article with rows, optionally continuing onto Page 3 without repeating Article heading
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
    // Continues Core Methylation on page 3 WITHOUT a new "Article:" heading!
    drawTableHeader(p3, 735);
    drawRow(p3, 705, 'AHCY', 'rs819147', 'TT', 'T', '0.22', 'Continued on next page', 'ORANGE');
  }

  return doc.save();
}

describe('parseGeneticReportPdf — synthetic edge cases', () => {
  it('ignores Page 1 Overview Guide rows, merges multi-page Article tables, and separates Green protective rows', async () => {
    const pdfBytes = await buildSyntheticReportPdf({
      includeHighlights: true,
      spanPageBreak: true,
    });
    const report = await parseGeneticReportPdf(pdfBytes, { fileName: 'synthetic.pdf' });

    expect(report.clientLabel).toBe('Jane Sample');
    expect(report.usedColorGroundTruth).toBe(true);
    expect(report.warnings).toHaveLength(0);
    expect(report.topics).toHaveLength(1);
    expect(report.topics[0].title).toBe('Methylation & Detox');

    // Only 1 real Article ("Core Methylation"), spanning pages 2 -> 3 with 6 total rows
    expect(report.articles).toHaveLength(1);
    const core = report.articles[0];
    expect(core.title).toBe('Core Methylation');
    expect(core.startPage).toBe(2);
    expect(core.endPage).toBe(3);
    expect(core.counts).toMatchObject({
      homozygousCount: 2, // COMT + AHCY (on p. 3)
      heterozygousCount: 1, // MAO-A
      protectiveCount: 1, // FOXO3 (Green)
      wildCount: 1, // SOD2
      nonRiskCalledCount: 2,
      calledCount: 5,
      uncalledCount: 1, // GSTM1 (--)
      totalListedCount: 6,
    });
  });

  it('gracefully falls back to allele copy matching and warns when PDF lacks background highlight graphics', async () => {
    const pdfBytes = await buildSyntheticReportPdf({
      includeHighlights: false,
      spanPageBreak: false,
    });
    const report = await parseGeneticReportPdf(pdfBytes, { fileName: 'no-colors.pdf' });

    expect(report.usedColorGroundTruth).toBe(false);
    expect(report.warnings).toHaveLength(1);
    expect(report.warnings[0]).toContain('Background graphics');

    // Without highlight colors, FOXO3 (GG vs G = 2 copies) falls back to HOMOZYGOUS_RISK
    const core = report.articles[0];
    expect(core.counts).toMatchObject({
      homozygousCount: 2, // COMT (AA/A) + FOXO3 (GG/G)
      heterozygousCount: 1, // MAO-A (GT/T)
      wildCount: 1, // SOD2 (CC/T)
      uncalledCount: 1, // GSTM1 (--)
      totalListedCount: 5,
    });
  });
});
