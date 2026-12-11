/**
 * Annotated Methylation SNP Lookup Sheet & Grand Summary PDF Generator
 * ====================================================================
 * Builds a complete, audited, multi-page PDF locally in the browser using `pdf-lib`:
 *   - Pages 1..M: Inner Liberty Masthead, Genome & Google Doc metadata,
 *                 Explicit Active Focus & Slider Settings Audit Box,
 *                 Priority Coaching Focus List, and Ranked Grand Summary Table
 *                 with 1-click internal `/GoTo` `/XYZ` links & PDF Bookmarks.
 *   - Pages M+1..N (in `combined` mode): Full Annotated Pathway Lookup Tables
 *                 containing every SNP from the Google Doc annotated with the
 *                 client's strand-aligned genotype, risk copy status, and notes.
 */

import {
  PDFArray,
  PDFDocument,
  PDFFont,
  PDFName,
  PDFPage,
  PDFRef,
  PDFString,
  rgb,
  StandardFonts,
} from 'pdf-lib';
import { BRANDING, BrandingConfig } from '../branding/branding.config';
import {
  AnnotatedLookupBundle,
  AnnotatedLookupRow,
} from './lookupTypes';
import { PdfExportMode, toWinAnsiSafe } from './pdfGenerator';
import { formatControlsAuditSummary } from './scoring';
import { ScoredSummaryItem, ScoringControls, SummaryViewMode } from './types';

export interface GenerateAnnotatedLookupPdfOptions {
  bundle: AnnotatedLookupBundle;
  scoredItems: ScoredSummaryItem[];
  starredIds: Set<string>;
  controls: ScoringControls;
  viewMode: SummaryViewMode;
  searchQuery?: string;
  mode: PdfExportMode;
  branding?: BrandingConfig;
  generatedAt?: Date;
}

function wrapTextLines(
  rawText: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
  maxLines = 6
): string[] {
  const safe = toWinAnsiSafe(rawText).trim();
  if (!safe) return ['—'];

  const words = safe.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        if (lines.length >= maxLines) {
          lines[maxLines - 1] = truncateLine(lines[maxLines - 1] + ' ' + word, font, fontSize, maxWidth);
          return lines;
        }
      }
      // Handle single very long token
      if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
        current = truncateLine(word, font, fontSize, maxWidth);
      } else {
        current = word;
      }
    }
  }

  if (current) {
    lines.push(current);
  }
  return lines.length > 0 ? lines.slice(0, maxLines) : ['—'];
}

