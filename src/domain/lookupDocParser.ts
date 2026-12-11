/**
 * Parser for Methylation / Functional Genetics SNP Lookup Sheets from:
 *   1. Google Docs live `.docx` export (`word/document.xml`)
 *   2. Google Docs REST API v1 JSON (`documents.get`)
 *   3. GitHub-Flavored Markdown snapshot (`fallbackLookupSnapshot.ts`)
 */

import {
  AlleleToken,
  LookupPathwaySection,
  LookupSheetTemplate,
  LookupSourceKind,
  LookupTemplateRow,
} from './lookupTypes';
import { extractZipEntryText } from './zipUtils';

export interface ParseLookupMeta {
  docId: string;
  sourceUrl: string;
  sourceKind: LookupSourceKind;
  fetchedAtIso?: string;
  statusNotice?: string;
}

interface DocParagraphBlock {
  kind: 'paragraph';
  style: 'TITLE' | 'HEADING_1' | 'HEADING_2' | 'NORMAL';
  isListItem: boolean;
  headingId?: string;
  text: string;
}

interface DocTableBlock {
  kind: 'table';
  rows: string[][];
}

type DocBlock = DocParagraphBlock | DocTableBlock;

function decodeXmlEntities(raw: string): string {
  return raw.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_m, ent: string) => {
    switch (ent) {
      case 'amp':
        return '&';
      case 'lt':
        return '<';
      case 'gt':
        return '>';
      case 'quot':
        return '"';
      case 'apos':
        return "'";
      default: {
        if (ent.startsWith('#x') || ent.startsWith('#X')) {
          const code = parseInt(ent.slice(2), 16);
          return Number.isNaN(code) ? _m : String.fromCodePoint(code);
        }
        if (ent.startsWith('#')) {
          const code = parseInt(ent.slice(1), 10);
          return Number.isNaN(code) ? _m : String.fromCodePoint(code);
        }
        return _m;
      }
    }
  });
}

function normalizeWhitespace(input: string): string {
  return input
    .replace(/\u00A0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, ' ')
    .trim();
}

function classifyWordStyle(rawStyle: string | null): DocParagraphBlock['style'] {
  if (!rawStyle) return 'NORMAL';
  const s = rawStyle.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (s === 'title') return 'TITLE';
  if (s === 'heading1' || s === 'h1' || s === '1') return 'HEADING_1';
  if (s === 'heading2' || s === 'h2' || s === '2' || s === 'heading3' || s === 'h3') {
    return 'HEADING_2';
  }
  return 'NORMAL';
}

/**
 * Stack-based WordprocessingML (`word/document.xml`) block extractor.
 * Safely handles arbitrary runs, tabs, line breaks, and nested cell paragraphs.
 */
