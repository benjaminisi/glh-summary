import { openPdfDocument, getPdfJs } from './pdfjsSetup';
import { computeSectionCounts } from './scoring';
import {
  ArticleSection,
  HighlightColorKind,
  ParsedReport,
  SnpRow,
  TopicRollup,
} from './types';

type Matrix2D = [number, number, number, number, number, number];

interface PageToken {
  text: string;
  x0: number;
  x1: number;
  xc: number;
  yTopViewport: number;
  yCenterViewport: number;
  yTopPdf: number;
  fontSize: number;
}

interface HighlightBox {
  kind: Exclude<HighlightColorKind, 'NONE'>;
  x0: number;
  x1: number;
  y0Viewport: number;
  y1Viewport: number;
}

interface TableColumnCalibration {
  mergedEffectAndFreq: boolean;
  geneMaxX: number;
  rsIdMinX: number;
  rsIdMaxX: number;
  genoMinX: number;
  genoMaxX: number;
  effectMinX: number;
  effectMaxX: number;
  freqMinX: number;
  freqMaxX: number;
  notesMinX: number;
}

const DEFAULT_COLUMNS: TableColumnCalibration = {
  mergedEffectAndFreq: false,
  geneMaxX: 90,
  rsIdMinX: 85,
  rsIdMaxX: 152,
  genoMinX: 148,
  genoMaxX: 204,
  effectMinX: 200,
  effectMaxX: 248,
  freqMinX: 246,
  freqMaxX: 304,
  notesMinX: 300,
};

