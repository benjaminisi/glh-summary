import React, { useState } from 'react';
import {
  ArrowUp,
  BookOpen,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FlipHorizontal2,
  Star,
} from 'lucide-react';
import {
  AnnotatedLookupBundle,
  AnnotatedLookupRow,
  AnnotatedPathwaySection,
} from '../domain/lookupTypes';

type RowDisplayFilter = 'ALL' | 'RISK_ONLY' | 'ESTABLISHED_ONLY';

interface AnnotatedLookupSectionViewProps {
  bundle: AnnotatedLookupBundle;
  starredIds: Set<string>;
  highlightedSectionId: string | null;
  manualFlipRsIds: Set<string>;
  onToggleStar: (sectionId: string) => void;
  onToggleManualStrandFlip: (rsId: string) => void;
  onBackToSummary: () => void;
}

function renderAnnotationStatusBadge(row: AnnotatedLookupRow) {
  switch (row.annotationKind) {
    case 'HOMOZYGOUS_RISK':
      return <span className="stat-pill stat-homo">● 2 Risk Copies (Homozygous)</span>;
    case 'HETEROZYGOUS_RISK':
      return <span className="stat-pill stat-het">◐ 1 Risk Copy (Heterozygous)</span>;
    case 'TYPICAL':
      return <span className="stat-pill stat-wild">○ Typical (0 Risk)</span>;
    case 'STUDY_CALLED':
      return (
        <span
          className="stat-pill stat-study"
          title="The reference studies did not assign a risk allele to this marker; your genotype is shown for context."
        >
          ◇ Study Genotype
        </span>
      );
    case 'NON_CHIP_MARKER':
      return (
        <span
          className="stat-pill stat-uncalled"
          title={row.statusNote || 'Not assayed in standard SNP chip raw data files'}
        >
          Non-Chip Marker
        </span>
      );
    case 'UNCALLED':
      return <span className="stat-pill stat-uncalled">-- Not Tested</span>;
  }
}