export function extractBlocksFromWordXml(xml: string): DocBlock[] {
  const bodyStart = xml.indexOf('<w:body');
  const bodySlice = bodyStart >= 0 ? xml.slice(bodyStart) : xml;

  const blocks: DocBlock[] = [];

  let tableDepth = 0;
  let currentTableRows: string[][] | null = null;
  let currentRowCells: string[] | null = null;
  let currentCellParagraphs: string[] | null = null;

  let inParagraph = false;
  let paraStyle: string | null = null;
  let paraIsList = false;
  let paraChunks: string[] = [];

  let inTextNode = false;
  let textStartIdx = 0;

  const tagRegex = /<\/?([a-zA-Z0-9]+:[a-zA-Z0-9]+)([^>]*?)(\/?)>/g;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(bodySlice)) !== null) {
    const fullTag = match[0];
    const tagName = match[1];
    const attrs = match[2] || '';
    const isClosing = fullTag.charCodeAt(1) === 47; // '/'
    const isSelfClosing = match[3] === '/';

    if (inTextNode && isClosing && tagName === 'w:t') {
      const rawText = bodySlice.slice(textStartIdx, match.index);
      if (inParagraph) {
        paraChunks.push(decodeXmlEntities(rawText));
      }
      inTextNode = false;
      continue;
    }

    if (inTextNode) {
      continue;
    }

    if (!isClosing) {
      switch (tagName) {
        case 'w:tbl': {
          tableDepth++;
          if (tableDepth === 1) {
            currentTableRows = [];
          }
          break;
        }
        case 'w:tr': {
          if (tableDepth === 1) {
            currentRowCells = [];
          }
          break;
        }
        case 'w:tc': {
          if (tableDepth === 1) {
            currentCellParagraphs = [];
          }
          break;
        }
        case 'w:p': {
          if (!isSelfClosing && (tableDepth === 0 || tableDepth === 1)) {
            inParagraph = true;
            paraStyle = null;
            paraIsList = false;
            paraChunks = [];
          }
          break;
        }
        case 'w:pStyle': {
          if (inParagraph) {
            const valMatch = attrs.match(/w:val="([^"]+)"/);
            if (valMatch) {
              paraStyle = valMatch[1];
            }
          }
          break;
        }
        case 'w:numPr': {
          if (inParagraph) {
            paraIsList = true;
          }
          break;
        }
        case 'w:t': {
          if (!isSelfClosing && inParagraph) {
            inTextNode = true;
            textStartIdx = tagRegex.lastIndex;
          }
          break;
        }
        case 'w:tab': {
          if (inParagraph) {
            paraChunks.push(' ');
          }
          break;
        }
        case 'w:br':
        case 'w:cr': {
          if (inParagraph) {
            paraChunks.push(' ');
          }
          break;
        }
      }
    } else {
      switch (tagName) {
        case 'w:p': {
          if (inParagraph) {
            const text = normalizeWhitespace(paraChunks.join(''));
            if (tableDepth === 0) {
              if (text.length > 0) {
                blocks.push({
                  kind: 'paragraph',
                  style: classifyWordStyle(paraStyle),
                  isListItem: paraIsList,
                  text,
                });
              }
            } else if (tableDepth === 1 && currentCellParagraphs) {
              if (text.length > 0) {
                currentCellParagraphs.push(text);
              }
            }
            inParagraph = false;
          }
          break;
        }
        case 'w:tc': {
          if (tableDepth === 1 && currentRowCells && currentCellParagraphs) {
            currentRowCells.push(normalizeWhitespace(currentCellParagraphs.join(' ')));
            currentCellParagraphs = null;
          }
          break;
        }
        case 'w:tr': {
          if (tableDepth === 1 && currentTableRows && currentRowCells) {
            if (currentRowCells.some((c) => c.length > 0)) {
              currentTableRows.push(currentRowCells);
            }
            currentRowCells = null;
          }
          break;
        }
        case 'w:tbl': {
          if (tableDepth === 1 && currentTableRows) {
            if (currentTableRows.length > 0) {
              blocks.push({ kind: 'table', rows: currentTableRows });
            }
            currentTableRows = null;
          }
          tableDepth = Math.max(0, tableDepth - 1);
          break;
        }
      }
    }
  }

  return blocks;
}

function isPalindromicPair(a: AlleleToken, b: AlleleToken): boolean {
  return (
    (a === 'A' && b === 'T') ||
    (a === 'T' && b === 'A') ||
    (a === 'C' && b === 'G') ||
    (a === 'G' && b === 'C')
  );
}

function parseSingleBaseAllele(spec: string): AlleleToken | null {
  const cleaned = spec.trim();
  const baseMatch = cleaned.match(/^([ACGT])(?:\s*\(reference\))?$/i);
  if (baseMatch) {
    return baseMatch[1].toUpperCase() as AlleleToken;
  }
  if (/^reference$/i.test(cleaned)) {
    return 'DEL';
  }
  if (/^(dup|ins)$/i.test(cleaned)) {
    return 'INS';
  }
  return null;
}