function multiplyMatrix(m1: Matrix2D, m2: Matrix2D): Matrix2D {
  const [a1, b1, c1, d1, e1, f1] = m1;
  const [a2, b2, c2, d2, e2, f2] = m2;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

function applyMatrix(m: Matrix2D, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

export function classifyHighlightRgb(
  rRaw: number,
  gRaw: number,
  bRaw: number
): Exclude<HighlightColorKind, 'NONE'> | null {
  // Normalize to 0..255 if supplied as 0..1 floats
  const scale =
    rRaw <= 1 && gRaw <= 1 && bRaw <= 1 && (rRaw > 0 || gRaw > 0 || bRaw > 0) ? 255 : 1;
  const r = rRaw * scale;
  const g = gRaw * scale;
  const b = bRaw * scale;

  // Orange homozygous risk pill (samples: 246, 183, 124)
  if (
    r >= 210 &&
    g >= 135 &&
    g <= 215 &&
    b >= 70 &&
    b <= 175 &&
    r - g >= 35 &&
    g - b >= 20
  ) {
    return 'ORANGE';
  }

  // Yellow heterozygous risk pill (samples: 255, 242, 208)
  // Note: Cheat Sheet row background cells use pale cream (255, 254, 233 -> r-b = 22),
  // so requiring b <= 226 and r - b >= 28 cleanly distinguishes genotype pills from row backgrounds!
  if (
    r >= 235 &&
    g >= 220 &&
    b >= 140 &&
    b <= 226 &&
    r - b >= 28 &&
    r - g < 35
  ) {
    return 'YELLOW';
  }

  // Light Green beneficial/protective pill (sample: 225, 249, 221)
  if (g >= 210 && r >= 170 && b >= 170 && g - r >= 12 && g - b >= 12) {
    return 'GREEN';
  }

  return null;
}

export function isUncalledGenotype(genotype: string): boolean {
  const cleaned = genotype.trim();
  if (!cleaned) return true;
  return /^(-+|—+|–+|\?+|N\/?A|null|none)$/i.test(cleaned);
}

export function countEffectAlleleCopies(
  rawGenotype: string,
  rawEffectAllele: string
): number | null {
  if (isUncalledGenotype(rawGenotype)) return null;
  const geno = rawGenotype.trim().toUpperCase();
  const eff = rawEffectAllele.trim().toUpperCase();
  if (!eff) return null;

  if (geno.includes('/')) {
    const parts = geno.split('/').map((p) => p.trim()).filter(Boolean);
    if (parts.length === 0) return null;
    return Math.min(2, parts.filter((p) => p === eff).length);
  }

  if (geno.length === 2 && eff.length === 1) {
    let matches = 0;
    if (geno[0] === eff) matches++;
    if (geno[1] === eff) matches++;
    return matches;
  }

  // Hemizygous (X/Y/mtDNA single allele)
  if (geno.length === 1 && eff.length === 1) {
    return geno === eff ? 2 : 0;
  }

  return null;
}

function computeFastFingerprint(data: Uint8Array): string {
  let hash = 2166136261;
  const mix = (byte: number) => {
    hash ^= byte;
    hash = Math.imul(hash, 16777619) >>> 0;
  };
  const len = data.byteLength;
  mix(len & 0xff);
  mix((len >>> 8) & 0xff);
  mix((len >>> 16) & 0xff);
  mix((len >>> 24) & 0xff);

  const sampleStep = Math.max(1, Math.floor(len / 4096));
  for (let i = 0; i < len; i += sampleStep) {
    mix(data[i]);
  }
  return `glh-${len}-${hash.toString(16).padStart(8, '0')}`;
}

function extractHighlightBoxes(
  fnArray: number[],
  argsArray: unknown[][],
  pageHeight: number,
  OPS: Record<string, number>
): HighlightBox[] {
  const boxes: HighlightBox[] = [];
  let ctm: Matrix2D = [1, 0, 0, 1, 0, 0];
  const ctmStack: Matrix2D[] = [];
  let fillRgb: [number, number, number] | null = null;
  const colorStack: Array<[number, number, number] | null> = [];
  let pendingBounds: [number, number, number, number] | null = null;

  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i];
    const args = argsArray[i];

    if (fn === OPS.save) {
      ctmStack.push([...ctm]);
      colorStack.push(fillRgb ? [...fillRgb] : null);
    } else if (fn === OPS.restore) {
      ctm = ctmStack.pop() ?? [1, 0, 0, 1, 0, 0];
      fillRgb = colorStack.pop() ?? null;
    } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
      ctm = multiplyMatrix(ctm, [
        Number(args[0]),
        Number(args[1]),
        Number(args[2]),
        Number(args[3]),
        Number(args[4]),
        Number(args[5]),
      ]);
    } else if (fn === OPS.setFillRGBColor && args) {
      const c = args as Record<number, number>;
      if (c[0] !== undefined && c[1] !== undefined && c[2] !== undefined) {
        fillRgb = [Number(c[0]), Number(c[1]), Number(c[2])];
      }
    } else if (fn === OPS.setFillGray || fn === OPS.setFillCMYKColor) {
      fillRgb = null;
    } else if (fn === OPS.constructPath && Array.isArray(args)) {
      const minMax = args[2] as ArrayLike<number> | undefined;
      if (minMax && minMax.length >= 4) {
        pendingBounds = [
          Number(minMax[0]),
          Number(minMax[2]),
          Number(minMax[1]),
          Number(minMax[3]),
        ];
      } else {
        const coords = args[1] as ArrayLike<number> | undefined;
        if (coords && coords.length >= 4) {
          const xs: number[] = [];
          const ys: number[] = [];
          for (let k = 0; k + 1 < coords.length; k += 2) {
            xs.push(Number(coords[k]));
            ys.push(Number(coords[k + 1]));
          }
          pendingBounds = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
        } else {
          pendingBounds = null;
        }
      }
    } else if (
      fn === OPS.fill ||
      fn === OPS.eoFill ||
      fn === OPS.fillStroke ||
      fn === OPS.eoFillStroke
    ) {
      if (fillRgb && pendingBounds) {
        const kind = classifyHighlightRgb(fillRgb[0], fillRgb[1], fillRgb[2]);
        if (kind) {
          const [lx0, ly0, lx1, ly1] = pendingBounds;
          const p1 = applyMatrix(ctm, lx0, ly0);
          const p2 = applyMatrix(ctm, lx1, ly0);
          const p3 = applyMatrix(ctm, lx0, ly1);
          const p4 = applyMatrix(ctm, lx1, ly1);
          const minX = Math.min(p1[0], p2[0], p3[0], p4[0]);
          const maxX = Math.max(p1[0], p2[0], p3[0], p4[0]);
          const minYPdf = Math.min(p1[1], p2[1], p3[1], p4[1]);
          const maxYPdf = Math.max(p1[1], p2[1], p3[1], p4[1]);
          const width = maxX - minX;
          const height = maxYPdf - minYPdf;

          // Genotype highlight pills across all 3 formats are compact (~18-26pt wide, ~12-16pt tall).
          // Filtering to 11..52pt wide excludes wide table cell backgrounds (65-87pt) and callout badges (117pt).
          if (width >= 11 && width <= 52 && height >= 7 && height <= 28) {
            boxes.push({
              kind,
              x0: minX,
              x1: maxX,
              y0Viewport: pageHeight - maxYPdf,
              y1Viewport: pageHeight - minYPdf,
            });
          }
        }
      }
      pendingBounds = null;
    } else if (fn === OPS.stroke || fn === OPS.endPath) {
      pendingBounds = null;
    }
  }

  return boxes;
}

function isPrintMarginNoise(
  text: string,
  yViewport: number,
  pageHeight: number,
  fontSize: number
): boolean {
  const t = text.trim();
  if (!t) return true;
  if (yViewport < 27 || yViewport > pageHeight - 28) {
    if (
      fontSize <= 8.6 ||
      t.includes('geneticlifehacks.com') ||
      /Genotype Summary Report|Cheat Sheet|All Summary Reports/i.test(t) ||
      /^\d+\s*\/\s*\d+$/.test(t) ||
      /^\d{1,2}\/\d{1,2}\/\d{2,4},\s*\d{1,2}:\d{2}\s*(AM|PM)?$/i.test(t)
    ) {
      return true;
    }
  }
  return false;
}

interface AssembledLine {
  text: string;
  x0: number;
  x1: number;
  yTopViewport: number;
  yCenterViewport: number;
  yTopPdf: number;
  fontSize: number;
}