export const AnnotatedLookupSectionView: React.FC<AnnotatedLookupSectionViewProps> = ({
  bundle,
  starredIds,
  highlightedSectionId,
  manualFlipRsIds,
  onToggleStar,
  onToggleManualStrandFlip,
  onBackToSummary,
}) => {
  const { template, annotatedSections } = bundle;
  const [showGuide, setShowGuide] = useState(false);
  const [rowFilter, setRowFilter] = useState<RowDisplayFilter>('ALL');

  const allRowsCount = annotatedSections.reduce((sum, s) => sum + s.rows.length, 0);
  const riskRowsCount = annotatedSections.reduce(
    (sum, s) => sum + s.counts.homozygousCount + s.counts.heterozygousCount,
    0
  );
  const establishedRowsCount = annotatedSections.reduce(
    (sum, s) => sum + s.rows.filter((r) => r.isRiskEstablished).length,
    0
  );

  return (
    <section
      aria-labelledby="annotated-doc-heading"
      style={{ marginTop: '2.25rem', paddingTop: '1.75rem', borderTop: '2px solid var(--border-subtle)' }}
    >
      {/* Annotated Document Header & Filter Controls */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          gap: '1rem',
          marginBottom: '1rem',
        }}
      >
        <div>
          <h2 id="annotated-doc-heading" style={{ fontSize: '1.5rem' }}>
            Annotated {template.title}
          </h2>
          <p style={{ margin: '0.25rem 0 0', color: 'var(--text-secondary)', fontSize: '0.95rem' }}>
            Every pathway table below is annotated with your own strand-aligned alleles and risk
            copy status.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', alignItems: 'center' }}>
          {(template.howToSteps.length > 0 || template.symbolsAndTerms.length > 0) && (
            <button
              type="button"
              className="btn btn-secondary"
              aria-expanded={showGuide}
              onClick={() => setShowGuide((v) => !v)}
            >
              <BookOpen size={17} aria-hidden="true" />
              <span>{showGuide ? 'Hide Symbols & Guide' : 'How to Read & Symbols'}</span>
              {showGuide ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
          )}

          <div className="segmented-toggle" role="group" aria-label="Filter annotated table rows">
            <button
              type="button"
              className="seg-btn"
              aria-selected={rowFilter === 'ALL'}
              onClick={() => setRowFilter('ALL')}
            >
              All ({allRowsCount})
            </button>
            <button
              type="button"
              className="seg-btn"
              aria-selected={rowFilter === 'RISK_ONLY'}
              onClick={() => setRowFilter('RISK_ONLY')}
            >
              My Risk Findings ({riskRowsCount})
            </button>
            <button
              type="button"
              className="seg-btn"
              aria-selected={rowFilter === 'ESTABLISHED_ONLY'}
              onClick={() => setRowFilter('ESTABLISHED_ONLY')}
            >
              Risk-Defined ({establishedRowsCount})
            </button>
          </div>
        </div>
      </div>

      {/* Collapsible Intro Guide from the Google Doc */}
      {showGuide && (
        <div
          style={{
            background: 'var(--bg-surface)',
            border: '1.5px solid var(--border-subtle)',
            borderRadius: '0.85rem',
            padding: '1.2rem 1.35rem',
            marginBottom: '1.25rem',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: '1.25rem',
            fontSize: '0.9rem',
          }}
        >
          {template.howToSteps.length > 0 && (
            <div>
              <h3 style={{ fontSize: '1.08rem', marginBottom: '0.5rem' }}>
                How to look up a result (handled automatically for you)
              </h3>
              <ol style={{ margin: 0, paddingLeft: '1.25rem', color: 'var(--text-secondary)', display: 'grid', gap: '0.4rem' }}>
                {template.howToSteps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </div>
          )}

          {template.symbolsAndTerms.length > 0 && (
            <div>
              <h3 style={{ fontSize: '1.08rem', marginBottom: '0.5rem' }}>Symbols and terms</h3>
              <ul style={{ margin: 0, paddingLeft: '1.2rem', color: 'var(--text-secondary)', display: 'grid', gap: '0.4rem' }}>
                {template.symbolsAndTerms.map((term, i) => (
                  <li key={i}>{term}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* 8 Annotated Pathway Sections */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.35rem' }}>
        {annotatedSections.map((aSec: AnnotatedPathwaySection) => {
          const secId = aSec.section.id;
          const isStarred = starredIds.has(secId);
          const isHighlighted = highlightedSectionId === secId;

          const visibleRows = aSec.rows.filter((r) => {
            if (rowFilter === 'RISK_ONLY') {
              return (
                r.annotationKind === 'HOMOZYGOUS_RISK' || r.annotationKind === 'HETEROZYGOUS_RISK'
              );
            }
            if (rowFilter === 'ESTABLISHED_ONLY') {
              return r.isRiskEstablished;
            }
            return true;
          });

          const totalUntested =
            (aSec.counts.uncalledCount ?? 0) + (aSec.counts.studyUncalledCount ?? 0);
          const gdocSectionHref = aSec.section.headingAnchorId
            ? `https://docs.google.com/document/d/${template.docId}/edit?tab=t.0#heading=${aSec.section.headingAnchorId}`
            : template.sourceUrl;

          return (
            <article
              key={secId}
              id={`annotated-section-${secId}`}
              className={`annotated-pathway-card ${isHighlighted ? 'is-highlighted-target' : ''} ${isStarred ? 'is-starred' : ''}`}
            >
              <div className="annotated-pathway-header">
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="star-btn"
                    aria-pressed={isStarred}
                    aria-label={
                      isStarred
                        ? `Remove ${aSec.section.heading} from Coaching Focus List`
                        : `Star ${aSec.section.heading} for Coaching Focus List`
                    }
                    onClick={() => onToggleStar(secId)}
                  >
                    <Star
                      size={19}
                      fill={isStarred ? '#d99b16' : 'none'}
                      color={isStarred ? '#b56a12' : 'currentColor'}
                      aria-hidden="true"
                    />
                  </button>

                  <div>
                    <h3 style={{ fontSize: '1.22rem', marginBottom: '0.35rem' }}>
                      {aSec.section.heading}
                    </h3>
                    <div className="stats-pills-row">
                      <span className="stat-pill stat-homo">
                        ● 2-Risk: {aSec.counts.homozygousCount}
                      </span>
                      <span className="stat-pill stat-het">
                        ◐ 1-Risk: {aSec.counts.heterozygousCount}
                      </span>
                      <span className="stat-pill stat-wild">
                        ○ Typical: {aSec.counts.wildCount}
                      </span>
                      {(aSec.counts.studyCalledCount ?? 0) > 0 && (
                        <span
                          className="stat-pill stat-study"
                          title='"Not established" markers where your genotype was found in your raw data'
                        >
                          ◇ Study-Only: {aSec.counts.studyCalledCount}
                        </span>
                      )}
                      {totalUntested > 0 && (
                        <span className="stat-pill stat-uncalled">
                          {totalUntested} untested (--)
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  <a
                    href={gdocSectionHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-ghost"
                    style={{ minHeight: '2.25rem', padding: '0.3rem 0.65rem', fontSize: '0.84rem' }}
                    title="View this section heading in the Google Doc"
                  >
                    <span>Google Doc</span>
                    <ExternalLink size={14} aria-hidden="true" />
                  </a>

                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ minHeight: '2.25rem', padding: '0.3rem 0.75rem', fontSize: '0.84rem' }}
                    onClick={onBackToSummary}
                  >
                    <ArrowUp size={15} aria-hidden="true" />
                    <span>Summary</span>
                  </button>
                </div>
              </div>

              {visibleRows.length === 0 ? (
                <div
                  style={{
                    padding: '1.15rem 1.25rem',
                    color: 'var(--text-secondary)',
                    fontSize: '0.92rem',
                  }}
                >
                  No markers in this pathway match the active row filter (
                  <button
                    type="button"
                    className="section-title-btn"
                    style={{ fontSize: '0.92rem', fontFamily: 'inherit' }}
                    onClick={() => setRowFilter('ALL')}
                  >
                    Show all {aSec.rows.length} markers in this pathway
                  </button>
                  ).
                </div>
              ) : (
                <div className="snp-table-wrap">
                  <table className="snp-table annotated-lookup-table">
                    <thead>
                      <tr>
                        <th>Your Alleles &amp; Status</th>
                        <th>Gene</th>
                        <th>rsID</th>
                        <th>Variant</th>
                        <th>Typical (Wild)</th>
                        <th>Risk Allele</th>
                        <th>What the Risk Allele Does</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleRows.map((row) => {
                        const rowTintClass =
                          row.annotationKind === 'HOMOZYGOUS_RISK'
                            ? 'lookup-row-homo'
                            : row.annotationKind === 'HETEROZYGOUS_RISK'
                              ? 'lookup-row-het'
                              : '';

                        const isManuallyFlipped =
                          row.rsId !== null && manualFlipRsIds.has(row.rsId);

                        return (
                          <tr key={row.id} className={rowTintClass}>
                            <td style={{ minWidth: '185px' }}>
                              <div
                                style={{
                                  display: 'flex',
                                  flexDirection: 'column',
                                  alignItems: 'flex-start',
                                  gap: '0.28rem',
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.45rem', flexWrap: 'wrap' }}>
                                  <strong style={{ fontSize: '1.05rem', letterSpacing: '0.02em' }}>
                                    {row.alignedGenotype}
                                  </strong>
                                  {row.wasStrandComplemented && row.rawGenotype && (
                                    <span
                                      style={{
                                        fontSize: '0.77rem',
                                        color: 'var(--text-muted)',
                                        fontWeight: 600,
                                      }}
                                      title="Your raw genome file reports the forward genomic strand; bases were complemented (A↔T, C↔G) to match this gene's strand."
                                    >
                                      (raw: {row.rawGenotype})
                                    </span>
                                  )}
                                </div>
                                {renderAnnotationStatusBadge(row)}
                                {row.statusNote && (
                                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                    {row.statusNote}
                                  </span>
                                )}
                              </div>
                            </td>

                            <td style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{row.gene}</td>

                            <td style={{ minWidth: '135px' }}>
                              <div style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.92em' }}>
                                {row.rsId ? row.rsId : row.rawRsIdCell}
                              </div>
                              <div
                                style={{
                                  display: 'flex',
                                  flexWrap: 'wrap',
                                  gap: '0.28rem',
                                  marginTop: '0.22rem',
                                  alignItems: 'center',
                                }}
                              >
                                {row.isStrandAmbiguousFlagged && (
                                  <span
                                    className="small-sample-tag"
                                    title={
                                      row.isDefaultMinusStrandGeneFlip
                                        ? 'Palindromic C/G on minus-strand gene PEMT: forward-strand raw calls are automatically complemented (C↔G) to match -744G>C.'
                                        : 'Palindromic A/T or C/G SNP: forward (+) genomic strand orientation applied.'
                                    }
                                  >
                                    ⚠ A/T or C/G
                                  </span>
                                )}
                                {row.isRareFlagged && (
                                  <span
                                    className="lookup-rare-tag"
                                    title="Rare pathogenic or acquired variant — requires clinical confirmation and specialist interpretation."
                                  >
                                    Rare
                                  </span>
                                )}
                                {row.isReferenceRisk && (
                                  <span
                                    className="topic-tag"
                                    title="Reference allele is also the risk allele; variant allele carries the lower-risk finding."
                                  >
                                    Ref = Risk
                                  </span>
                                )}
                                {row.isPalindromic && row.rsId && row.rawGenotype && row.rawGenotype !== '--' && (
                                  <button
                                    type="button"
                                    className="strand-flip-btn"
                                    aria-pressed={isManuallyFlipped}
                                    onClick={() => onToggleManualStrandFlip(row.rsId!)}
                                    title="Toggle forward/reverse strand interpretation for this palindromic SNP"
                                  >
                                    <FlipHorizontal2 size={12} aria-hidden="true" />
                                    <span>{isManuallyFlipped ? 'Reset strand' : 'Swap strand'}</span>
                                  </button>
                                )}
                              </div>
                            </td>

                            <td style={{ minWidth: '130px', fontSize: '0.86rem' }}>
                              {row.variant || '—'}
                            </td>

                            <td style={{ whiteSpace: 'nowrap', fontSize: '0.86rem' }}>
                              {row.typicalSpec || '—'}
                            </td>

                            <td
                              style={{
                                fontWeight: row.isRiskEstablished ? 700 : 400,
                                color: row.isRiskEstablished
                                  ? 'var(--text-primary)'
                                  : 'var(--text-muted)',
                                whiteSpace: 'nowrap',
                                fontSize: '0.86rem',
                              }}
                            >
                              {row.riskSpec || '—'}
                            </td>

                            <td style={{ minWidth: '220px' }}>{row.description || '—'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </article>
          );
        })}
      </div>

      {template.footerDisclaimer && (
        <p
          style={{
            marginTop: '1.35rem',
            fontSize: '0.88rem',
            fontStyle: 'italic',
            color: 'var(--text-muted)',
          }}
        >
          {template.footerDisclaimer}
        </p>
      )}
    </section>
  );
};
