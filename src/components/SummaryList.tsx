import React, { useState } from 'react';
import { ArrowDown, ChevronDown, ChevronUp, ExternalLink, FileSearch, Star } from 'lucide-react';
import { ScoredSummaryItem, SnpRow, ZygosityStatus } from '../domain/types';

interface SummaryListProps {
  items: ScoredSummaryItem[];
  starredIds: Set<string>;
  includeUncalledInDenominator: boolean;
  isLookupMode?: boolean;
  onToggleStar: (id: string) => void;
  onJumpToSection: (item: ScoredSummaryItem) => void;
}

const STATUS_SORT_PRIORITY: Record<ZygosityStatus, number> = {
  HOMOZYGOUS_RISK: 0,
  HETEROZYGOUS_RISK: 1,
  PROTECTIVE: 2,
  WILD: 3,
  UNCALLED: 4,
};

function renderRowStatusBadge(row: SnpRow) {
  if (row.lookupMeta?.isNonChipMarker) {
    return <span className="stat-pill stat-uncalled">Non-Chip Marker</span>;
  }
  if (row.lookupMeta?.isStudyOnly && row.status === 'WILD') {
    return <span className="stat-pill stat-study">◇ Study Genotype</span>;
  }
  switch (row.status) {
    case 'HOMOZYGOUS_RISK':
      return <span className="stat-pill stat-homo">● 2 Risk Alleles (Homozygous)</span>;
    case 'HETEROZYGOUS_RISK':
      return <span className="stat-pill stat-het">◐ 1 Risk Allele (Heterozygous)</span>;
    case 'PROTECTIVE':
      return <span className="stat-pill stat-protective">✓ Protective Variant</span>;
    case 'WILD':
      return <span className="stat-pill stat-wild">○ Typical / Non-Risk</span>;
    case 'UNCALLED':
      return <span className="stat-pill stat-uncalled">-- Not Tested</span>;
  }
}

