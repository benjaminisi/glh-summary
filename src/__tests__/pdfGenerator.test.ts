import { PDFDocument, PDFName, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  buildSensibleDefaultFilename,
  generateSummaryPdf,
  toWinAnsiSafe,
} from '../domain/pdfGenerator';
import { openPdfDocument } from '../domain/pdfjsSetup';
import { parseGeneticReportPdf } from '../domain/pdfParser';
import { scoreAndSortSections } from '../domain/scoring';
import { ScoringControls } from '../domain/types';

describe('generateSummaryPdf — auditability, prepending, and internal links', () => {
  it('prepends Grand Summary pages with explicit slider settings, Focus List, Outlines, and /GoTo links', async () => {
    const srcDoc = await PDFDocument.create();
    const font = await srcDoc.embedFont(StandardFonts.HelveticaBold);
    const reg = await srcDoc.embedFont(StandardFonts.Helvetica);

    const p1 = srcDoc.addPage([612, 792]);
    p1.drawText('Created for: Alex Client', { x: 55, y: 720, size: 11, font: reg });
    p1.drawText('Topic: Nutrients – Core', { x: 55, y: 650, size: 14, font });

    const p2 = srcDoc.addPage([612, 792]);
    p2.drawText('Article: Vitamin B12 – Methylation', { x: 78, y: 745, size: 10, font });
    p2.drawText('Gene', { x: 60, y: 710, size: 9, font });
    p2.drawText('RS ID', { x: 104, y: 710, size: 9, font });
    p2.drawText('Genotype', { x: 150, y: 710, size: 9, font });
    p2.drawText('Allele', { x: 208, y: 710, size: 9, font });
    p2.drawText('Notes About Effect Allele', { x: 340, y: 710, size: 9, font });
    p2.drawText('MTRR', { x: 54, y: 680, size: 9, font: reg });
    p2.drawText('rs1801394', { x: 95, y: 680, size: 9, font: reg });
    p2.drawText('GG', { x: 162, y: 680, size: 9, font: reg });
    p2.drawText('G', { x: 217, y: 680, size: 9, font: reg });
    p2.drawText('Affects B12 recycling', { x: 310, y: 680, size: 9, font: reg });

    const originalBytes = await srcDoc.save();
    const report = await parseGeneticReportPdf(originalBytes, { fileName: 'alex.pdf' });

    const customControls: ScoringControls = {
      homoContinuum: 0.35,
      hetWeight: 0.5,
      hetContinuum: 0.8,
      includeUncalledInDenominator: true,
      minMeasuredSnps: 1,
    };

    const scored = scoreAndSortSections({
      viewMode: 'articles',
      articles: report.articles,
      topics: report.topics,
      controls: customControls,
    });

    const starred = new Set<string>([scored.items[0].id]);

    const { pdfBytes, summaryPageCount, totalPageCount } = await generateSummaryPdf({
      originalPdfBytes: originalBytes,
      report,
      scoredItems: scored.items,
      starredIds: starred,
      controls: customControls,
      viewMode: 'articles',
      searchQuery: 'B12',
      mode: 'combined',
      generatedAt: new Date('2026-11-29T12:00:00Z'),
    });

    expect(summaryPageCount).toBe(1);
    expect(totalPageCount).toBe(3); // 1 prepended summary page + 2 original pages

    // Verify via pdf.js that Page 1 contains the exact audit settings & client name
    const loadedPdfJs = await openPdfDocument(pdfBytes);
    const summaryPageTextItems = await (await loadedPdfJs.getPage(1)).getTextContent();
    const fullText = (summaryPageTextItems.items as Array<{ str?: string }>)
      .map((i) => i.str ?? '')
      .join(' ');

    expect(fullText).toContain('Inner Liberty');
    expect(fullText).toContain('innerliberty.com');
    expect(fullText).toContain('Alex Client');
    expect(fullText).toContain('65% Ratio / 35% Count Blend');
    expect(fullText).toContain('50% weight (20% Ratio / 80% Count)');
    expect(fullText).toContain('Priority Coaching Focus List');
    expect(fullText).toContain('p.3'); // Original page 2 shifted by +1 summary page -> p.3!
    await loadedPdfJs.destroy();

    // Verify PDF Catalog Outlines and Page 1 /GoTo Annots exist
    const reloaded = await PDFDocument.load(pdfBytes);
    expect(reloaded.catalog.has(PDFName.of('Outlines'))).toBe(true);
    expect(reloaded.getPage(0).node.has(PDFName.of('Annots'))).toBe(true);

    // Verify filename builder & WinAnsi sanitizer
    const fname = buildSensibleDefaultFilename(
      report,
      'combined',
      undefined,
      new Date('2026-11-29T12:00:00')
    );
    expect(fname).toBe('InnerLiberty-Genomic-Summary_Alex-Client_2026-11-29.pdf');
    expect(toWinAnsiSafe('Nutrients – Foods “Smart” 🌟')).toBe('Nutrients - Foods "Smart" ');
  });
});