function extractAllelePair(
  typicalSpec: string,
  riskSpec: string,
  genotypesDisplay: string
): [AlleleToken, AlleleToken] | null {
  // 1. Check "Study alleles X/Y"
  const studyBaseMatch = typicalSpec.match(/study\s+alleles\s+([ACGT])\s*\/\s*([ACGT])/i);
  if (studyBaseMatch) {
    const a = studyBaseMatch[1].toUpperCase() as AlleleToken;
    const b = studyBaseMatch[2].toUpperCase() as AlleleToken;
    if (a !== b) return [a, b];
  }

  // 2. Check "Study alleles ins/del"
  if (/ins\s*\/\s*del/i.test(typicalSpec) || /ins\s*\/\s*del/i.test(genotypesDisplay)) {
    return ['INS', 'DEL'];
  }
  if (/ref\/dup/i.test(genotypesDisplay) || /^dup$/i.test(riskSpec.trim())) {
    return ['DEL', 'INS'];
  }

  // 3. Check distinct single-base Typical + Risk alleles
  const typBase = parseSingleBaseAllele(typicalSpec);
  const riskBase = parseSingleBaseAllele(riskSpec);
  if (typBase && riskBase && typBase !== riskBase) {
    return [typBase, riskBase];
  }

  // 4. Extract distinct single-letter alleles from Genotypes column (e.g., "GG · GT · TT")
  // Critical for Reference-is-Risk SNPs where Typical = "G (reference)" and Risk = "G"!
  const genoTokens = genotypesDisplay.match(/\b([ACGT])([ACGT])\b/g) || [];
  const seen: AlleleToken[] = [];
  for (const tok of genoTokens) {
    for (const ch of [tok[0].toUpperCase(), tok[1].toUpperCase()] as AlleleToken[]) {
      if (!seen.includes(ch)) {
        seen.push(ch);
      }
    }
  }
  if (seen.length === 2) {
    return [seen[0], seen[1]];
  }

  return null;
}

function buildLookupTemplateRow(
  sectionId: string,
  orderIndex: number,
  cells: string[]
): LookupTemplateRow {
  const gene = (cells[0] ?? '').trim();
  const rawRsIdCell = (cells[1] ?? '').trim();
  const variant = (cells[2] ?? '').trim();
  const typicalSpec = (cells[3] ?? '').trim();
  const riskSpec = (cells[4] ?? '').trim();
  const genotypesDisplay = (cells[5] ?? '').trim();
  const description = (cells[6] ?? '').trim();

  const rsMatch = rawRsIdCell.match(/\b(rs\d+)\b/i) || variant.match(/\b(rs\d+)\b/i);
  const rsId = rsMatch ? rsMatch[1].toLowerCase() : null;

  const isDocWarnedAmbiguous = rawRsIdCell.includes('⚠') || variant.includes('⚠');
  const isRareFlagged = /\bRare\b/i.test(rawRsIdCell);
  const isStructuralOrSomatic = rsId === null;

  const typicalAllele = parseSingleBaseAllele(typicalSpec);
  const riskAllele = parseSingleBaseAllele(riskSpec);
  const studyAlleles = extractAllelePair(typicalSpec, riskSpec, genotypesDisplay);

  const isIndel =
    studyAlleles !== null &&
    (studyAlleles[0] === 'INS' ||
      studyAlleles[0] === 'DEL' ||
      studyAlleles[1] === 'INS' ||
      studyAlleles[1] === 'DEL');

  const isRiskEstablished =
    !isStructuralOrSomatic &&
    !/^not\s+established$/i.test(riskSpec) &&
    !/variant-specific/i.test(riskSpec) &&
    riskAllele !== null;

  const isReferenceRisk =
    isRiskEstablished &&
    ((typicalAllele !== null && typicalAllele === riskAllele) ||
      /\(reference\)/i.test(typicalSpec));

  const isPalindromic =
    studyAlleles !== null && !isIndel && isPalindromicPair(studyAlleles[0], studyAlleles[1]);

  return {
    id: `${sectionId}-row-${orderIndex}`,
    sectionId,
    orderIndex,
    gene,
    rawRsIdCell,
    rsId,
    isDocWarnedAmbiguous,
    isPalindromic,
    isStrandAmbiguousFlagged: isDocWarnedAmbiguous || isPalindromic,
    isRareFlagged,
    variant,
    typicalSpec,
    riskSpec,
    isRiskEstablished,
    isReferenceRisk,
    isIndel,
    isStructuralOrSomatic,
    typicalAllele,
    riskAllele,
    studyAlleles,
    genotypesDisplay,
    description,
  };
}