function truncateLine(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string {
  const safe = toWinAnsiSafe(text);
  if (font.widthOfTextAtSize(safe, fontSize) <= maxWidth) return safe;
  const ellipsis = '...';
  let lo = 0;
  let hi = safe.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const cand = safe.slice(0, mid).trimEnd() + ellipsis;
    if (font.widthOfTextAtSize(cand, fontSize) <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return safe.slice(0, Math.max(1, lo)).trimEnd() + ellipsis;
}

function addInternalLink(
  pdfDoc: PDFDocument,
  sourcePage: PDFPage,
  rect: [number, number, number, number],
  targetPageRef: PDFRef,
  targetYTop: number
): void {
  const linkAnnot = pdfDoc.context.obj({
    Type: 'Annot',
    Subtype: 'Link',
    Rect: rect,
    Border: [0, 0, 0],
    A: {
      Type: 'Action',
      S: 'GoTo',
      D: [targetPageRef, PDFName.of('XYZ'), null, Math.round(targetYTop), null],
    },
  });
  const annotRef = pdfDoc.context.register(linkAnnot);
  let annots = sourcePage.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
  if (!annots) {
    annots = pdfDoc.context.obj([]);
    sourcePage.node.set(PDFName.of('Annots'), annots);
  }
  annots.push(annotRef);
}

function addUriLink(
  pdfDoc: PDFDocument,
  sourcePage: PDFPage,
  rect: [number, number, number, number],
  uri: string
): void {
  const linkAnnot = pdfDoc.context.obj({
    Type: 'Annot',
    Subtype: 'Link',
    Rect: rect,
    Border: [0, 0, 0],
    A: {
      Type: 'Action',
      S: 'URI',
      URI: PDFString.of(uri),
    },
  });
  const annotRef = pdfDoc.context.register(linkAnnot);
  let annots = sourcePage.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
  if (!annots) {
    annots = pdfDoc.context.obj([]);
    sourcePage.node.set(PDFName.of('Annots'), annots);
  }
  annots.push(annotRef);
}

function formatStatusLabelForPdf(row: AnnotatedLookupRow): string {
  switch (row.annotationKind) {
    case 'HOMOZYGOUS_RISK':
      return '[2-RISK] 2 Copies';
    case 'HETEROZYGOUS_RISK':
      return '[1-RISK] 1 Copy';
    case 'TYPICAL':
      return 'Typical (0 Risk)';
    case 'STUDY_CALLED':
      return 'Study Genotype';
    case 'NON_CHIP_MARKER':
      return 'Non-Chip Marker';
    case 'UNCALLED':
      return '-- Untested';
  }
}

export async function generateAnnotatedLookupPdf(
  options: GenerateAnnotatedLookupPdfOptions
): Promise<{ pdfBytes: Uint8Array; summaryPageCount: number; totalPageCount: number }> {
  const {
    bundle,
    scoredItems,
    starredIds,
    controls,
    viewMode,
    searchQuery = '',
    mode,
    branding = BRANDING,
    generatedAt = new Date(),
  } = options;

  const { template, genome, annotatedSections, report } = bundle;

  const PAGE_W = 612;
  const PAGE_H = 792;
  const MARGIN_X = 32;
  const CONTENT_W = PAGE_W - MARGIN_X * 2; // 548pt
  const FOOTER_Y = 26;
  const BOTTOM_LIMIT = 46;

  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontOblique = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);

  const pal = branding.pdfPalette;
  const cPrimary = rgb(...pal.primaryRgb);
  const cAccent = rgb(...pal.accentRgb);
  const cDark = rgb(...pal.textDarkRgb);
  const cMuted = rgb(...pal.textMutedRgb);
  const cSurface = rgb(...pal.surfaceWarmRgb);
  const cBorder = rgb(...pal.borderRgb);
  const cHomo = rgb(...pal.homoRgb);
  const cHet = rgb(...pal.hetRgb);
  const cWild = rgb(...pal.wildRgb);

  const dateFormatted = toWinAnsiSafe(
    generatedAt.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  );

  // Track where each pathway section starts in the detail pages (0-based detail page index + Y)
  const sectionTargets = new Map<
    string,
    { detailPageIndex: number; page: PDFPage; yTop: number }
  >();
  const detailPages: PDFPage[] = [];

  if (mode === 'combined') {
    let currentDetailPage: PDFPage | null = null;
    let cursorY = 0;

    const startNewDetailPage = (bannerSubtitle?: string): PDFPage => {
      const page = pdfDoc.addPage([PAGE_W, PAGE_H]);
      detailPages.push(page);
      cursorY = PAGE_H - 32;

      page.drawText(
        toWinAnsiSafe(`${branding.brandName} — ${template.title}`),
        {
          x: MARGIN_X,
          y: cursorY - 10,
          size: 9.5,
          font: fontBold,
          color: cPrimary,
        }
      );
      if (bannerSubtitle) {
        page.drawText(truncateLine(bannerSubtitle, fontOblique, 8, 250), {
          x: MARGIN_X + CONTENT_W - 250,
          y: cursorY - 10,
          size: 8,
          font: fontOblique,
          color: cMuted,
        });
      }
      page.drawLine({
        start: { x: MARGIN_X, y: cursorY - 15 },
        end: { x: MARGIN_X + CONTENT_W, y: cursorY - 15 },
        thickness: 0.6,
        color: cBorder,
      });
      cursorY -= 24;
      currentDetailPage = page;
      return page;
    };

    // Column geometry for Annotated Lookup Tables (total = 548pt):
    // Col 0: Your Result & Status (98pt)
    // Col 1: Gene & rsID (92pt)
    // Col 2: Variant (86pt)
    // Col 3: Typical / Risk (74pt)
    // Col 4: What the Risk Allele Does (198pt)
    const COL_X = [
      MARGIN_X,
      MARGIN_X + 98,
      MARGIN_X + 190,
      MARGIN_X + 276,
      MARGIN_X + 350,
    ];
    const COL_W = [94, 88, 82, 70, 194];

    const drawDetailTableHeader = (page: PDFPage, topY: number): number => {
      const h = 19;
      const bottomY = topY - h;
      page.drawRectangle({
        x: MARGIN_X,
        y: bottomY,
        width: CONTENT_W,
        height: h,
        color: cPrimary,
      });
      const white = rgb(1, 1, 1);
      const ty = bottomY + 5.5;
      page.drawText('Your Result & Status', { x: COL_X[0] + 4, y: ty, size: 7.8, font: fontBold, color: white });
      page.drawText('Gene / rsID', { x: COL_X[1] + 3, y: ty, size: 7.8, font: fontBold, color: white });
      page.drawText('Variant', { x: COL_X[2] + 3, y: ty, size: 7.8, font: fontBold, color: white });
      page.drawText('Typical | Risk', { x: COL_X[3] + 3, y: ty, size: 7.8, font: fontBold, color: white });
      page.drawText('What the Risk Allele Does', { x: COL_X[4] + 3, y: ty, size: 7.8, font: fontBold, color: white });
      return bottomY;
    };

    currentDetailPage = startNewDetailPage(`Genome: ${genome.fileName}`);

    // Compact Symbols & Legend Key at top of first detail page
    const keyBoxH = 38;
    currentDetailPage.drawRectangle({
      x: MARGIN_X,
      y: cursorY - keyBoxH,
      width: CONTENT_W,
      height: keyBoxH,
      color: cSurface,
      borderColor: cBorder,
      borderWidth: 0.7,
    });
    currentDetailPage.drawText(
      toWinAnsiSafe(
        'How Your Raw Genome Was Matched: Forward-strand raw calls (23andMe / SelfDecode) are automatically aligned (A<->T, C<->G) to each gene.'
      ),
      {
        x: MARGIN_X + 8,
        y: cursorY - 13,
        size: 7.6,
        font: fontBold,
        color: cDark,
      }
    );
    currentDetailPage.drawText(
      toWinAnsiSafe(
        'Key: [2-RISK] = 2 risk copies (homozygous)  |  [1-RISK] = 1 risk copy (heterozygous)  |  Typical = 0 risk copies  |  Study Genotype = "Not established" locus (neutral)'
      ),
      {
        x: MARGIN_X + 8,
        y: cursorY - 27,
        size: 7.3,
        font: fontRegular,
        color: cMuted,
      }
    );
    cursorY -= keyBoxH + 12;

    for (const aSec of annotatedSections) {
      // Ensure enough room on page for section heading + table header + at least 2 rows (~115pt)
      if (!currentDetailPage || cursorY - 115 < BOTTOM_LIMIT) {
        currentDetailPage = startNewDetailPage(aSec.section.heading);
      }

      const secHeadingTopY = cursorY;
      const detailPageIndex = detailPages.length - 1;
      sectionTargets.set(aSec.section.id, {
        detailPageIndex,
        page: currentDetailPage,
        yTop: Math.min(PAGE_H - 20, secHeadingTopY + 10),
      });

      // Pathway Section Banner
      const secBannerH = 26;
      currentDetailPage.drawRectangle({
        x: MARGIN_X,
        y: cursorY - secBannerH,
        width: CONTENT_W,
        height: secBannerH,
        color: rgb(0.91, 0.953, 0.933),
        borderColor: cPrimary,
        borderWidth: 0.8,
      });
      currentDetailPage.drawText(
        truncateLine(aSec.section.heading, fontBold, 10.2, 340),
        {
          x: MARGIN_X + 8,
          y: cursorY - 17,
          size: 10.2,
          font: fontBold,
          color: cPrimary,
        }
      );
      const secStatsText = toWinAnsiSafe(
        `2-Risk: ${aSec.counts.homozygousCount}  |  1-Risk: ${aSec.counts.heterozygousCount}  |  Typical: ${aSec.counts.wildCount}  |  Study-Only: ${aSec.counts.studyCalledCount ?? 0}  |  Untested: ${(aSec.counts.uncalledCount ?? 0) + (aSec.counts.studyUncalledCount ?? 0)}`
      );
      currentDetailPage.drawText(truncateLine(secStatsText, fontRegular, 7.3, 215), {
        x: MARGIN_X + CONTENT_W - 218,
        y: cursorY - 16.5,
        size: 7.3,
        font: fontRegular,
        color: cDark,
      });
      cursorY -= secBannerH + 4;

      cursorY = drawDetailTableHeader(currentDetailPage, cursorY);

      for (let rIdx = 0; rIdx < aSec.rows.length; rIdx++) {
        const row = aSec.rows[rIdx];

        const statusLine = formatStatusLabelForPdf(row);
        const genoPrimary =
          row.wasStrandComplemented && row.rawGenotype
            ? `${row.alignedGenotype} (raw: ${row.rawGenotype})`
            : row.alignedGenotype;
        const col0Lines = [
          truncateLine(genoPrimary, fontBold, 8.2, COL_W[0]),
          truncateLine(statusLine, fontRegular, 7.2, COL_W[0]),
        ];

        const rsClean = row.rawRsIdCell.replace('⚠', '[!]');
        const col1Lines = [
          truncateLine(row.gene, fontBold, 8, COL_W[1]),
          ...wrapTextLines(rsClean, fontRegular, 7.1, COL_W[1], 2),
        ];

        const col2Lines = wrapTextLines(row.variant || '—', fontRegular, 7.2, COL_W[2], 3);

        const typRiskText = row.isRiskEstablished
          ? `Typ: ${row.typicalSpec} | Risk: ${row.riskSpec}`
          : `${row.typicalSpec} (No risk allele)`;
        const col3Lines = wrapTextLines(typRiskText, fontRegular, 7.1, COL_W[3], 3);

        const col4Lines = wrapTextLines(row.description || '—', fontRegular, 7.3, COL_W[4], 4);

        const maxLineCount = Math.max(
          col0Lines.length,
          col1Lines.length,
          col2Lines.length,
          col3Lines.length,
          col4Lines.length
        );
        const rowH = Math.max(24, maxLineCount * 9.3 + 7);

        if (cursorY - rowH < BOTTOM_LIMIT) {
          currentDetailPage = startNewDetailPage(`${aSec.section.heading} (cont.)`);
          cursorY = drawDetailTableHeader(currentDetailPage, cursorY);
        }

        const rowBottomY = cursorY - rowH;

        // Accessible status background tint + left indicator stripe
        if (row.annotationKind === 'HOMOZYGOUS_RISK') {
          currentDetailPage.drawRectangle({
            x: MARGIN_X,
            y: rowBottomY,
            width: CONTENT_W,
            height: rowH,
            color: rgb(0.992, 0.933, 0.914),
          });
          currentDetailPage.drawRectangle({
            x: MARGIN_X,
            y: rowBottomY,
            width: 3,
            height: rowH,
            color: cHomo,
          });
        } else if (row.annotationKind === 'HETEROZYGOUS_RISK') {
          currentDetailPage.drawRectangle({
            x: MARGIN_X,
            y: rowBottomY,
            width: CONTENT_W,
            height: rowH,
            color: rgb(0.996, 0.973, 0.905),
          });
          currentDetailPage.drawRectangle({
            x: MARGIN_X,
            y: rowBottomY,
            width: 3,
            height: rowH,
            color: cHet,
          });
        } else if (rIdx % 2 === 1) {
          currentDetailPage.drawRectangle({
            x: MARGIN_X,
            y: rowBottomY,
            width: CONTENT_W,
            height: rowH,
            color: rgb(0.978, 0.977, 0.968),
          });
        }

        currentDetailPage.drawLine({
          start: { x: MARGIN_X, y: rowBottomY },
          end: { x: MARGIN_X + CONTENT_W, y: rowBottomY },
          thickness: 0.35,
          color: cBorder,
        });

        const topTextY = cursorY - 10;

        // Col 0: Genotype + Status
        const statusColor =
          row.annotationKind === 'HOMOZYGOUS_RISK'
            ? cHomo
            : row.annotationKind === 'HETEROZYGOUS_RISK'
              ? rgb(0.55, 0.36, 0)
              : row.annotationKind === 'TYPICAL'
                ? cPrimary
                : cMuted;
        currentDetailPage.drawText(col0Lines[0], {
          x: COL_X[0] + 5,
          y: topTextY,
          size: 8.2,
          font: fontBold,
          color: cDark,
        });
        currentDetailPage.drawText(col0Lines[1], {
          x: COL_X[0] + 5,
          y: topTextY - 9.5,
          size: 7.2,
          font:
            row.annotationKind === 'HOMOZYGOUS_RISK' ||
            row.annotationKind === 'HETEROZYGOUS_RISK'
              ? fontBold
              : fontRegular,
          color: statusColor,
        });

        // Col 1: Gene + rsID
        col1Lines.forEach((ln, idx) => {
          currentDetailPage?.drawText(ln, {
            x: COL_X[1] + 3,
            y: topTextY - idx * 9.2,
            size: idx === 0 ? 8 : 7.1,
            font: idx === 0 ? fontBold : fontRegular,
            color: idx === 0 ? cDark : cMuted,
          });
        });

        // Col 2: Variant
        col2Lines.forEach((ln, idx) => {
          currentDetailPage?.drawText(ln, {
            x: COL_X[2] + 3,
            y: topTextY - idx * 9.2,
            size: 7.2,
            font: fontRegular,
            color: cDark,
          });
        });

        // Col 3: Typical | Risk
        col3Lines.forEach((ln, idx) => {
          currentDetailPage?.drawText(ln, {
            x: COL_X[3] + 3,
            y: topTextY - idx * 9.2,
            size: 7.1,
            font: row.isRiskEstablished && idx === 0 ? fontBold : fontRegular,
            color: row.isRiskEstablished ? cDark : cMuted,
          });
        });

        // Col 4: Description
        col4Lines.forEach((ln, idx) => {
          currentDetailPage?.drawText(ln, {
            x: COL_X[4] + 3,
            y: topTextY - idx * 9.2,
            size: 7.3,
            font: fontRegular,
            color: cDark,
          });
        });

        cursorY = rowBottomY;
      }

      cursorY -= 14;
    }

    if (template.footerDisclaimer && currentDetailPage && cursorY - 24 >= BOTTOM_LIMIT) {
      const discLines = wrapTextLines(template.footerDisclaimer, fontOblique, 7.4, CONTENT_W, 2);
      discLines.forEach((ln, i) => {
        currentDetailPage?.drawText(ln, {
          x: MARGIN_X,
          y: cursorY - 8 - i * 9.5,
          size: 7.4,
          font: fontOblique,
          color: cMuted,
        });
      });
    }
  }

  // Now compute and insert the M Grand Summary Pages at index 0..M-1!
  const ROW_H = 28;
  const audit = formatControlsAuditSummary(controls, viewMode);
  const auditLines = [
    `Lookup Sheet Source: ${toWinAnsiSafe(template.title)} (Google Doc ${template.docId.slice(0, 12)}...)`,
    `Raw Genome File: ${toWinAnsiSafe(genome.fileName)} (${genome.platform}${genome.buildLabel ? `, ${genome.buildLabel}` : ''})`,
    ...audit.detailLines,
    'Hot-Spot Ratio Basis: Measured Established-Risk SNPs ("Not established" study markers shown separately)',
  ];
  if (searchQuery.trim()) {
    auditLines.push(`Search Filter Applied: "${toWinAnsiSafe(searchQuery.trim())}"`);
  }

  const starredItems = scoredItems.filter((i) => starredIds.has(i.id));
  const auditBoxH = 26 + auditLines.length * 11.5;
  const focusBoxH =
    starredItems.length > 0 ? 26 + Math.min(starredItems.length, 8) * 14.5 : 0;

  const page1TopUsed =
    36 + 52 + 10 + auditBoxH + (focusBoxH > 0 ? 10 + focusBoxH : 0) + 14 + 22;
  const page1Avail = Math.max(ROW_H * 3, PAGE_H - page1TopUsed - BOTTOM_LIMIT);
  const rowsOnPage1 = Math.max(1, Math.floor(page1Avail / ROW_H));

  const subPageTopUsed = 36 + 24 + 22;
  const rowsPerSubPage = Math.max(
    1,
    Math.floor((PAGE_H - subPageTopUsed - BOTTOM_LIMIT) / ROW_H)
  );

  let summaryPageCount = 1;
  if (scoredItems.length > rowsOnPage1) {
    summaryPageCount += Math.ceil((scoredItems.length - rowsOnPage1) / rowsPerSubPage);
  }

  const summaryPages: PDFPage[] = [];
  for (let p = 0; p < summaryPageCount; p++) {
    const page =
      mode === 'combined'
        ? pdfDoc.insertPage(p, [PAGE_W, PAGE_H])
        : pdfDoc.addPage([PAGE_W, PAGE_H]);
    summaryPages.push(page);
  }

  const drawSummaryHeader = (page: PDFPage, topY: number): number => {
    const h = 21;
    const bottomY = topY - h;
    page.drawRectangle({
      x: MARGIN_X,
      y: bottomY,
      width: CONTENT_W,
      height: h,
      color: cPrimary,
    });
    const white = rgb(1, 1, 1);
    const ty = bottomY + 6.5;
    page.drawText('#', { x: MARGIN_X + 6, y: ty, size: 8.2, font: fontBold, color: white });
    page.drawText('Pathway Section (Click to Jump)', {
      x: MARGIN_X + 24,
      y: ty,
      size: 8.2,
      font: fontBold,
      color: white,
    });
    page.drawText('Risk Profile', {
      x: MARGIN_X + 226,
      y: ty,
      size: 8.2,
      font: fontBold,
      color: white,
    });
    page.drawText('2-Risk', {
      x: MARGIN_X + 312,
      y: ty,
      size: 8.2,
      font: fontBold,
      color: white,
    });
    page.drawText('1-Risk', {
      x: MARGIN_X + 374,
      y: ty,
      size: 8.2,
      font: fontBold,
      color: white,
    });
    page.drawText('Typ / Study / "--"', {
      x: MARGIN_X + 432,
      y: ty,
      size: 8.2,
      font: fontBold,
      color: white,
    });
    page.drawText('Page', {
      x: MARGIN_X + 516,
      y: ty,
      size: 8.2,
      font: fontBold,
      color: white,
    });
    return bottomY;
  };

  const drawStackedBar = (
    page: PDFPage,
    x: number,
    y: number,
    w: number,
    h: number,
    item: ScoredSummaryItem
  ) => {
    page.drawRectangle({
      x,
      y,
      width: w,
      height: h,
      color: rgb(0.94, 0.94, 0.92),
      borderColor: cBorder,
      borderWidth: 0.5,
    });
    if (item.denominator <= 0) return;

    const wHomo = Math.min(w, Math.max(0, w * item.homoRatio));
    const wHet = Math.min(w - wHomo, Math.max(0, w * item.hetRatio));
    const wWild = Math.min(w - wHomo - wHet, Math.max(0, w * item.wildRatio));

    if (wHomo > 0.5) {
      page.drawRectangle({ x, y, width: wHomo, height: h, color: cHomo });
      for (let sx = x + 3; sx < x + wHomo - 2; sx += 5) {
        page.drawLine({
          start: { x: sx, y: y + 1 },
          end: { x: Math.min(x + wHomo - 1, sx + 3), y: y + h - 1 },
          thickness: 0.6,
          color: rgb(1, 0.92, 0.88),
        });
      }
    }
    if (wHet > 0.5) {
      page.drawRectangle({ x: x + wHomo, y, width: wHet, height: h, color: cHet });
    }
    if (wWild > 0.5) {
      page.drawRectangle({ x: x + wHomo + wHet, y, width: wWild, height: h, color: cWild });
    }
  };

  const attachSummaryRowLink = (
    summaryPage: PDFPage,
    rect: [number, number, number, number],
    item: ScoredSummaryItem
  ) => {
    if (mode === 'combined') {
      const target = sectionTargets.get(item.id);
      if (target) {
        addInternalLink(pdfDoc, summaryPage, rect, target.page.ref, target.yTop);
      }
    } else if (item.externalUrl) {
      addUriLink(pdfDoc, summaryPage, rect, item.externalUrl);
    }
  };

  let itemIdx = 0;

  for (let pIdx = 0; pIdx < summaryPageCount; pIdx++) {
    const page = summaryPages[pIdx];
    let cursorY = PAGE_H - 32;

    if (pIdx === 0) {
      page.drawRectangle({
        x: MARGIN_X,
        y: cursorY - 50,
        width: CONTENT_W,
        height: 50,
        color: cPrimary,
      });
      page.drawText(
        truncateLine(`${branding.brandName} - ${template.title}`, fontBold, 14.5, CONTENT_W - 24),
        {
          x: MARGIN_X + 12,
          y: cursorY - 21,
          size: 14.5,
          font: fontBold,
          color: rgb(1, 1, 1),
        }
      );
      const subParts = [
        branding.domainName,
        report.clientLabel ? `Client: ${report.clientLabel}` : null,
        `Generated: ${dateFormatted}`,
        `${report.overallCounts.calledCount} Risk-Scored SNPs (${report.overallCounts.studyCalledCount ?? 0} Study-Only)`,
      ].filter(Boolean);
      page.drawText(truncateLine(subParts.join('  |  '), fontRegular, 8.3, CONTENT_W - 24), {
        x: MARGIN_X + 12,
        y: cursorY - 38,
        size: 8.3,
        font: fontRegular,
        color: rgb(0.9, 0.96, 0.93),
      });
      cursorY -= 58;

      // Audit Box
      page.drawRectangle({
        x: MARGIN_X,
        y: cursorY - auditBoxH,
        width: CONTENT_W,
        height: auditBoxH,
        color: cSurface,
        borderColor: audit.isDefault ? cBorder : cAccent,
        borderWidth: audit.isDefault ? 0.8 : 1.3,
      });
      page.drawText(
        toWinAnsiSafe(`Active Focus & Slider Settings: ${audit.headline}`),
        {
          x: MARGIN_X + 10,
          y: cursorY - 14,
          size: 9,
          font: fontBold,
          color: audit.isDefault ? cPrimary : cAccent,
        }
      );
      auditLines.forEach((ln, lIdx) => {
        page.drawText(truncateLine(`• ${ln}`, fontRegular, 7.9, CONTENT_W - 20), {
          x: MARGIN_X + 12,
          y: cursorY - 26 - lIdx * 11.5,
          size: 7.9,
          font: fontRegular,
          color: cDark,
        });
      });
      cursorY -= auditBoxH + 10;

      // Starred Focus Box
      if (starredItems.length > 0) {
        const shown = starredItems.slice(0, 8);
        page.drawRectangle({
          x: MARGIN_X,
          y: cursorY - focusBoxH,
          width: CONTENT_W,
          height: focusBoxH,
          color: rgb(0.996, 0.973, 0.918),
          borderColor: cAccent,
          borderWidth: 1,
        });
        page.drawText(
          toWinAnsiSafe(
            `Priority Coaching Focus List (${starredItems.length} Starred Pathway${starredItems.length === 1 ? '' : 's'} - Click to jump)`
          ),
          {
            x: MARGIN_X + 10,
            y: cursorY - 14,
            size: 8.8,
            font: fontBold,
            color: cAccent,
          }
        );
        shown.forEach((stItem, sIdx) => {
          const ry = cursorY - 27 - sIdx * 14.5;
          const target = sectionTargets.get(stItem.id);
          const pDisp =
            mode === 'combined' && target
              ? `p. ${summaryPageCount + target.detailPageIndex + 1}`
              : 'Google Doc';
          const lbl = truncateLine(
            `* #${stItem.rank} ${stItem.title} — ${Math.round(stItem.homoRatio * 100)}% 2-Risk (${stItem.counts.homozygousCount}), ${Math.round(stItem.hetRatio * 100)}% 1-Risk (${stItem.counts.heterozygousCount})  [${pDisp}]`,
            fontBold,
            8.1,
            CONTENT_W - 24
          );
          page.drawText(lbl, {
            x: MARGIN_X + 12,
            y: ry,
            size: 8.1,
            font: fontBold,
            color: cDark,
          });
          attachSummaryRowLink(
            page,
            [MARGIN_X + 8, ry - 3, MARGIN_X + CONTENT_W - 8, ry + 10],
            stItem
          );
        });
        cursorY -= focusBoxH + 10;
      }

      const tip =
        mode === 'combined'
          ? 'Tip: Click any pathway row below to jump straight to its full annotated SNP table in this PDF.'
          : 'Compact Summary Mode: Click any pathway row to open that section in the Google Doc.';
      page.drawText(toWinAnsiSafe(tip), {
        x: MARGIN_X + 2,
        y: cursorY - 9,
        size: 8.1,
        font: fontOblique,
        color: cMuted,
      });
      cursorY -= 14;
    } else {
      page.drawText(
        toWinAnsiSafe(
          `${branding.brandName} — ${template.title} (Summary Page ${pIdx + 1} of ${summaryPageCount})`
        ),
        {
          x: MARGIN_X,
          y: cursorY - 12,
          size: 10,
          font: fontBold,
          color: cPrimary,
        }
      );
      cursorY -= 20;
    }

    cursorY = drawSummaryHeader(page, cursorY);
    const maxRows = pIdx === 0 ? rowsOnPage1 : rowsPerSubPage;
    let drawn = 0;

    while (itemIdx < scoredItems.length && drawn < maxRows) {
      const item = scoredItems[itemIdx];
      const rowBottomY = cursorY - ROW_H;

      if (drawn % 2 === 1) {
        page.drawRectangle({
          x: MARGIN_X,
          y: rowBottomY,
          width: CONTENT_W,
          height: ROW_H,
          color: rgb(0.976, 0.975, 0.962),
        });
      }
      page.drawLine({
        start: { x: MARGIN_X, y: rowBottomY },
        end: { x: MARGIN_X + CONTENT_W, y: rowBottomY },
        thickness: 0.4,
        color: cBorder,
      });

      const isStarred = starredIds.has(item.id);
      page.drawText(`${item.rank}`, {
        x: MARGIN_X + 6,
        y: rowBottomY + 10,
        size: 8.4,
        font: fontBold,
        color: cMuted,
      });

      const prefix = isStarred ? '* ' : '';
      const mainTitle = truncateLine(`${prefix}${item.title}`, fontBold, 9, 196);
      page.drawText(mainTitle, {
        x: MARGIN_X + 24,
        y: rowBottomY + 14,
        size: 9,
        font: fontBold,
        color: cPrimary,
      });
      if (item.subtitle) {
        page.drawText(truncateLine(item.subtitle, fontRegular, 7.1, 196), {
          x: MARGIN_X + 24,
          y: rowBottomY + 4.5,
          size: 7.1,
          font: fontRegular,
          color: cMuted,
        });
      }

      drawStackedBar(page, MARGIN_X + 226, rowBottomY + 9, 78, 10, item);

      const homoPct = `${Math.round(item.homoRatio * 100)}%`;
      page.drawText(`${homoPct} (${item.counts.homozygousCount})`, {
        x: MARGIN_X + 312,
        y: rowBottomY + 10,
        size: 8.4,
        font: item.counts.homozygousCount > 0 ? fontBold : fontRegular,
        color: item.counts.homozygousCount > 0 ? cHomo : cMuted,
      });

      const hetPct = `${Math.round(item.hetRatio * 100)}%`;
      page.drawText(`${hetPct} (${item.counts.heterozygousCount})`, {
        x: MARGIN_X + 374,
        y: rowBottomY + 10,
        size: 8.4,
        font: item.counts.heterozygousCount > 0 ? fontBold : fontRegular,
        color: item.counts.heterozygousCount > 0 ? rgb(0.55, 0.37, 0) : cMuted,
      });

      const totalUntested =
        (item.counts.uncalledCount ?? 0) + (item.counts.studyUncalledCount ?? 0);
      const breakdown = `${item.counts.wildCount} / ${item.counts.studyCalledCount ?? 0} / ${totalUntested}`;
      page.drawText(breakdown, {
        x: MARGIN_X + 432,
        y: rowBottomY + 10,
        size: 8,
        font: fontRegular,
        color: cMuted,
      });

      const target = sectionTargets.get(item.id);
      const pageLabel =
        mode === 'combined' && target
          ? `p.${summaryPageCount + target.detailPageIndex + 1}`
          : 'Doc';
      page.drawText(pageLabel, {
        x: MARGIN_X + 516,
        y: rowBottomY + 10,
        size: 8.3,
        font: fontBold,
        color: cPrimary,
      });

      attachSummaryRowLink(page, [MARGIN_X, rowBottomY, MARGIN_X + CONTENT_W, cursorY], item);

      cursorY = rowBottomY;
      itemIdx++;
      drawn++;
    }
  }

  // Stamp clean page numbers across ALL pages (Summary + Annotated Lookup Tables)
  const totalPages = pdfDoc.getPageCount();
  for (let i = 0; i < totalPages; i++) {
    const p = pdfDoc.getPage(i);
    p.drawText(
      truncateLine(
        `${branding.brandName} (${branding.domainName}) — ${branding.footerDisclaimer}`,
        fontRegular,
        7.1,
        CONTENT_W - 76
      ),
      {
        x: MARGIN_X,
        y: FOOTER_Y,
        size: 7.1,
        font: fontRegular,
        color: cMuted,
      }
    );
    p.drawText(`Page ${i + 1} of ${totalPages}`, {
      x: MARGIN_X + CONTENT_W - 64,
      y: FOOTER_Y,
      size: 7.4,
      font: fontBold,
      color: cMuted,
    });
  }

  // Attach PDF Sidebar Bookmarks / Outlines in combined mode
  if (mode === 'combined' && summaryPages.length > 0) {
    interface OutlineEntry {
      title: string;
      pageRef: PDFRef;
      yTop: number;
    }
    const entries: OutlineEntry[] = [
      {
        title: 'Grand Summary of Genomic Hot Spots',
        pageRef: summaryPages[0].ref,
        yTop: PAGE_H - 24,
      },
    ];
    for (const item of scoredItems) {
      const target = sectionTargets.get(item.id);
      if (target) {
        entries.push({
          title: toWinAnsiSafe(
            `#${item.rank} ${item.title} (${Math.round(item.homoRatio * 100)}% 2-Risk)`
          ),
          pageRef: target.page.ref,
          yTop: target.yTop,
        });
      }
    }

    const rootRef = pdfDoc.context.nextRef();
    const itemRefs = entries.map(() => pdfDoc.context.nextRef());
    for (let i = 0; i < entries.length; i++) {
      const dict = pdfDoc.context.obj({
        Title: PDFString.of(entries[i].title),
        Parent: rootRef,
        Dest: [entries[i].pageRef, PDFName.of('XYZ'), null, Math.round(entries[i].yTop), null],
      });
      if (i > 0) dict.set(PDFName.of('Prev'), itemRefs[i - 1]);
      if (i < entries.length - 1) dict.set(PDFName.of('Next'), itemRefs[i + 1]);
      pdfDoc.context.assign(itemRefs[i], dict);
    }
    const rootDict = pdfDoc.context.obj({
      Type: 'Outlines',
      First: itemRefs[0],
      Last: itemRefs[itemRefs.length - 1],
      Count: entries.length,
    });
    pdfDoc.context.assign(rootRef, rootDict);
    pdfDoc.catalog.set(PDFName.of('Outlines'), rootRef);
  }

  const savedBytes = await pdfDoc.save();
  return {
    pdfBytes: savedBytes,
    summaryPageCount,
    totalPageCount: totalPages,
  };
}
