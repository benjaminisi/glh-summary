import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { isDefaultScoringControls } from '../domain/scoring';
import { DEFAULT_SCORING_CONTROLS, ScoringControls } from '../domain/types';

interface FocusControlPanelProps {
  controls: ScoringControls;
  hiddenByMinSnpsCount: number;
  onChangeControls: (next: ScoringControls) => void;
}

export const FocusControlPanel: React.FC<FocusControlPanelProps> = ({
  controls,
  hiddenByMinSnpsCount,
  onChangeControls,
}) => {
  // Hidden / collapsed by default so non-technical users see a clean, calm interface!
  const [isOpen, setIsOpen] = useState(false);

  // Local draft state for 60fps slider dragging with idle-debounced (180ms) summary updates
  const [draft, setDraft] = useState<ScoringControls>(controls);
  const [isDebouncing, setIsDebouncing] = useState(false);

  useEffect(() => {
    setDraft(controls);
    setIsDebouncing(false);
  }, [controls]);

  useEffect(() => {
    const same =
      Math.abs(draft.homoContinuum - controls.homoContinuum) < 1e-6 &&
      Math.abs(draft.hetWeight - controls.hetWeight) < 1e-6 &&
      Math.abs(draft.hetContinuum - controls.hetContinuum) < 1e-6 &&
      draft.includeUncalledInDenominator === controls.includeUncalledInDenominator &&
      draft.minMeasuredSnps === controls.minMeasuredSnps;

    if (same) {
      setIsDebouncing(false);
      return;
    }

    setIsDebouncing(true);
    const timer = window.setTimeout(() => {
      onChangeControls(draft);
      setIsDebouncing(false);
    }, 180);

    return () => window.clearTimeout(timer);
  }, [draft, controls, onChangeControls]);

  const isDefault = isDefaultScoringControls(draft);

  const handleReset = () => {
    const clean = { ...DEFAULT_SCORING_CONTROLS };
    setDraft(clean);
    onChangeControls(clean);
    setIsDebouncing(false);
  };

  const homoCountPct = Math.round(draft.homoContinuum * 100);
  const homoRatioPct = 100 - homoCountPct;
  const hetWeightPct = Math.round(draft.hetWeight * 100);
  const hetCountPct = Math.round(draft.hetContinuum * 100);
  const hetRatioPct = 100 - hetCountPct;

  return (
    <section
      className={`controls-wrapper ${!isDefault ? 'has-custom' : ''}`}
      aria-label="Sorting and focus controls"
    >
      <div className="controls-header-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            aria-expanded={isOpen}
            onClick={() => setIsOpen((prev) => !prev)}
          >
            <SlidersHorizontal size={18} aria-hidden="true" />
            <span>{isOpen ? 'Hide Sorting & Focus Controls' : 'Adjust Sorting & Focus'}</span>
            {isOpen ? (
              <ChevronUp size={18} aria-hidden="true" />
            ) : (
              <ChevronDown size={18} aria-hidden="true" />
            )}
          </button>

          {isDefault ? (
            <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
              Default Focus: <strong>50/50 Ratio &amp; Count</strong>, with{' '}
              <strong>30% Heterozygous weight</strong>
            </span>
          ) : (
            <span
              className="stat-pill stat-het"
              style={{ fontSize: '0.85rem', padding: '0.28rem 0.65rem' }}
            >
              Custom Focus Active {isDebouncing ? '(Updating...)' : ''}
            </span>
          )}
        </div>

        {!isDefault && (
          <button
            type="button"
            className="btn btn-accent"
            onClick={handleReset}
            title="Restore all sliders and filters to their original defaults"
          >
            <RotateCcw size={17} aria-hidden="true" />
            <span>Reset to Default</span>
          </button>
        )}
      </div>

      {isOpen && (
        <div className="controls-body">
          {/* 1. Homozygous Ratio <-> Count Continuum */}
          <div className="slider-card">
            <div className="slider-top-row">
              <label htmlFor="slider-homo-continuum" style={{ fontWeight: 700 }}>
                1. Homozygous (2 Risk Alleles) Ranking Balance
              </label>
              <span className="slider-value-badge">
                {homoCountPct === 50
                  ? '50% Ratio / 50% Count (Default)'
                  : homoCountPct === 0
                    ? '100% Ratio'
                    : homoCountPct === 100
                      ? '100% Count'
                      : `${homoRatioPct}% Ratio / ${homoCountPct}% Count`}
              </span>
            </div>
            <p style={{ margin: '0 0 0.55rem', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
              Slide left to favor compact sections with a high percentage of 2-risk SNPs, or slide
              right to favor large sections with the highest total number of 2-risk SNPs.
            </p>
            <input
              id="slider-homo-continuum"
              type="range"
              className="range-input"
              min={0}
              max={100}
              step={5}
              value={homoCountPct}
              onChange={(e) =>
                setDraft((d) => ({ ...d, homoContinuum: Number(e.target.value) / 100 }))
              }
            />
            <div className="slider-Pole-labels">
              <span>← Pure Ratio (Density %)</span>
              <span>Balanced 50 / 50 (Default)</span>
              <span>Pure Count (Total SNPs) →</span>
            </div>
          </div>

          {/* 2. Heterozygous Weight Slider */}
          <div className="slider-card">
            <div className="slider-top-row">
              <label htmlFor="slider-het-weight" style={{ fontWeight: 700 }}>
                2. Heterozygous (1 Risk Allele) Contribution Weight
              </label>
              <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ minHeight: '2rem', padding: '0.2rem 0.6rem', fontSize: '0.8rem' }}
                  onClick={() => setDraft((d) => ({ ...d, hetWeight: 0.5 }))}
                >
                  Set 50% (1-vs-2 Alleles)
                </button>
                <span className="slider-value-badge">
                  {hetWeightPct === 30
                    ? '30% Weight (Default)'
                    : hetWeightPct === 0
                      ? '0% (Off)'
                      : `${hetWeightPct}% Weight`}
                </span>
              </div>
            </div>
            <p style={{ margin: '0 0 0.55rem', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
              Controls how much 1-risk-allele (yellow) variants boost a section&apos;s hot-spot rank. At
              50%, two heterozygous SNPs carry the same weight as one homozygous SNP.
            </p>
            <input
              id="slider-het-weight"
              type="range"
              className="range-input"
              min={0}
              max={100}
              step={5}
              value={hetWeightPct}
              onChange={(e) =>
                setDraft((d) => ({ ...d, hetWeight: Number(e.target.value) / 100 }))
              }
            />
            <div className="slider-Pole-labels">
              <span>0% (Ignore 1-Risk SNPs)</span>
              <span>30% (Default) • 50% (1-vs-2)</span>
              <span>100% (Equal to 2-Risk)</span>
            </div>
          </div>

          {/* 3. Independent Heterozygous Ratio <-> Count Continuum */}
          <div className={`slider-card ${hetWeightPct === 0 ? 'muted' : ''}`}>
            <div className="slider-top-row">
              <label htmlFor="slider-het-continuum" style={{ fontWeight: 700 }}>
                3. Heterozygous Ratio vs. Count Balance
              </label>
              <span className="slider-value-badge">
                {hetWeightPct === 0
                  ? 'Inactive while Weight is 0%'
                  : hetCountPct === 50
                    ? '50% Ratio / 50% Count (Default)'
                    : hetCountPct === 0
                      ? '100% Ratio'
                      : hetCountPct === 100
                        ? '100% Count'
                        : `${hetRatioPct}% Ratio / ${hetCountPct}% Count`}
              </span>
            </div>
            <p style={{ margin: '0 0 0.55rem', fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
              Choose whether Heterozygous SNPs contribute by percentage density or by total count.
            </p>
            <input
              id="slider-het-continuum"
              type="range"
              className="range-input"
              min={0}
              max={100}
              step={5}
              value={hetCountPct}
              onChange={(e) =>
                setDraft((d) => ({ ...d, hetContinuum: Number(e.target.value) / 100 }))
              }
            />
            <div className="slider-Pole-labels">
              <span>← Heterozygous Ratio (%)</span>
              <span>Balanced 50 / 50 (Default)</span>
              <span>Heterozygous Count →</span>
            </div>
          </div>

          {/* 4. Denominator Rule & Small-Sample Guardrail */}
          <div className="controls-options-row">
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={draft.includeUncalledInDenominator}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, includeUncalledInDenominator: e.target.checked }))
                }
              />
              <span>
                Include untested (&ldquo;<code>--</code>&rdquo;) SNPs in percentage denominator
              </span>
            </label>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
              <label htmlFor="min-measured-select" style={{ fontWeight: 700 }}>
                Minimum measured SNPs per section:
              </label>
              <select
                id="min-measured-select"
                className="select-input"
                value={draft.minMeasuredSnps}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, minMeasuredSnps: Number(e.target.value) }))
                }
              >
                <option value={1}>1+ SNPs (Show all — Default)</option>
                <option value={2}>2+ SNPs (Hide single-SNP sections)</option>
                <option value={3}>3+ SNPs</option>
                <option value={5}>5+ SNPs</option>
                <option value={8}>8+ SNPs</option>
              </select>
              {hiddenByMinSnpsCount > 0 && (
                <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                  ({hiddenByMinSnpsCount} small section{hiddenByMinSnpsCount === 1 ? '' : 's'} hidden)
                </span>
              )}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.75rem',
              borderTop: '1px solid var(--border-subtle)',
              paddingTop: '0.9rem',
            }}
          >
            <span style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
              {isDebouncing
                ? 'Updating summary ranking...'
                : 'Summary updates automatically as you adjust controls, and settings are recorded on saved PDFs.'}
            </span>

            <button
              type="button"
              className="btn btn-secondary"
              disabled={isDefault}
              onClick={handleReset}
            >
              <RotateCcw size={17} aria-hidden="true" />
              <span>1-Click Reset All Controls</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