function isSnpHeaderRow(cells: string[]): boolean {
  if (cells.length < 5) return false;
  const first = cells[0].toLowerCase();
  const second = cells[1].toLowerCase();
  return first.includes('gene') && (second.includes('rsid') || second.includes('rs id'));
}

function buildLookupSheetFromBlocks(
  blocks: DocBlock[],
  meta: ParseLookupMeta
): LookupSheetTemplate {
  let title = '';
  let subtitle = '';
  const howToSteps: string[] = [];
  const symbolsAndTerms: string[] = [];
  const sections: LookupPathwaySection[] = [];
  let footerDisclaimer = '';

  let activeIntroSection: 'NONE' | 'HOW_TO' | 'SYMBOLS' = 'NONE';
  let pendingSectionHeading: { text: string; headingId?: string } | null = null;

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];

    if (block.kind === 'paragraph') {
      const text = block.text.trim();
      if (!text) continue;

      if (!title && (block.style === 'TITLE' || sections.length === 0)) {
        title = text;
        continue;
      }

      if (block.style === 'HEADING_2' || /^how to look up a result$/i.test(text)) {
        if (/how to look up/i.test(text)) {
          activeIntroSection = 'HOW_TO';
          continue;
        }
        if (/symbols and terms/i.test(text)) {
          activeIntroSection = 'SYMBOLS';
          continue;
        }
      }

      if (/^symbols and terms$/i.test(text)) {
        activeIntroSection = 'SYMBOLS';
        continue;
      }

      // Detect Heading 1 OR any paragraph immediately preceding a SNP table
      const nextBlock = blocks[i + 1];
      const precedesSnpTable =
        nextBlock?.kind === 'table' &&
        nextBlock.rows.length > 0 &&
        isSnpHeaderRow(nextBlock.rows[0]);

      if (block.style === 'HEADING_1' || precedesSnpTable) {
        pendingSectionHeading = { text, headingId: block.headingId };
        activeIntroSection = 'NONE';
        continue;
      }

      if (sections.length === 0) {
        if (activeIntroSection === 'HOW_TO') {
          howToSteps.push(text.replace(/^\d+\.\s*/, ''));
        } else if (activeIntroSection === 'SYMBOLS') {
          symbolsAndTerms.push(text.replace(/^[•*-]\s*/, ''));
        } else if (!subtitle) {
          subtitle = text;
        }
      } else {
        // Post-table footer note / clinical disclaimer
        footerDisclaimer = footerDisclaimer ? `${footerDisclaimer} ${text}` : text;
      }
    } else if (block.kind === 'table') {
      if (block.rows.length < 2) continue;
      const hasHeader = isSnpHeaderRow(block.rows[0]);
      if (!hasHeader && block.rows[0].length < 6) continue;

      const secOrder = sections.length + 1;
      const sectionId = `pathway-${secOrder}`;
      const heading = pendingSectionHeading?.text || `Pathway Section ${secOrder}`;
      const headingAnchorId = pendingSectionHeading?.headingId;
      pendingSectionHeading = null;

      const dataRows = hasHeader ? block.rows.slice(1) : block.rows;
      const parsedRows: LookupTemplateRow[] = [];

      for (const rCells of dataRows) {
        if (rCells.every((c) => !c.trim())) continue;
        parsedRows.push(buildLookupTemplateRow(sectionId, parsedRows.length + 1, rCells));
      }

      if (parsedRows.length > 0) {
        sections.push({
          id: sectionId,
          orderIndex: secOrder,
          heading,
          headingAnchorId,
          rows: parsedRows,
        });
      }
    }
  }

  if (sections.length === 0) {
    throw new Error(
      'No SNP lookup tables (Gene | rsID | Variant | Typical | Risk allele) were found in the Google Doc.'
    );
  }

  return {
    docId: meta.docId,
    sourceUrl: meta.sourceUrl,
    title: title || 'SNP Lookup Sheet',
    subtitle,
    howToSteps,
    symbolsAndTerms,
    sections,
    footerDisclaimer,
    fetchedAtIso: meta.fetchedAtIso ?? new Date().toISOString(),
    sourceKind: meta.sourceKind,
    statusNotice: meta.statusNotice,
  };
}

