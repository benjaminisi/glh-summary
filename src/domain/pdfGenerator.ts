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
import { formatControlsAuditSummary } from './scoring';
import {
  ParsedReport,
  ScoredSummaryItem,
  ScoringControls,
  SummaryViewMode,
} from './types';

export type PdfExportMode = 'combined' | 'summary-only';

export interface GenerateSummaryPdfOptions {
  originalPdfBytes: Uint8Array;
  report: ParsedReport;
  scoredItems: ScoredSummaryItem[];
  starredIds: Set<string>;
  controls: ScoringControls;
  viewMode: SummaryViewMode;
  searchQuery?: string;
  mode: PdfExportMode;
  branding?: BrandingConfig;
  generatedAt?: Date;
}

/**
 * Replaces Unicode characters outside WinAnsi (CP1252) with clean ASCII equivalents
 * so pdf-lib's StandardFonts never throw encoding errors on exotic punctuation.
 */
export function toWinAnsiSafe(input: string): string {
  return input
    .replace(/[\u2018\u2019\u201A\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201E\u2033]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    // Strip any remaining characters outside Latin-1 / safe printable range
    .replace(/[^\x20-\x7E\xA1-\xFF]/g, '');
}

function truncateToWidth(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string {
  const safe = toWinAnsiSafe(text);
  if (font.widthOfTextAtSize(safe, fontSize) <= maxWidth) {
    return safe;
  }
  const ellipsis = '...';
  let lo = 0;
  let hi = safe.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const candidate = safe.slice(0, mid).trimEnd() + ellipsis;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return safe.slice(0, Math.max(1, lo)).trimEnd() + ellipsis;
}

function addInternalGoToLink(
  pdfDoc: PDFDocument,
  sourcePage: PDFPage,
  rect: [number, number, number, number],
  targetPageRef: PDFRef,
  targetYTopPdf: number
): void {
  const linkAnnot = pdfDoc.context.obj({
    Type: 'Annot',
    Subtype: 'Link',
    Rect: rect,
    Border: [0, 0, 0],
    A: {
      Type: 'Action',
      S: 'GoTo',
      D: [targetPageRef, PDFName.of('XYZ'), null, Math.round(targetYTopPdf), null],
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

function addExternalUriLink(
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

function attachDocumentOutlines(
  pdfDoc: PDFDocument,
  summaryFirstPageRef: PDFRef,
  items: ScoredSummaryItem[],
  summaryPageCount: number
): void {
  if (items.length === 0) return;

  interface OutlineSpec {
    title: string;
    pageRef: PDFRef;
    yTop: number;
  }

  const specs: OutlineSpec[] = [
    {
      title: 'Grand Summary of Genomic Hot Spots',
      pageRef: summaryFirstPageRef,
      yTop: 770,
    },
  ];

  const totalDocPages = pdfDoc.getPageCount();
  for (const item of items) {
    const targetIdx = summaryPageCount + item.startPage - 1;
    if (targetIdx >= 0 && targetIdx < totalDocPages) {
      const targetPage = pdfDoc.getPage(targetIdx);
      specs.push({
        title: toWinAnsiSafe(
          `${item.rank}. ${item.title} (${Math.round(item.homoRatio * 100)}% Homozygous)`
        ),
        pageRef: targetPage.ref,
        yTop: item.headingYTopPdf,
      });
    }
  }

  const outlineRootRef = pdfDoc.context.nextRef();
  const itemRefs = specs.map(() => pdfDoc.context.nextRef());

  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    const itemDict = pdfDoc.context.obj({
      Title: PDFString.of(spec.title),
      Parent: outlineRootRef,
      Dest: [spec.pageRef, PDFName.of('XYZ'), null, Math.round(spec.yTop), null],
    });
    if (i > 0) itemDict.set(PDFName.of('Prev'), itemRefs[i - 1]);
    if (i < specs.length - 1) itemDict.set(PDFName.of('Next'), itemRefs[i + 1]);
    pdfDoc.context.assign(itemRefs[i], itemDict);
  }

  const outlineRoot = pdfDoc.context.obj({
    Type: 'Outlines',
    First: itemRefs[0],
    Last: itemRefs[itemRefs.length - 1],
    Count: specs.length,
  });
  pdfDoc.context.assign(outlineRootRef, outlineRoot);
  pdfDoc.catalog.set(PDFName.of('Outlines'), outlineRootRef);
}

export async function generateSummaryPdf(
  options: GenerateSummaryPdfOptions
): Promise<{ pdfBytes: Uint8Array; summaryPageCount: number; totalPageCount: number }> {
  const {
    originalPdfBytes,
    report,
    scoredItems,
    starredIds,
    controls,
    viewMode,
    searchQuery = '',
    mode,
    branding = BRANDING,
    generatedAt = new Date(),
  } = options;

  const PAGE_W = 612;
  const PAGE_H = 792;
  const MARGIN_X = 36;
  const CONTENT_W = PAGE_W - MARGIN_X * 2; // 540pt
  const ROW_H = 26;
  const FOOTER_Y = 30;
  const TABLE_BOTTOM_LIMIT = 52;

  const pdfDoc =
    mode === 'combined'
      ? await PDFDocument.load(originalPdfBytes, { ignoreEncryption: true })
      : await PDFDocument.create();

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

  const audit = formatControlsAuditSummary(controls, viewMode);
  const auditLines = [...audit.detailLines];
  if (searchQuery.trim()) {
    auditLines.push(`Search Filter Applied: "${toWinAnsiSafe(searchQuery.trim())}"`);
  }

  const starredItems = scoredItems.filter((i) => starredIds.has(i.id));

  // Pre-calculate exact summary page layout so we know summaryPageCount (M) upfront!
  interface LayoutSlot {
    type: 'MAIN_ROW';
    item: ScoredSummaryItem;
  }

  const auditBoxH = 28 + auditLines.length * 12;
  const focusBoxH =
    starredItems.length > 0 ? 28 + Math.min(starredItems.length, 10) * 15 : 0;

  // Compute how many rows fit on Page 1 vs subsequent summary pages
  const page1TopUsed =
    42 + // top margin
    54 + // brand masthead
    10 +
    auditBoxH +
    (focusBoxH > 0 ? 10 + focusBoxH : 0) +
    14 + // instruction banner
    24; // table header
  const page1AvailableH = Math.max(ROW_H * 3, PAGE_H - page1TopUsed - TABLE_BOTTOM_LIMIT);
  const rowsOnPage1 = Math.max(1, Math.floor(page1AvailableH / ROW_H));

  const subPageTopUsed = 40 + 28 + 24; // compact header + table header
  const subPageAvailableH = PAGE_H - subPageTopUsed - TABLE_BOTTOM_LIMIT;
  const rowsPerSubPage = Math.max(1, Math.floor(subPageAvailableH / ROW_H));

  const slots: LayoutSlot[] = scoredItems.map((item) => ({ type: 'MAIN_ROW', item }));
  let summaryPageCount = 1;
  if (slots.length > rowsOnPage1) {
    summaryPageCount += Math.ceil((slots.length - rowsOnPage1) / rowsPerSubPage);
  }

  // Insert M blank summary pages at the very front (indices 0 .. M-1)
  const summaryPages: PDFPage[] = [];
  for (let p = 0; p < summaryPageCount; p++) {
    const page =
      mode === 'combined'
        ? pdfDoc.insertPage(p, [PAGE_W, PAGE_H])
        : pdfDoc.addPage([PAGE_W, PAGE_H]);
    summaryPages.push(page);
  }

  const dateFormatted = toWinAnsiSafe(
    generatedAt.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  );

  const drawTableHeader = (page: PDFPage, topY: number): number => {
    const h = 22;
    const bottomY = topY - h;
    page.drawRectangle({
      x: MARGIN_X,
      y: bottomY,
      width: CONTENT_W,
      height: h,
      color: cPrimary,
    });
    const textY = bottomY + 7;
    const white = rgb(1, 1, 1);
    page.drawText('#', { x: MARGIN_X + 8, y: textY, size: 8.5, font: fontBold, color: white });
    page.drawText(viewMode === 'articles' ? 'Section (Click to Jump)' : 'Topic Category', {
      x: MARGIN_X + 28,
      y: textY,
      size: 8.5,
      font: fontBold,
      color: white,
    });
    page.drawText('Genomic Profile', {
      x: MARGIN_X + 230,
      y: textY,
      size: 8.5,
      font: fontBold,
      color: white,
    });
    page.drawText('2-Risk (Homo)', {
      x: MARGIN_X + 324,
      y: textY,
      size: 8.5,
      font: fontBold,
      color: white,
    });
    page.drawText('1-Risk (Het)', {
      x: MARGIN_X + 398,
      y: textY,
      size: 8.5,
      font: fontBold,
      color: white,
    });
    page.drawText('Wild / "--"', {
      x: MARGIN_X + 462,
      y: textY,
      size: 8.5,
      font: fontBold,
      color: white,
    });
    page.drawText('Page', {
      x: MARGIN_X + 512,
      y: textY,
      size: 8.5,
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
      // Subtle diagonal ticks for print/colorblind differentiation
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
      page.drawRectangle({
        x: x + wHomo + wHet,
        y,
        width: wWild,
        height: h,
        color: cWild,
      });
    }
  };

  const linkRowToTarget = (
    summaryPage: PDFPage,
    rect: [number, number, number, number],
    item: ScoredSummaryItem
  ) => {
    if (mode === 'combined') {
      const targetIdx = summaryPageCount + item.startPage - 1;
      if (targetIdx >= 0 && targetIdx < pdfDoc.getPageCount()) {
        const targetPage = pdfDoc.getPage(targetIdx);
        addInternalGoToLink(pdfDoc, summaryPage, rect, targetPage.ref, item.headingYTopPdf);
      }
    } else if (item.externalUrl) {
      addExternalUriLink(pdfDoc, summaryPage, rect, item.externalUrl);
    }
  };

  let slotCursor = 0;

  for (let pIdx = 0; pIdx < summaryPageCount; pIdx++) {
    const page = summaryPages[pIdx];
    let cursorY = PAGE_H - 34;

    if (pIdx === 0) {
      // Masthead banner
      page.drawRectangle({
        x: MARGIN_X,
        y: cursorY - 50,
        width: CONTENT_W,
        height: 50,
        color: cPrimary,
      });
      page.drawText(toWinAnsiSafe(`${branding.brandName} - ${branding.productTitle}`), {
        x: MARGIN_X + 14,
        y: cursorY - 22,
        size: 15,
        font: fontBold,
        color: rgb(1, 1, 1),
      });
      const subMetaParts = [
        branding.domainName,
        report.clientLabel ? `Client: ${report.clientLabel}` : null,
        `Generated: ${dateFormatted}`,
        `${report.articles.length} Sections (${report.overallCounts.calledCount} Measured SNPs)`,
      ].filter(Boolean);
      page.drawText(toWinAnsiSafe(subMetaParts.join('  |  ')), {
        x: MARGIN_X + 14,
        y: cursorY - 39,
        size: 8.5,
        font: fontRegular,
        color: rgb(0.9, 0.96, 0.93),
      });
      cursorY -= 60;

      // Explicit Audit Box of Active Scoring & Slider Settings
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
          y: cursorY - 15,
          size: 9.2,
          font: fontBold,
          color: audit.isDefault ? cPrimary : cAccent,
        }
      );
      auditLines.forEach((line, lIdx) => {
        page.drawText(toWinAnsiSafe(`• ${line}`), {
          x: MARGIN_X + 12,
          y: cursorY - 28 - lIdx * 12,
          size: 8.2,
          font: fontRegular,
          color: cDark,
        });
      });
      cursorY -= auditBoxH + 10;

      // Optional Priority Coaching Focus List Box
      if (starredItems.length > 0) {
        const shownStars = starredItems.slice(0, 10);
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
            `Priority Coaching Focus List (${starredItems.length} Starred Section${
              starredItems.length === 1 ? '' : 's'
            } - Click any item to jump)`
          ),
          {
            x: MARGIN_X + 10,
            y: cursorY - 15,
            size: 9,
            font: fontBold,
            color: cAccent,
          }
        );
        shownStars.forEach((stItem, sIdx) => {
          const rowBaseY = cursorY - 29 - sIdx * 15;
          const targetPageDisplay =
            mode === 'combined'
              ? `PDF p. ${stItem.startPage + summaryPageCount}`
              : `Report p. ${stItem.startPage}`;
          const label = truncateToWidth(
            `★ #${stItem.rank} ${stItem.title} — ${Math.round(stItem.homoRatio * 100)}% Homozygous (${stItem.counts.homozygousCount}), ${Math.round(stItem.hetRatio * 100)}% Het (${stItem.counts.heterozygousCount})  [${targetPageDisplay}]`,
            fontBold,
            8.3,
            CONTENT_W - 24
          );
          page.drawText(label.replace('★', '*'), {
            x: MARGIN_X + 14,
            y: rowBaseY,
            size: 8.3,
            font: fontBold,
            color: cDark,
          });
          linkRowToTarget(
            page,
            [MARGIN_X + 8, rowBaseY - 3, MARGIN_X + CONTENT_W - 8, rowBaseY + 10],
            stItem
          );
        });
        cursorY -= focusBoxH + 10;
      }

      // Click instruction note
      const clickGuide =
        mode === 'combined'
          ? 'Tip: Click any section row below to jump straight to that exact table in the attached genetic report.'
          : 'Standalone Summary Mode: Page numbers refer to your original Genetic Lifehacks PDF report.';
      page.drawText(toWinAnsiSafe(clickGuide), {
        x: MARGIN_X + 2,
        y: cursorY - 9,
        size: 8.3,
        font: fontOblique,
        color: cMuted,
      });
      cursorY -= 14;
    } else {
      // Compact continuation header on summary pages 2..M
      page.drawText(
        toWinAnsiSafe(
          `${branding.brandName} — ${branding.productTitle} (Summary Page ${pIdx + 1} of ${summaryPageCount})`
        ),
        {
          x: MARGIN_X,
          y: cursorY - 12,
          size: 10.5,
          font: fontBold,
          color: cPrimary,
        }
      );
      cursorY -= 22;
    }

    // Draw Table Header
    cursorY = drawTableHeader(page, cursorY);

    const maxRowsThisPage = pIdx === 0 ? rowsOnPage1 : rowsPerSubPage;
    let rowsDrawn = 0;

    while (slotCursor < slots.length && rowsDrawn < maxRowsThisPage) {
      const { item } = slots[slotCursor];
      const rowBottomY = cursorY - ROW_H;

      // Alternating zebra background
      if (rowsDrawn % 2 === 1) {
        page.drawRectangle({
          x: MARGIN_X,
          y: rowBottomY,
          width: CONTENT_W,
          height: ROW_H,
          color: rgb(0.976, 0.975, 0.962),
        });
      }
      // Subtle row bottom divider
      page.drawLine({
        start: { x: MARGIN_X, y: rowBottomY },
        end: { x: MARGIN_X + CONTENT_W, y: rowBottomY },
        thickness: 0.4,
        color: cBorder,
      });

      const isStarred = starredIds.has(item.id);
      const rankStr = `${item.rank}`;
      page.drawText(rankStr, {
        x: MARGIN_X + 8,
        y: rowBottomY + 9,
        size: 8.5,
        font: fontBold,
        color: cMuted,
      });

      const titlePrefix = isStarred ? '* ' : '';
      const smallTag = item.isSmallSample ? ` (${item.counts.calledCount} SNP)` : '';
      const mainTitle = truncateToWidth(
        `${titlePrefix}${item.title}${smallTag}`,
        fontBold,
        9.2,
        196
      );
      page.drawText(mainTitle, {
        x: MARGIN_X + 28,
        y: rowBottomY + (item.subtitle ? 13 : 9),
        size: 9.2,
        font: fontBold,
        color: cPrimary,
      });

      if (item.subtitle) {
        const subText = truncateToWidth(item.subtitle, fontRegular, 7.2, 196);
        page.drawText(subText, {
          x: MARGIN_X + 28,
          y: rowBottomY + 4,
          size: 7.2,
          font: fontRegular,
          color: cMuted,
        });
      }

      // Accessible visual stacked bar
      drawStackedBar(page, MARGIN_X + 230, rowBottomY + 8, 84, 10, item);

      // Homozygous % + count
      const homoPct = `${Math.round(item.homoRatio * 100)}%`;
      page.drawText(`${homoPct} (${item.counts.homozygousCount})`, {
        x: MARGIN_X + 324,
        y: rowBottomY + 9,
        size: 8.6,
        font: item.counts.homozygousCount > 0 ? fontBold : fontRegular,
        color: item.counts.homozygousCount > 0 ? cHomo : cMuted,
      });

      // Heterozygous % + count
      const hetPct = `${Math.round(item.hetRatio * 100)}%`;
      page.drawText(`${hetPct} (${item.counts.heterozygousCount})`, {
        x: MARGIN_X + 398,
        y: rowBottomY + 9,
        size: 8.6,
        font: item.counts.heterozygousCount > 0 ? fontBold : fontRegular,
        color: item.counts.heterozygousCount > 0 ? rgb(0.55, 0.37, 0.0) : cMuted,
      });

      // Wild / Uncalled
      const wildAndDash = `${item.counts.nonRiskCalledCount} / ${item.counts.uncalledCount}`;
      page.drawText(wildAndDash, {
        x: MARGIN_X + 462,
        y: rowBottomY + 9,
        size: 8.2,
        font: fontRegular,
        color: cMuted,
      });

      // Target Page label
      const displayPageNum =
        mode === 'combined' ? item.startPage + summaryPageCount : item.startPage;
      page.drawText(`p.${displayPageNum}`, {
        x: MARGIN_X + 511,
        y: rowBottomY + 9,
        size: 8.5,
        font: fontBold,
        color: cPrimary,
      });

      // Make the entire row clickable!
      linkRowToTarget(
        page,
        [MARGIN_X, rowBottomY, MARGIN_X + CONTENT_W, cursorY],
        item
      );

      cursorY = rowBottomY;
      slotCursor++;
      rowsDrawn++;
    }

    // Page Footer
    page.drawText(
      toWinAnsiSafe(`${branding.brandName} (${branding.domainName}) — ${branding.footerDisclaimer}`),
      {
        x: MARGIN_X,
        y: FOOTER_Y,
        size: 7.2,
        font: fontRegular,
        color: cMuted,
      }
    );
    page.drawText(`Summary ${pIdx + 1}/${summaryPageCount}`, {
      x: MARGIN_X + CONTENT_W - 58,
      y: FOOTER_Y,
      size: 7.5,
      font: fontBold,
      color: cMuted,
    });
  }

  if (mode === 'combined' && summaryPages.length > 0) {
    attachDocumentOutlines(pdfDoc, summaryPages[0].ref, scoredItems, summaryPageCount);
  }

  const savedBytes = await pdfDoc.save();
  return {
    pdfBytes: savedBytes,
    summaryPageCount,
    totalPageCount: pdfDoc.getPageCount(),
  };
}

export function buildSensibleDefaultFilename(
  report: ParsedReport,
  mode: PdfExportMode,
  branding: BrandingConfig = BRANDING,
  now: Date = new Date()
): string {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const clientSlug = report.clientLabel
    ? '_' +
      report.clientLabel
        .trim()
        .replace(/[^a-zA-Z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
    : '';
  const suffix = mode === 'summary-only' ? '_SummaryOnly' : '';
  return `${branding.defaultFilenamePrefix}${clientSlug}_${yyyy}-${mm}-${dd}${suffix}.pdf`;
}
