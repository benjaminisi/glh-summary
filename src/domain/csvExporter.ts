import { formatControlsAuditSummary } from './scoring';
import {
  ParsedReport,
  ScoredSummaryItem,
  ScoringControls,
  SummaryViewMode,
} from './types';

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generateSummaryCsv(options: {
  report: ParsedReport;
  items: ScoredSummaryItem[];
  starredIds: Set<string>;
  controls: ScoringControls;
  viewMode: SummaryViewMode;
}): string {
  const { report, items, starredIds, controls, viewMode } = options;
  const audit = formatControlsAuditSummary(controls, viewMode);

  const metaRows: string[] = [
    `# Report File,${escapeCsvCell(report.fileName)}`,
    `# Client,${escapeCsvCell(report.clientLabel ?? 'Unspecified')}`,
    `# Scoring Headline,${escapeCsvCell(audit.headline)}`,
    ...audit.detailLines.map((line) => `# ${escapeCsvCell(line)}`),
    '',
  ];

  const headers = [
    'Rank',
    'Starred Focus',
    viewMode === 'articles' ? 'Section (Article)' : 'Topic Category',
    viewMode === 'articles' ? 'Parent Topic' : 'Sections Count',
    'Score',
    'Homozygous %',
    'Homozygous Count',
    'Heterozygous %',
    'Heterozygous Count',
    'Wild/Non-Risk Count',
    'Protective (Green) Count',
    'Measured SNPs',
    'Uncalled (--) SNPs',
    'Total Listed SNPs',
    'Original Report Page',
    'Reference URL',
  ];

  const dataRows = items.map((item) =>
    [
      item.rank,
      starredIds.has(item.id) ? 'Yes' : 'No',
      item.title,
      item.subtitle ?? '',
      item.score.toFixed(4),
      `${(item.homoRatio * 100).toFixed(1)}%`,
      item.counts.homozygousCount,
      `${(item.hetRatio * 100).toFixed(1)}%`,
      item.counts.heterozygousCount,
      item.counts.nonRiskCalledCount,
      item.counts.protectiveCount,
      item.counts.calledCount,
      item.counts.uncalledCount,
      item.counts.totalListedCount,
      item.startPage,
      item.externalUrl ?? '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  return [...metaRows, headers.map(escapeCsvCell).join(','), ...dataRows].join('\r\n');
}