/**
 * Parses a `.docx` binary buffer (e.g. from Google Docs `/export?format=docx` or local `.docx`).
 */
export async function parseLookupDocxBytes(
  docxBytes: Uint8Array,
  meta: ParseLookupMeta
): Promise<LookupSheetTemplate> {
  const { text: documentXml } = await extractZipEntryText(docxBytes, 'word/document.xml');
  const blocks = extractBlocksFromWordXml(documentXml);
  return buildLookupSheetFromBlocks(blocks, meta);
}

/**
 * Minimal structural typing for Google Docs REST API v1 `Document` JSON.
 */
interface GDocsTextRun {
  content?: string;
}
interface GDocsParagraphElement {
  textRun?: GDocsTextRun;
}
interface GDocsParagraph {
  elements?: GDocsParagraphElement[];
  paragraphStyle?: {
    namedStyleType?: string;
    headingId?: string;
  };
  bullet?: unknown;
}
interface GDocsTableCell {
  content?: GDocsStructuralElement[];
}
interface GDocsTableRow {
  tableCells?: GDocsTableCell[];
}
interface GDocsTable {
  tableRows?: GDocsTableRow[];
}
interface GDocsStructuralElement {
  paragraph?: GDocsParagraph;
  table?: GDocsTable;
}
interface GDocsTab {
  tabProperties?: { tabId?: string; title?: string };
  documentTab?: { body?: { content?: GDocsStructuralElement[] } };
  childTabs?: GDocsTab[];
}
export interface GDocsApiDocument {
  documentId?: string;
  title?: string;
  body?: { content?: GDocsStructuralElement[] };
  tabs?: GDocsTab[];
}

function findTabContent(tabs: GDocsTab[], requestedTabId?: string): GDocsStructuralElement[] | null {
  for (const tab of tabs) {
    if (!requestedTabId || tab.tabProperties?.tabId === requestedTabId) {
      const content = tab.documentTab?.body?.content;
      if (content && content.length > 0) return content;
    }
    if (tab.childTabs && tab.childTabs.length > 0) {
      const found = findTabContent(tab.childTabs, requestedTabId);
      if (found) return found;
    }
  }
  return null;
}

function readGDocsParagraphText(para: GDocsParagraph): string {
  const parts = (para.elements ?? []).map((el) => el.textRun?.content ?? '');
  return normalizeWhitespace(parts.join(''));
}

/**
 * Parses Google Docs REST API v1 `Document` JSON (supports both `tabs` and root `body.content`).
 */