function buildLinesAndTokens(
  rawItems: Array<{
    str?: string;
    transform?: number[];
    width?: number;
    height?: number;
  }>,
  pageHeight: number
): { lines: AssembledLine[]; tokens: PageToken[] } {
  const rawSegments: PageToken[] = [];

  for (const item of rawItems) {
    if (!item.str || !item.transform) continue;
    const rawStr = item.str;
    if (!rawStr.trim()) continue;

    const tx = Number(item.transform[4]);
    const ty = Number(item.transform[5]);
    const fontSize =
      Number(item.height) > 0
        ? Number(item.height)
        : Math.hypot(Number(item.transform[0]), Number(item.transform[1])) || 9;
    const totalWidth = Math.max(Number(item.width) || 0, rawStr.length * fontSize * 0.45);
    const yBaselineViewport = pageHeight - ty;
    const yTopViewport = yBaselineViewport - fontSize * 0.85;
    const yCenterViewport = yBaselineViewport - fontSize * 0.35;

    if (isPrintMarginNoise(rawStr, yCenterViewport, pageHeight, fontSize)) {
      continue;
    }

    rawSegments.push({
      text: rawStr,
      x0: tx,
      x1: tx + totalWidth,
      xc: tx + totalWidth / 2,
      yTopViewport,
      yCenterViewport,
      yTopPdf: ty + fontSize * 0.85,
      fontSize,
    });
  }

  // Sort top-to-bottom, then left-to-right
  rawSegments.sort((a, b) => {
    if (Math.abs(a.yCenterViewport - b.yCenterViewport) > 2.5) {
      return a.yCenterViewport - b.yCenterViewport;
    }
    return a.x0 - b.x0;
  });

  // Group into horizontal lines when horizontally adjacent (gap <= 12pt).
  // Normal word spacing is ~2-6pt; keeping gap <= 12pt prevents adjacent table columns
  // (like "Effect Allele" at x=267..324 and "What it means..." at x=342.9, gap=18.9pt)
  // or far-right badges ("You carry 4 of 5", "Back to contents") from merging!
  const lines: AssembledLine[] = [];
  for (const seg of rawSegments) {
    const last = lines[lines.length - 1];
    const gap = last ? seg.x0 - last.x1 : Infinity;
    if (
      last &&
      Math.abs(seg.yCenterViewport - last.yCenterViewport) <= 2.8 &&
      Math.abs(seg.fontSize - last.fontSize) <= 2.5 &&
      gap <= 12
    ) {
      const joiner = gap > 1.5 && !last.text.endsWith(' ') && !seg.text.startsWith(' ') ? ' ' : '';
      last.text = `${last.text}${joiner}${seg.text}`.trim();
      last.x0 = Math.min(last.x0, seg.x0);
      last.x1 = Math.max(last.x1, seg.x1);
    } else {
      lines.push({
        text: seg.text.trim(),
        x0: seg.x0,
        x1: seg.x1,
        yTopViewport: seg.yTopViewport,
        yCenterViewport: seg.yCenterViewport,
        yTopPdf: seg.yTopPdf,
        fontSize: seg.fontSize,
      });
    }
  }

  // Split multi-word segments in the left/middle columns (x0 < 340) into individual word tokens
  // so merged runs like "SLC23A2 rs6133175" or "· 21%" cleanly separate into individual tokens.
  const tokens: PageToken[] = [];
  for (const seg of rawSegments) {
    if (seg.x0 < 340 && /\s/.test(seg.text.trim())) {
      const str = seg.text;
      const totalLen = Math.max(1, str.length);
      const segW = seg.x1 - seg.x0;
      const regex = /\S+/g;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(str)) !== null) {
        const word = match[0];
        const startRatio = match.index / totalLen;
        const endRatio = (match.index + word.length) / totalLen;
        const wx0 = seg.x0 + segW * startRatio;
        const wx1 = seg.x0 + segW * endRatio;
        tokens.push({
          text: word,
          x0: wx0,
          x1: wx1,
          xc: (wx0 + wx1) / 2,
          yTopViewport: seg.yTopViewport,
          yCenterViewport: seg.yCenterViewport,
          yTopPdf: seg.yTopPdf,
          fontSize: seg.fontSize,
        });
      }
    } else {
      const trimmed = seg.text.trim();
      if (trimmed) {
        tokens.push({
          ...seg,
          text: trimmed,
        });
      }
    }
  }

  return { lines, tokens };
}

function isTableHeaderLine(text: string): boolean {
  return (
    /Notes\s+About\s+Effect\s+Allele/i.test(text) ||
    /What\s+it\s+means\s+for\s+your\s+result/i.test(text)
  );
}