export const SummaryList: React.FC<SummaryListProps> = ({
  items,
  starredIds,
  includeUncalledInDenominator,
  isLookupMode = false,
  onToggleStar,
  onJumpToSection,
}) => {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  if (items.length === 0) {
    return (
      <div
        style={{
          background: 'var(--bg-surface)',
          border: '1.5px solid var(--border-subtle)',
          borderRadius: '0.85rem',
          padding: '2.2rem 1.5rem',
          textAlign: 'center',
        }}
      >
        <h3 style={{ marginBottom: '0.4rem' }}>No matching sections found</h3>
        <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
          Try clearing your search box, turning off the Focus List filter, or lowering the Minimum
          Measured SNPs setting.
        </p>
      </div>
    );
  }

  return (
    <div>
      {/* Accessible Visual Legend (Shapes + Patterns + Labels, never color alone) */}
      <div className="legend-strip" aria-label="Visual bar legend">
        <strong style={{ color: 'var(--text-secondary)' }}>Key:</strong>
        <span className="legend-item">
          <span className="swatch swatch-homo" aria-hidden="true" />
          <span>● 2 Risk Alleles (Homozygous — Striped)</span>
        </span>
        <span className="legend-item">
          <span className="swatch swatch-het" aria-hidden="true" />
          <span>◐ 1 Risk Allele (Heterozygous — Dotted)</span>
        </span>
        <span className="legend-item">
          <span className="swatch swatch-wild" aria-hidden="true" />
          <span>○ Typical / Non-Risk</span>
        </span>
        <span style={{ marginLeft: 'auto', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
          Percentages based on{' '}
          <strong>{includeUncalledInDenominator ? 'all listed SNPs' : 'measured SNPs'}</strong>
        </span>
      </div>

      <div className="summary-list">
        {items.map((item) => {
          const isStarred = starredIds.has(item.id);
          const isExpanded = expandedIds.has(item.id);

          const homoPct = Math.round(item.homoRatio * 100);
          const hetPct = Math.round(item.hetRatio * 100);
          const wildPct = Math.max(0, Math.min(100 - homoPct - hetPct, Math.round(item.wildRatio * 100)));

          const sortedRows = isExpanded
            ? [...item.rows].sort(
                (a, b) => STATUS_SORT_PRIORITY[a.status] - STATUS_SORT_PRIORITY[b.status]
              )
            : [];

          return (
            <article
              key={item.id}
              className={`summary-card ${isStarred ? 'is-starred' : ''}`}
            >
              <div className="card-main-grid">
                {/* Rank & Star */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span className="rank-circle" title={`Rank #${item.rank}`}>
                    #{item.rank}
                  </span>
                  <button
                    type="button"
                    className="star-btn"
                    aria-pressed={isStarred}
                    aria-label={
                      isStarred
                        ? `Remove ${item.title} from Coaching Focus List`
                        : `Star ${item.title} for Coaching Focus List`
                    }
                    title={
                      isStarred
                        ? 'Starred for Coaching Focus List (click to remove)'
                        : 'Star this section to highlight for your Health Coach'
                    }
                    onClick={() => onToggleStar(item.id)}
                  >
                    <Star
                      size={20}
                      fill={isStarred ? '#d99b16' : 'none'}
                      color={isStarred ? '#b56a12' : 'currentColor'}
                      aria-hidden="true"
                    />
                  </button>
                </div>

                {/* Title, Topic Badge, Small-Sample Guardrail Badge, Search Match Reason */}
                <div>
                  <button
                    type="button"
                    className="section-title-btn"
                    onClick={() => onJumpToSection(item)}
                    title={
                      isLookupMode
                        ? `Click to jump to "${item.title}" in your annotated lookup document below`
                        : `Click to view "${item.title}" on page ${item.startPage} of your report`
                    }
                  >
                    {item.title}
                  </button>

                  <div className="section-badges-row">
                    {item.subtitle && <span className="topic-tag">{item.subtitle}</span>}
                    {item.isSmallSample && (
                      <span
                        className="small-sample-tag"
                        title="Small-denominator section: high percentages in 1- or 2-SNP sections are based on very few tested variants."
                      >
                        {item.counts.calledCount}-SNP section
                      </span>
                    )}
                    {item.matchReason && (
                      <span className="match-reason-tag">{item.matchReason}</span>
                    )}
                  </div>
                </div>

                {/* Accessible Stacked Bar & Zygosity Counts */}
                <div className="card-stats-col">
                  <div
                    className="stacked-bar-track"
                    role="img"
                    aria-label={`${item.title}: ${homoPct}% Homozygous (${item.counts.homozygousCount}), ${hetPct}% Heterozygous (${item.counts.heterozygousCount}), ${item.counts.nonRiskCalledCount} Typical`}
                  >
                    {homoPct > 0 && (
                      <div className="bar-seg-homo" style={{ width: `${homoPct}%` }} />
                    )}
                    {hetPct > 0 && <div className="bar-seg-het" style={{ width: `${hetPct}%` }} />}
                    {wildPct > 0 && (
                      <div className="bar-seg-wild" style={{ width: `${wildPct}%` }} />
                    )}
                  </div>

                  <div className="stats-pills-row">
                    <span className="stat-pill stat-homo">
                      ● 2-Risk: {homoPct}% ({item.counts.homozygousCount})
                    </span>
                    <span className="stat-pill stat-het">
                      ◐ 1-Risk: {hetPct}% ({item.counts.heterozygousCount})
                    </span>
                    <span className="stat-pill stat-wild">
                      Typical: {item.counts.wildCount}
                    </span>
                    {(item.counts.studyCalledCount ?? 0) > 0 && (
                      <span
                        className="stat-pill stat-study"
                        title='"Not established" study markers where your genotype was found (excluded from risk percentage)'
                      >
                        ◇ Study-Only: {item.counts.studyCalledCount}
                      </span>
                    )}
                    {item.counts.protectiveCount > 0 && (
                      <span
                        className="stat-pill stat-protective"
                        title="Green-highlighted beneficial/protective variants (not counted as risk)"
                      >
                        +{item.counts.protectiveCount} Protective
                      </span>
                    )}
                    {((item.counts.uncalledCount ?? 0) + (item.counts.studyUncalledCount ?? 0)) > 0 && (
                      <span
                        className="stat-pill stat-uncalled"
                        title="Variants not covered by your genotyping chip"
                      >
                        {(item.counts.uncalledCount ?? 0) + (item.counts.studyUncalledCount ?? 0)} untested (--)
                      </span>
                    )}
                  </div>
                </div>

                {/* 1-Click Actions: Peek SNPs + Jump to Section */}
                <div className="card-actions-col">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    aria-expanded={isExpanded}
                    onClick={() => toggleExpand(item.id)}
                    style={{ padding: '0.5rem 0.85rem' }}
                  >
                    <span>
                      {isExpanded
                        ? 'Hide SNPs'
                        : `SNPs (${item.counts.allRowsTotalCount ?? item.counts.totalListedCount})`}
                    </span>
                    {isExpanded ? (
                      <ChevronUp size={17} aria-hidden="true" />
                    ) : (
                      <ChevronDown size={17} aria-hidden="true" />
                    )}
                  </button>

                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => onJumpToSection(item)}
                  >
                    {isLookupMode ? (
                      <>
                        <span>Jump to Section</span>
                        <ArrowDown size={18} aria-hidden="true" />
                      </>
                    ) : (
                      <>
                        <FileSearch size={18} aria-hidden="true" />
                        <span>Report p. {item.startPage} →</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Inline Expandable Large-Print SNP Drawer */}
              {isExpanded && (
                <div className="peek-drawer">
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '0.5rem',
                      marginBottom: '0.65rem',
                    }}
                  >
                    <strong style={{ fontSize: '0.92rem', color: 'var(--text-secondary)' }}>
                      Variants in {item.title} ({item.counts.calledCount} risk-scored
                      {(item.counts.studyCalledCount ?? 0) > 0
                        ? `, ${item.counts.studyCalledCount} study-only`
                        : ''}
                      , {(item.counts.uncalledCount ?? 0) + (item.counts.studyUncalledCount ?? 0)}{' '}
                      untested — risk variants listed first)
                    </strong>
                    {item.externalUrl && (
                      <a
                        href={item.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="brand-domain"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                      >
                        <span>{isLookupMode ? 'View Heading in Google Doc' : 'Read Genetic Lifehacks Article'}</span>
                        <ExternalLink size={14} aria-hidden="true" />
                      </a>
                    )}
                  </div>

                  <div className="snp-table-wrap">
                    <table className="snp-table">
                      <thead>
                        <tr>
                          <th>Status</th>
                          <th>Gene</th>
                          <th>RS ID</th>
                          <th>Your Genotype</th>
                          <th>Effect Allele</th>
                          <th>Notes About Effect Allele</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sortedRows.map((row) => (
                          <tr key={row.id}>
                            <td style={{ whiteSpace: 'nowrap' }}>{renderRowStatusBadge(row)}</td>
                            <td style={{ fontWeight: 700 }}>{row.gene || '—'}</td>
                            <td style={{ fontFamily: 'monospace', fontSize: '0.9em' }}>
                              {row.rsId}
                            </td>
                            <td style={{ fontWeight: 700 }}>{row.yourGenotype}</td>
                            <td>{row.effectAllele || '—'}</td>
                            <td>{row.notes || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
};