export function parseLookupGoogleDocsJson(
  doc: GDocsApiDocument,
  meta: ParseLookupMeta & { tabId?: string }
): LookupSheetTemplate {
  let content: GDocsStructuralElement[] | null = null;
  if (doc.tabs && doc.tabs.length > 0) {
    content = findTabContent(doc.tabs, meta.tabId) ?? findTabContent(doc.tabs);
  }
  if (!content && doc.body?.content) {
    content = doc.body.content;
  }
  if (!content) {
    throw new Error('Google Docs API response did not contain document body content.');
  }

  const blocks: DocBlock[] = [];

  for (const el of content) {
    if (el.paragraph) {
      const text = readGDocsParagraphText(el.paragraph);
      if (!text) continue;
      const named = el.paragraph.paragraphStyle?.namedStyleType ?? 'NORMAL_TEXT';
      const style: DocParagraphBlock['style'] =
        named === 'TITLE'
          ? 'TITLE'
          : named === 'HEADING_1'
            ? 'HEADING_1'
            : named === 'HEADING_2' || named === 'HEADING_3'
              ? 'HEADING_2'
              : 'NORMAL';
      blocks.push({
        kind: 'paragraph',
        style,
        isListItem: Boolean(el.paragraph.bullet),
        headingId: el.paragraph.paragraphStyle?.headingId,
        text,
      });
    } else if (el.table) {
      const rows: string[][] = [];
      for (const tr of el.table.tableRows ?? []) {
        const cells: string[] = [];
        for (const tc of tr.tableCells ?? []) {
          const cellParts: string[] = [];
          for (const cellEl of tc.content ?? []) {
            if (cellEl.paragraph) {
              const pText = readGDocsParagraphText(cellEl.paragraph);
              if (pText) cellParts.push(pText);
            }
          }
          cells.push(normalizeWhitespace(cellParts.join(' ')));
        }
        if (cells.some((c) => c.length > 0)) {
          rows.push(cells);
        }
      }
      if (rows.length > 0) {
        blocks.push({ kind: 'table', rows });
      }
    }
  }

  return buildLookupSheetFromBlocks(blocks, meta);
}

function unescapeGfmText(raw: string): string {
  return normalizeWhitespace(
    raw
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/^\*([^*]+)\*$/g, '$1')
      .replace(/\\([\\`*_{}[\]()#+\-.!>=|])/g, '$1')
  );
}

/**
 * Parses a GitHub-Flavored Markdown export of the Google Doc Lookup Sheet.
 */
export function parseLookupMarkdown(
  markdown: string,
  meta: ParseLookupMeta
): LookupSheetTemplate {
  const lines = markdown.split(/\r?\n/);
  const blocks: DocBlock[] = [];
  let activeTableRows: string[][] | null = null;

  const flushTable = () => {
    if (activeTableRows && activeTableRows.length > 0) {
      blocks.push({ kind: 'table', rows: activeTableRows });
    }
    activeTableRows = null;
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushTable();
      continue;
    }

    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const innerCells = trimmed.slice(1, -1).split('|');
      // Skip GFM alignment separator row (e.g., | :---- | :---- |)
      if (innerCells.every((c) => /^[\s:-]+$/.test(c))) {
        continue;
      }
      if (!activeTableRows) activeTableRows = [];
      activeTableRows.push(innerCells.map((c) => unescapeGfmText(c)));
      continue;
    }

    flushTable();

    if (trimmed.startsWith('# ')) {
      blocks.push({
        kind: 'paragraph',
        style: 'TITLE',
        isListItem: false,
        text: unescapeGfmText(trimmed.slice(2)),
      });
    } else if (trimmed.startsWith('## ')) {
      blocks.push({
        kind: 'paragraph',
        style: 'HEADING_1',
        isListItem: false,
        text: unescapeGfmText(trimmed.slice(3)),
      });
    } else if (trimmed.startsWith('### ')) {
      blocks.push({
        kind: 'paragraph',
        style: 'HEADING_2',
        isListItem: false,
        text: unescapeGfmText(trimmed.slice(4)),
      });
    } else if (/^(\d+\.|[*+-])\s+/.test(trimmed)) {
      const body = trimmed.replace(/^(\d+\.|[*+-])\s+/, '');
      blocks.push({
        kind: 'paragraph',
        style: 'NORMAL',
        isListItem: true,
        text: unescapeGfmText(body),
      });
    } else {
      blocks.push({
        kind: 'paragraph',
        style: 'NORMAL',
        isListItem: false,
        text: unescapeGfmText(trimmed),
      });
    }
  }
  flushTable();

  return buildLookupSheetFromBlocks(blocks, meta);
}