function calibrateColumnsFromHeader(
  tokens: PageToken[],
  lines: AssembledLine[],
  headerYCenter: number,
  fallback: TableColumnCalibration
): TableColumnCalibration {
  const band = tokens.filter((t) => Math.abs(t.yCenterViewport - headerYCenter) <= 20);
  const bandLines = lines.filter((l) => Math.abs(l.yCenterViewport - headerYCenter) <= 20);

  const geneTok = band.find((t) => /^Gene$/i.test(t.text));
  const rsTok = band.find((t) => /^RS$/i.test(t.text) || /^RS\s*ID$/i.test(t.text));
  const genoTok = band.find((t) => /^Genotype$/i.test(t.text));

  if (!geneTok || !genoTok) {
    return fallback;
  }

  // Detect 5-column Cheat Sheet layout ("Effect Allele (Freq %)" + "What it means for your result")
  // vs 6-column All-Topics layout ("Effect Allele" + "Effect Allele Frequency" + "Notes About Effect Allele")
  const isMergedFiveCol =
    bandLines.some((l) => /What\s+it\s+means\s+for\s+your\s+result/i.test(l.text)) ||
    band.some((t) => /^\(?Freq/i.test(t.text));

  if (isMergedFiveCol) {
    const whatLine = bandLines.find(
      (l) => /What\s+it\s+means\s+for\s+your\s+result/i.test(l.text) && l.x0 > 315
    );
    const rsLeft = rsTok ? rsTok.x0 : 104;
    const genoLeft = genoTok.x0;
    const genoRight = genoTok.x1;
    const notesLeft = whatLine ? whatLine.x0 : 342;

    return {
      mergedEffectAndFreq: true,
      geneMaxX: Math.max(92, rsLeft - 5),
      rsIdMinX: rsLeft - 8,
      rsIdMaxX: (rsLeft + 48 + genoLeft) / 2,
      genoMinX: genoLeft - 14,
      genoMaxX: genoRight + 14,
      effectMinX: genoRight + 14,
      effectMaxX: notesLeft - 5,
      freqMinX: genoRight + 14,
      freqMaxX: notesLeft - 5,
      notesMinX: notesLeft - 6,
    };
  }

  // 6-column All-Topics layout
  const freqTok = band.find((t) => /^Frequency$/i.test(t.text));
  const notesTok = band.find((t) => /^Notes/i.test(t.text) && t.x0 > 260);
  const effectAlleleTok = band.find(
    (t) => /^Allele$/i.test(t.text) && t.xc > 195 && t.xc < 252
  );

  const rsCenter = rsTok ? rsTok.xc + 5 : 116;
  const genoCenter = genoTok.xc;
  const effectCenter = effectAlleleTok ? effectAlleleTok.xc : 222;
  const freqCenter = freqTok ? freqTok.xc : 274;
  const notesLeft = notesTok ? Math.min(306, notesTok.x0 - 55) : 300;

  const geneToRsMid = (geneTok.x1 + (rsTok ? rsTok.x0 : 95)) / 2;
  const rsToGenoMid = (rsCenter + 18 + (genoTok.x0 - 4)) / 2;
  const genoToEffMid = (genoCenter + effectCenter) / 2;
  const effToFreqMid = (effectCenter + freqCenter) / 2;

  return {
    mergedEffectAndFreq: false,
    geneMaxX: Math.max(84, Math.min(98, geneToRsMid + 4)),
    rsIdMinX: Math.max(80, geneToRsMid - 6),
    rsIdMaxX: Math.max(145, rsToGenoMid),
    genoMinX: rsToGenoMid - 2,
    genoMaxX: genoToEffMid,
    effectMinX: genoToEffMid,
    effectMaxX: effToFreqMid,
    freqMinX: effToFreqMid,
    freqMaxX: notesLeft,
    notesMinX: notesLeft,
  };
}

function isSnpIdToken(text: string): boolean {
  return /^(rs\d+|i\d{4,}|chr\w+:\d+)$/i.test(text.trim());
}

function parseMergedEffectAndFreq(tokens: PageToken[]): {
  effectAllele: string;
  effectAlleleFrequency: string;
} {
  if (tokens.length === 0) {
    return { effectAllele: '', effectAlleleFrequency: '' };
  }
  const combined = tokens
    .sort((a, b) => a.x0 - b.x0)
    .map((t) => t.text)
    .join(' ')
    .trim();

  // Typical format in Cheat Sheet / Expanded Cheat Sheet: "T · 21%" or "D · 0.00%"
  const dotParts = combined.split(/[·•]/).map((s) => s.trim()).filter(Boolean);
  if (dotParts.length >= 2) {
    return {
      effectAllele: dotParts[0],
      effectAlleleFrequency: dotParts.slice(1).join(' '),
    };
  }

  const spaceParts = combined.split(/\s+/).filter(Boolean);
  if (spaceParts.length >= 2 && /^[ACGTDI]+$/i.test(spaceParts[0])) {
    return {
      effectAllele: spaceParts[0],
      effectAlleleFrequency: spaceParts.slice(1).join(' ').replace(/^[·•]\s*/, ''),
    };
  }

  if (/^[ACGTDI]+$/i.test(combined)) {
    return { effectAllele: combined, effectAlleleFrequency: '' };
  }

  return { effectAllele: '', effectAlleleFrequency: combined.replace(/^[·•]\s*/, '') };
}

function cleanArticleTitle(rawLineText: string): string {
  return rawLineText
    .replace(/^Article:\s*/i, '')
    .replace(/\s+You\s+carry\s+\d+\s+of\s+\d+\s*$/i, '')
    .trim();
}

/**
 * Detects Broad Topic headers across all 3 Genetic Lifehacks PDF formats purely from content structure:
 * - Format A: "Topic: Nutrients – Vitamins and Minerals"
 * - Format B: "<Category> Summary Report" (e.g., "Vitamins Summary Report", excluding "Topic Summary Report")
 * - Format C: Large section title (fontSize >= 14, x0 < 50) paired with "Back to contents" or matching a TOC topic
 */
function detectTopicHeading(
  line: AssembledLine,
  allPageLines: AssembledLine[],
  knownTocTopicsLower: Set<string>,
  isTocPage: boolean
): string | null {
  if (isTocPage) return null;
  const txt = line.text.trim();

  // Format A explicit "Topic: ..." banner
  const explicitMatch = txt.match(/^Topic:\s*(.+)$/i);
  if (explicitMatch && explicitMatch[1].trim()) {
    return explicitMatch[1].trim();
  }

  // Format B "<Category> Summary Report" sub-report header at left margin
  if (line.x0 < 50 && line.fontSize >= 9 && line.fontSize <= 14.5) {
    const subReportMatch = txt.match(/^(.+?)\s+Summary\s+Report$/i);
    if (subReportMatch) {
      const prefix = subReportMatch[1].trim();
      if (
        prefix &&
        !/^(Topic|Genotype|Cheat\s+Sheet|This\s+Cheat\s+Sheet|All)$/i.test(prefix)
      ) {
        return prefix;
      }
    }
  }

  // Format C large Topic section heading ("Heart Health", "Vitamins and Nutrients", etc.)
  if (
    line.x0 < 50 &&
    line.fontSize >= 14 &&
    !/^(Cheat\s+Sheet|Contents|Genetic\s+Lifehacks|Summary\s+Report)/i.test(txt) &&
    !/^Article:/i.test(txt)
  ) {
    const hasBackToContents = allPageLines.some(
      (other) =>
        other !== line &&
        /Back\s+to\s+contents/i.test(other.text) &&
        Math.abs(other.yCenterViewport - line.yCenterViewport) <= 10
    );
    if (hasBackToContents || knownTocTopicsLower.has(txt.toLowerCase())) {
      return txt.replace(/\s*Back\s+to\s+contents\s*$/i, '').trim();
    }
  }

  return null;
}

export interface ParsePdfOptions {
  /**
   * Used strictly as a display label on ParsedReport; NEVER used to detect or branch on PDF format.
   */
  fileName?: string;
  onProgress?: (currentPage: number, totalPages: number) => void;
}

export async function parseGeneticReportPdf(
  pdfBytes: Uint8Array,
  options: ParsePdfOptions = {}
): Promise<ParsedReport> {
  const displayFileName = options.fileName ?? 'Genotype-Summary-Report.pdf';
  const pdfjs = getPdfJs();
  const doc = await openPdfDocument(pdfBytes);
  const totalPages = doc.numPages;

  let clientLabel: string | undefined;
  let reportDateLabel: string | undefined;
  let totalHighlightPillsDetected = 0;

  const topics: TopicRollup[] = [];
  const articles: ArticleSection[] = [];
  const knownTocTopicsLower = new Set<string>();

  let currentTopic: TopicRollup | null = null;
  let currentArticle: ArticleSection | null = null;
  let activeColumns: TableColumnCalibration = { ...DEFAULT_COLUMNS };
  let seenFirstTopic = false;
  // Guards against stray rs... tokens in intro callouts ("Your flagged variants") or OVERVIEW prose:
  // SNP rows are only collected after a table column header is active for the current Article!
  let tableReadyForRows = false;

  const ensureFallbackTopic = (pageNumber: number, pageHeight: number): TopicRollup => {
    if (!currentTopic) {
      currentTopic = {
        id: `topic-${topics.length + 1}`,
        orderIndex: topics.length,
        title: 'General Topics',
        rawHeading: 'Topic: General Topics',
        startPage: pageNumber,
        endPage: pageNumber,
        headingYTopPdf: pageHeight - 36,
        headingYTopViewport: 36,
        pageHeight,
        articleCount: 0,
        articles: [],
        rows: [],
        counts: computeSectionCounts([]),
      };
      topics.push(currentTopic);
    }
    return currentTopic;
  };

  for (let pageNo = 1; pageNo <= totalPages; pageNo++) {
    options.onProgress?.(pageNo, totalPages);

    const page = await doc.getPage(pageNo);
    const viewport = page.getViewport({ scale: 1.0 });
    const pageHeight = viewport.height;

    const [textContent, opList, annotations] = await Promise.all([
      page.getTextContent(),
      page.getOperatorList(),
      page.getAnnotations().catch(() => []),
    ]);

    const { lines, tokens } = buildLinesAndTokens(
      textContent.items as Array<{
        str?: string;
        transform?: number[];
        width?: number;
        height?: number;
      }>,
      pageHeight
    );

    // Extract "Created for: ..." or "Report generated ..." metadata on early pages
    if (pageNo <= 2) {
      for (const l of lines) {
        if (!clientLabel) {
          const cm = l.text.match(/^Created\s+for:\s*(.+)$/i);
          if (cm && cm[1].trim()) {
            clientLabel = cm[1].trim();
          }
        }
        if (!reportDateLabel) {
          const dm = l.text.match(/^Report\s+generated\s+(.+)$/i);
          if (dm && dm[1].trim()) {
            reportDateLabel = dm[1].trim();
          }
        }
      }
      if (pageNo === 1 && !reportDateLabel) {
        for (const raw of textContent.items as Array<{ str?: string }>) {
          const s = raw.str?.trim() ?? '';
          if (/^\d{1,2}\/\d{1,2}\/\d{2,4},\s*\d{1,2}:\d{2}/.test(s)) {
            reportDateLabel = s;
            break;
          }
        }
      }
    }

    // Detect Table of Contents page in Expanded Cheat Sheet (e.g., "Contents" + "(34 articles)")
    const hasContentsHeading = lines.some(
      (l) => /^Contents$/i.test(l.text) && l.fontSize >= 13
    );
    const tocArticleCountLines = lines.filter((l) => /^\(\d+\s+articles?\)/i.test(l.text));
    const isTocPage = hasContentsHeading && tocArticleCountLines.length >= 2;

    if (isTocPage) {
      for (const l of lines) {
        // Match numbered TOC entries like "1. Heart Health" or "Heart Health" next to "(34 articles)"
        const m = l.text.match(/^(?:\d+\.\s*)?([A-Za-z][^()]+?)(?:\s*\(\d+\s+articles?\).*)?$/);
        if (
          m &&
          l.fontSize >= 10.5 &&
          l.fontSize <= 12.5 &&
          tocArticleCountLines.some((c) => Math.abs(c.yCenterViewport - l.yCenterViewport) <= 4)
        ) {
          knownTocTopicsLower.add(m[1].trim().toLowerCase());
        }
      }
      // TOC pages have no SNP data tables (and may have legend colour swatches we shouldn't count)
      continue;
    }

    const highlightBoxes = extractHighlightBoxes(
      opList.fnArray,
      opList.argsArray as unknown[][],
      pageHeight,
      pdfjs.OPS as unknown as Record<string, number>
    );

    const hasOverviewGuideBanner = lines.some((l) =>
      /Summary Report Overview and Guide|What does\s*this\s*report\s*show\?/i.test(l.text)
    );

    type PageEvent =
      | { kind: 'TOPIC'; y: number; line: AssembledLine; topicTitle: string }
      | { kind: 'ARTICLE'; y: number; line: AssembledLine }
      | { kind: 'TABLE_HEADER'; y: number; line: AssembledLine }
      | { kind: 'SNP_ROW'; y: number; rsToken: PageToken };

    const events: PageEvent[] = [];

    for (const l of lines) {
      const detectedTopic = detectTopicHeading(l, lines, knownTocTopicsLower, isTocPage);
      if (detectedTopic) {
        events.push({
          kind: 'TOPIC',
          y: l.yCenterViewport,
          line: l,
          topicTitle: detectedTopic,
        });
      } else if (/^Article:\s*(.+)/i.test(l.text)) {
        events.push({ kind: 'ARTICLE', y: l.yCenterViewport, line: l });
      } else if (isTableHeaderLine(l.text)) {
        events.push({ kind: 'TABLE_HEADER', y: l.yCenterViewport, line: l });
      }
    }

    // Calibrate column ranges along Y before scanning RS ID tokens
    const headerCalibrationStops: Array<{ y: number; cols: TableColumnCalibration }> = [];
    for (const ev of events) {
      if (ev.kind === 'TABLE_HEADER') {
        activeColumns = calibrateColumnsFromHeader(tokens, lines, ev.y, activeColumns);
        headerCalibrationStops.push({ y: ev.y, cols: { ...activeColumns } });
      }
    }

    const colsAtY = (y: number): TableColumnCalibration => {
      let chosen = activeColumns;
      for (const stop of headerCalibrationStops) {
        if (stop.y <= y + 5) {
          chosen = stop.cols;
        }
      }
      return chosen;
    };

    for (const tok of tokens) {
      const cols = colsAtY(tok.yCenterViewport);
      if (
        tok.x0 >= cols.rsIdMinX - 8 &&
        tok.xc <= cols.rsIdMaxX + 8 &&
        isSnpIdToken(tok.text)
      ) {
        events.push({ kind: 'SNP_ROW', y: tok.yCenterViewport, rsToken: tok });
      }
    }

    events.sort((a, b) => a.y - b.y);

    // Precompute external URI link annotations in viewport coordinates for matching Article URLs
    const linkAnnots = (annotations as Array<{ url?: string; rect?: number[] }>)
      .filter((a) => typeof a.url === 'string' && Array.isArray(a.rect) && a.rect.length >= 4)
      .map((a) => {
        const rect = a.rect as number[];
        const minYPdf = Math.min(rect[1], rect[3]);
        const maxYPdf = Math.max(rect[1], rect[3]);
        return {
          url: a.url as string,
          y0Viewport: pageHeight - maxYPdf,
          y1Viewport: pageHeight - minYPdf,
        };
      });

    let idx = 0;
    while (idx < events.length) {
      const ev = events[idx];

      if (ev.kind === 'TOPIC') {
        seenFirstTopic = true;
        tableReadyForRows = false;
        currentArticle = null;
        currentTopic = {
          id: `topic-${topics.length + 1}`,
          orderIndex: topics.length,
          title: ev.topicTitle,
          rawHeading: ev.line.text,
          startPage: pageNo,
          endPage: pageNo,
          headingYTopPdf: Math.min(pageHeight, ev.line.yTopPdf + 12),
          headingYTopViewport: Math.max(0, ev.line.yTopViewport - 8),
          pageHeight,
          articleCount: 0,
          articles: [],
          rows: [],
          counts: computeSectionCounts([]),
        };
        topics.push(currentTopic);
        idx++;
        continue;
      }

      // Skip illustrative example elements inside Page 1's Overview Guide prior to first Topic banner
      if (hasOverviewGuideBanner && !seenFirstTopic) {
        idx++;
        continue;
      }

      if (ev.kind === 'ARTICLE') {
        const topic = ensureFallbackTopic(pageNo, pageHeight);
        topic.endPage = Math.max(topic.endPage, pageNo);
        const cleanTitle = cleanArticleTitle(ev.line.text);
        const matchingAnnot = linkAnnots.find(
          (a) =>
            ev.line.yCenterViewport >= a.y0Viewport - 6 &&
            ev.line.yCenterViewport <= a.y1Viewport + 6 &&
            a.url !== 'https://www.geneticlifehacks.com/'
        );

        // Require the Article's table header before accepting SNP rows (skips OVERVIEW/LIFEHACKS prose)
        tableReadyForRows = false;
        currentArticle = {
          id: `article-${articles.length + 1}`,
          orderIndex: articles.length,
          title: cleanTitle || ev.line.text,
          rawHeading: ev.line.text,
          topicId: topic.id,
          topicTitle: topic.title,
          startPage: pageNo,
          endPage: pageNo,
          headingYTopPdf: Math.min(pageHeight, ev.line.yTopPdf + 10),
          headingYTopViewport: Math.max(0, ev.line.yTopViewport - 6),
          pageHeight,
          externalUrl: matchingAnnot?.url,
          rows: [],
          counts: computeSectionCounts([]),
        };
        articles.push(currentArticle);
        topic.articles.push(currentArticle);
        topic.articleCount = topic.articles.length;
        idx++;
        continue;
      }

      if (ev.kind === 'TABLE_HEADER') {
        tableReadyForRows = true;
        idx++;
        continue;
      }

      if (ev.kind === 'SNP_ROW') {
        // Ignore stray rs... mentions (e.g., "Your flagged variants: PNPO · rs17679445 · AG" or OVERVIEW prose)
        // when no table column header is active yet!
        if (!tableReadyForRows) {
          idx++;
          continue;
        }

        const prevEventY = idx > 0 ? events[idx - 1].y : 28;
        const prevWasHeader = idx > 0 && events[idx - 1].kind === 'TABLE_HEADER';
        const blockTopBound = prevWasHeader ? prevEventY + 14 : Math.max(28, prevEventY + 8);

        const rowGroup: Array<{ y: number; rsToken: PageToken }> = [];
        while (idx < events.length && events[idx].kind === 'SNP_ROW') {
          const rEv = events[idx] as { kind: 'SNP_ROW'; y: number; rsToken: PageToken };
          if (
            rowGroup.length > 0 &&
            Math.abs(rowGroup[rowGroup.length - 1].y - rEv.y) < 3 &&
            rowGroup[rowGroup.length - 1].rsToken.text === rEv.rsToken.text
          ) {
            idx++;
            continue;
          }
          rowGroup.push(rEv);
          idx++;
        }

        const nextStructuralY = idx < events.length ? events[idx].y - 10 : pageHeight - 28;

        if (!currentArticle) {
          const topic = ensureFallbackTopic(pageNo, pageHeight);
          currentArticle = {
            id: `article-${articles.length + 1}`,
            orderIndex: articles.length,
            title: 'Continued Section',
            rawHeading: 'Article: Continued Section',
            topicId: topic.id,
            topicTitle: topic.title,
            startPage: pageNo,
            endPage: pageNo,
            headingYTopPdf: pageHeight - 36,
            headingYTopViewport: 36,
            pageHeight,
            rows: [],
            counts: computeSectionCounts([]),
          };
          articles.push(currentArticle);
          topic.articles.push(currentArticle);
          topic.articleCount = topic.articles.length;
        }

        currentArticle.endPage = Math.max(currentArticle.endPage, pageNo);
        if (currentTopic) {
          currentTopic.endPage = Math.max(currentTopic.endPage, pageNo);
        }

        for (let rIdx = 0; rIdx < rowGroup.length; rIdx++) {
          const { y: rowY, rsToken } = rowGroup[rIdx];
          const cols = colsAtY(rowY);

          const bandTop = cols.mergedEffectAndFreq
            ? Math.max(blockTopBound, rowY - 9)
            : rIdx === 0
              ? Math.max(blockTopBound, rowY - 18)
              : (rowGroup[rIdx - 1].y + rowY) / 2;
          const bandBottom = cols.mergedEffectAndFreq
            ? rIdx === rowGroup.length - 1
              ? Math.min(nextStructuralY, rowY + 90)
              : rowGroup[rIdx + 1].y - 9
            : rIdx === rowGroup.length - 1
              ? Math.min(nextStructuralY, rowY + 42)
              : (rowY + rowGroup[rIdx + 1].y) / 2;

          const rowTokens = tokens.filter(
            (t) =>
              t.yCenterViewport >= bandTop &&
              t.yCenterViewport < bandBottom &&
              t !== rsToken
          );

          const geneParts = rowTokens
            .filter((t) => t.x0 < cols.geneMaxX && t.xc < cols.rsIdMinX + 4)
            .map((t) => t.text);

          const genoCandidates = rowTokens.filter(
            (t) =>
              t.xc >= cols.genoMinX &&
              t.xc <= cols.genoMaxX &&
              Math.abs(t.yCenterViewport - rowY) <= 8
          );

          let effectAllele = '';
          let effectAlleleFrequency = '';

          if (cols.mergedEffectAndFreq) {
            const mergedCands = rowTokens.filter(
              (t) =>
                t.xc > cols.effectMinX &&
                t.xc <= cols.effectMaxX &&
                Math.abs(t.yCenterViewport - rowY) <= 8
            );
            const parsedMerged = parseMergedEffectAndFreq(mergedCands);
            effectAllele = parsedMerged.effectAllele;
            effectAlleleFrequency = parsedMerged.effectAlleleFrequency;
          } else {
            const effCandidates = rowTokens.filter(
              (t) =>
                t.xc > cols.effectMinX &&
                t.xc <= cols.effectMaxX &&
                Math.abs(t.yCenterViewport - rowY) <= 8
            );
            const freqCandidates = rowTokens.filter(
              (t) =>
                t.xc > cols.freqMinX &&
                t.xc < cols.freqMaxX &&
                Math.abs(t.yCenterViewport - rowY) <= 8
            );
            effectAllele = effCandidates.map((t) => t.text).join('').trim();
            effectAlleleFrequency = freqCandidates.map((t) => t.text).join('').trim();
          }

          const noteLines = lines
            .filter(
              (l) =>
                l.x0 >= cols.notesMinX - 8 &&
                l.yCenterViewport >= bandTop &&
                l.yCenterViewport < bandBottom &&
                !isTableHeaderLine(l.text)
            )
            .map((l) => l.text.trim());

          const yourGenotype = genoCandidates.map((t) => t.text).join('').trim() || '--';

          // Pick the last-painted (topmost/innermost) pill overlapping this row's Genotype cell
          const overlappingPills = highlightBoxes.filter(
            (b) =>
              rowY >= b.y0Viewport - 3 &&
              rowY <= b.y1Viewport + 3 &&
              b.x1 >= cols.genoMinX - 10 &&
              b.x0 <= cols.genoMaxX + 10
          );
          const matchedPill =
            overlappingPills.length > 0
              ? overlappingPills[overlappingPills.length - 1]
              : undefined;

          if (matchedPill) {
            totalHighlightPillsDetected++;
          }

          const highlightColor: HighlightColorKind = matchedPill ? matchedPill.kind : 'NONE';
          const alleleMatchCount = countEffectAlleleCopies(yourGenotype, effectAllele);

          const row: SnpRow = {
            id: `${currentArticle.id}-row-${currentArticle.rows.length + 1}`,
            pageNumber: pageNo,
            yTopPdf: rsToken.yTopPdf,
            yTopViewport: rsToken.yTopViewport,
            gene: geneParts.join(' ').trim(),
            rsId: rsToken.text.trim(),
            yourGenotype,
            effectAllele,
            effectAlleleFrequency,
            notes: noteLines.join(' ').replace(/\s+/g, ' ').trim(),
            highlightColor,
            alleleMatchCount,
            status: 'WILD',
          };

          currentArticle.rows.push(row);
          if (currentTopic) {
            currentTopic.rows.push(row);
          }
        }
      }
    }
  }

  // Determine whether the PDF included background highlight graphics on matched rows
  const allRows = articles.flatMap((a) => a.rows);
  const anyAlleleMatchesExist = allRows.some(
    (r) => r.alleleMatchCount !== null && r.alleleMatchCount > 0
  );
  const usedColorGroundTruth =
    totalHighlightPillsDetected > 0 || !anyAlleleMatchesExist;

  const warnings: string[] = [];
  if (!usedColorGroundTruth && allRows.length > 0) {
    warnings.push(
      'This PDF appears to have been saved without background highlight colors. Genotypes were classified by comparing Your Genotype against the Effect Allele, which cannot distinguish green protective variants from yellow/orange risk variants. For maximum accuracy, enable "Background graphics" when printing your report to PDF.'
    );
  }

  for (const row of allRows) {
    if (isUncalledGenotype(row.yourGenotype)) {
      row.status = 'UNCALLED';
    } else if (usedColorGroundTruth) {
      if (row.highlightColor === 'ORANGE') {
        row.status = 'HOMOZYGOUS_RISK';
      } else if (row.highlightColor === 'YELLOW') {
        row.status = 'HETEROZYGOUS_RISK';
      } else if (row.highlightColor === 'GREEN') {
        row.status = 'PROTECTIVE';
      } else {
        row.status = 'WILD';
      }
    } else {
      if (row.alleleMatchCount === 2) {
        row.status = 'HOMOZYGOUS_RISK';
      } else if (row.alleleMatchCount === 1) {
        row.status = 'HETEROZYGOUS_RISK';
      } else {
        row.status = 'WILD';
      }
    }
  }

  const nonEmptyArticles = articles.filter((a) => a.rows.length > 0);
  nonEmptyArticles.forEach((a, i) => {
    a.orderIndex = i;
    a.counts = computeSectionCounts(a.rows);
  });

  const nonEmptyTopics = topics
    .map((t) => {
      t.articles = t.articles.filter((a) => a.rows.length > 0);
      t.articleCount = t.articles.length;
      t.rows = t.articles.flatMap((a) => a.rows);
      t.counts = computeSectionCounts(t.rows);
      return t;
    })
    .filter((t) => t.rows.length > 0);

  nonEmptyTopics.forEach((t, i) => {
    t.orderIndex = i;
  });

  const overallCounts = computeSectionCounts(nonEmptyArticles.flatMap((a) => a.rows));

  await doc.destroy();

  return {
    fileName: displayFileName,
    fileByteLength: pdfBytes.byteLength,
    reportFingerprint: computeFastFingerprint(pdfBytes),
    clientLabel,
    reportDateLabel,
    totalPages,
    usedColorGroundTruth,
    warnings,
    topics: nonEmptyTopics,
    articles: nonEmptyArticles,
    overallCounts,
  };
}
