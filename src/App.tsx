import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  FolderOpen,
  Printer,
  Share2,
  Trash2,
} from 'lucide-react';
import { applyBrandTheme } from './branding/applyBrandTheme';
import { BRANDING } from './branding/branding.config';
import { AnnotatedLookupSectionView } from './components/AnnotatedLookupSectionView';
import { CoachShareDialog } from './components/CoachShareDialog';
import { FeedbackSupportBlock } from './components/FeedbackSupportBlock';
import { FocusControlPanel } from './components/FocusControlPanel';
import { GoogleDocSourceBar } from './components/GoogleDocSourceBar';
import { HeaderBar } from './components/HeaderBar';
import { RawGenomeDropHero } from './components/RawGenomeDropHero';
import { SavePdfDialog } from './components/SavePdfDialog';
import { SummaryList } from './components/SummaryList';
import { SummaryToolbar } from './components/SummaryToolbar';
import { generateSummaryCsv } from './domain/csvExporter';
import {
  annotateLookupSheetWithGenome,
  collectLookupTargetRsIds,
} from './domain/genomeAnnotator';
import { parseLookupDocxBytes } from './domain/lookupDocParser';
import { LookupSheetTemplate, ParsedRawGenome } from './domain/lookupTypes';
import { parseRawGenomeFile } from './domain/rawGenomeParser';
import { formatControlsAuditSummary, scoreAndSortSections } from './domain/scoring';
import {
  ScoredSummaryItem,
  ScoringControls,
  TextComfortSize,
} from './domain/types';
import {
  fetchPrivateGoogleDocViaOAuth,
  loadGoogleDocWithFallback,
  ParsedGoogleDocTarget,
  resolveInitialGoogleDocTarget,
} from './services/googleDocLoader';
import {
  resolveCoachShareConfig,
  ResolvedCoachShareConfig,
} from './services/googleDriveShare';
import {
  clearAllLocalSessionData,
  loadStarredIds,
  loadUiPreferences,
  restoreActiveGenomeSession,
  saveActiveGenomeSession,
  saveFileToLocalDisk,
  saveStarredIds,
  saveUiPreferences,
} from './services/storage';

export const App: React.FC = () => {
  const initialPrefs = useMemo(() => loadUiPreferences(), []);

  const [textSize, setTextSize] = useState<TextComfortSize>(initialPrefs.textSize);
  const [controls, setControls] = useState<ScoringControls>(initialPrefs.controls);

  const [coachConfig, setCoachConfig] = useState<ResolvedCoachShareConfig>(() =>
    resolveCoachShareConfig()
  );

  const [docTarget, setDocTarget] = useState<ParsedGoogleDocTarget>(() =>
    resolveInitialGoogleDocTarget()
  );
  const [template, setTemplate] = useState<LookupSheetTemplate | null>(null);
  const [genome, setGenome] = useState<ParsedRawGenome | null>(null);
  const [clientLabel, setClientLabel] = useState<string>('');
  const [manualFlipRsIds, setManualFlipRsIds] = useState<Set<string>>(new Set());
  const [starredIds, setStarredIds] = useState<Set<string>>(new Set());

  const [isRestoring, setIsRestoring] = useState<boolean>(true);
  const [isWorking, setIsWorking] = useState<boolean>(false);
  const [isLoadingDoc, setIsLoadingDoc] = useState<boolean>(false);
  const [workStatusText, setWorkStatusText] = useState<string | null>(null);
  const [variantsScanned, setVariantsScanned] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showOnlyStarred, setShowOnlyStarred] = useState<boolean>(false);
  const [highlightedSectionId, setHighlightedSectionId] = useState<string | null>(null);

  const [isSaveModalOpen, setIsSaveModalOpen] = useState<boolean>(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState<boolean>(false);

  const summaryTopRef = useRef<HTMLElement | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  // Flat section view mode ("articles" represents individual pathway sections; no nested sub-articles)
  const viewMode = 'articles' as const;

  useEffect(() => {
    applyBrandTheme(BRANDING);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-comfort-size', textSize);
    saveUiPreferences({ textSize, controls, viewMode });
  }, [textSize, controls]);

  // Restore saved genome session (if any) and fetch the live Google Doc
  useEffect(() => {
    let mounted = true;
    restoreActiveGenomeSession()
      .then(async (restored) => {
        if (!mounted || !restored) return;
        const loadedDoc = await loadGoogleDocWithFallback(docTarget);
        if (!mounted) return;
        setGenome(restored.genome);
        setClientLabel(restored.clientLabel);
        setManualFlipRsIds(restored.manualFlipRsIds);
        setTemplate(loadedDoc);

        const fp = `${restored.genome.genomeFingerprint}_${loadedDoc.docId}`;
        const stars = await loadStarredIds(fp);
        if (mounted) {
          setStarredIds(stars);
        }
      })
      .catch(() => {
        // If offline and non-default doc failed during restore, let user re-select cleanly
      })
      .finally(() => {
        if (mounted) setIsRestoring(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  const annotatedBundle = useMemo(() => {
    if (!template || !genome) return null;
    return annotateLookupSheetWithGenome(template, genome, {
      manualStrandFlipRsIds: manualFlipRsIds,
      clientLabel: clientLabel.trim() || undefined,
    });
  }, [template, genome, manualFlipRsIds, clientLabel]);

  const report = annotatedBundle?.report ?? null;

  const handleSelectGenomeFile = useCallback(
    async (file: File) => {
      setErrorMessage(null);
      setIsWorking(true);
      setVariantsScanned(0);
      setWorkStatusText('Loading Google Doc Lookup Sheet...');

      try {
        // 1. Load live Google Doc first (or reuse if already loaded for current docTarget)
        let activeTemplate =
          template && template.docId === docTarget.docId ? template : null;
        if (!activeTemplate) {
          activeTemplate = await loadGoogleDocWithFallback(docTarget);
          setTemplate(activeTemplate);
        }

        // 2. Stream-parse user's raw genome file 100% locally in the browser
        setWorkStatusText('Reading Your Raw Genome Data Privately...');
        const targetRsIds = collectLookupTargetRsIds(activeTemplate);
        const parsedGenome = await parseRawGenomeFile(file, {
          fileName: file.name,
          targetRsIds,
          onProgress: (count) => setVariantsScanned(count),
        });

        const freshFlips = new Set<string>();
        setGenome(parsedGenome);
        setManualFlipRsIds(freshFlips);
        setSearchQuery('');
        setShowOnlyStarred(false);
        setHighlightedSectionId(null);

        const fp = `${parsedGenome.genomeFingerprint}_${activeTemplate.docId}`;
        const existingStars = await loadStarredIds(fp);
        setStarredIds(existingStars);

        await saveActiveGenomeSession(parsedGenome, {
          clientLabel: clientLabel.trim() || undefined,
          manualFlipRsIds: freshFlips,
        });
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Unable to read that raw genome data file. Please select a valid 23andMe, SelfDecode, or AncestryDNA raw file.'
        );
      } finally {
        setIsWorking(false);
        setWorkStatusText(null);
        setVariantsScanned(null);
      }
    },
    [template, docTarget, clientLabel]
  );

  const handleRefreshGoogleDoc = useCallback(async () => {
    setErrorMessage(null);
    setIsLoadingDoc(true);
    try {
      const refreshed = await loadGoogleDocWithFallback(docTarget);
      setTemplate(refreshed);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not refresh the Google Doc lookup sheet.'
      );
    } finally {
      setIsLoadingDoc(false);
    }
  }, [docTarget]);

  const handleChangeDocTarget = useCallback(
    async (nextTarget: ParsedGoogleDocTarget) => {
      setDocTarget(nextTarget);
      setErrorMessage(null);
      if (!genome) {
        setTemplate(null);
        return;
      }
      setIsLoadingDoc(true);
      try {
        const nextDoc = await loadGoogleDocWithFallback(nextTarget);
        setTemplate(nextDoc);
        const fp = `${genome.genomeFingerprint}_${nextDoc.docId}`;
        const stars = await loadStarredIds(fp);
        setStarredIds(stars);
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Could not load that Google Doc. Verify its Share setting is "Anyone with the link: Viewer" or upload a .docx export.'
        );
      } finally {
        setIsLoadingDoc(false);
      }
    },
    [genome]
  );

  const handleUploadDocxFallback = useCallback(
    async (file: File) => {
      setErrorMessage(null);
      setIsLoadingDoc(true);
      try {
        const buf = await file.arrayBuffer();
        const parsedDoc = await parseLookupDocxBytes(new Uint8Array(buf), {
          docId: docTarget.docId,
          sourceUrl: docTarget.canonicalUrl,
          sourceKind: 'uploaded-docx',
        });
        setTemplate(parsedDoc);
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to parse that .docx lookup sheet.'
        );
      } finally {
        setIsLoadingDoc(false);
      }
    },
    [docTarget]
  );

  const handleSignInGoogleDoc = useCallback(async () => {
    if (!coachConfig.googleOAuthClientId) return;
    setErrorMessage(null);
    setIsLoadingDoc(true);
    try {
      const livePrivateDoc = await fetchPrivateGoogleDocViaOAuth({
        clientId: coachConfig.googleOAuthClientId,
        target: docTarget,
      });
      setTemplate(livePrivateDoc);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Google Sign-In for Google Docs was cancelled or failed.'
      );
    } finally {
      setIsLoadingDoc(false);
    }
  }, [coachConfig.googleOAuthClientId, docTarget]);

  const handleToggleStar = useCallback(
    (id: string) => {
      setStarredIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
        }
        if (report) {
          saveStarredIds(report.reportFingerprint, next);
        }
        return next;
      });
    },
    [report]
  );

  const handleToggleManualStrandFlip = useCallback(
    (rsId: string) => {
      const key = rsId.toLowerCase();
      setManualFlipRsIds((prev) => {
        const next = new Set(prev);
        if (next.has(key)) {
          next.delete(key);
        } else {
          next.add(key);
        }
        if (genome) {
          saveActiveGenomeSession(genome, {
            clientLabel: clientLabel.trim() || undefined,
            manualFlipRsIds: next,
          });
        }
        return next;
      });
    },
    [genome, clientLabel]
  );

  const handleJumpToSection = useCallback((item: ScoredSummaryItem) => {
    const el = document.getElementById(`annotated-section-${item.id}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setHighlightedSectionId(item.id);
      if (highlightTimerRef.current) {
        window.clearTimeout(highlightTimerRef.current);
      }
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedSectionId(null);
      }, 2800);
    }
  }, []);

  const handleBackToSummary = useCallback(() => {
    if (summaryTopRef.current) {
      summaryTopRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const handleSwitchGenomeFile = useCallback(() => {
    setGenome(null);
    setErrorMessage(null);
  }, []);

  const handleForgetLocalData = useCallback(async () => {
    await clearAllLocalSessionData(report?.reportFingerprint);
    setGenome(null);
    setStarredIds(new Set());
    setManualFlipRsIds(new Set());
    setClientLabel('');
    setErrorMessage(null);
  }, [report]);

  const scoredResult = useMemo(() => {
    if (!report) {
      return {
        items: [],
        hiddenByMinSnpsCount: 0,
        totalBeforeFilters: 0,
        maxWeightedCountScale: 1,
      };
    }
    return scoreAndSortSections({
      viewMode,
      articles: report.articles,
      topics: report.topics,
      controls,
      topicFilterId: 'ALL',
      searchQuery,
      onlyStarredIds: showOnlyStarred ? starredIds : null,
    });
  }, [report, controls, searchQuery, showOnlyStarred, starredIds]);

  const auditSummary = useMemo(
    () => formatControlsAuditSummary(controls, viewMode),
    [controls]
  );

  const handleExportCsv = useCallback(async () => {
    if (!report) return;
    const csv = generateSummaryCsv({
      report,
      items: scoredResult.items,
      starredIds,
      controls,
      viewMode,
    });
    const baseName = report.clientLabel
      ? `${BRANDING.defaultFilenamePrefix}_${report.clientLabel.replace(/[^a-zA-Z0-9]+/g, '-')}.csv`
      : `${BRANDING.defaultFilenamePrefix}.csv`;
    await saveFileToLocalDisk(csv, baseName, 'text/csv;charset=utf-8');
  }, [report, scoredResult.items, starredIds, controls]);

  const noopReloadHandle = useCallback(async () => null, []);

  return (
    <div className="app-shell">
      <HeaderBar textSize={textSize} onChangeTextSize={setTextSize} />

      <main className="main-content">
        <div className="container">
          {isRestoring ? (
            <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-secondary)' }}>
              Checking saved genome session on this device...
            </div>
          ) : !annotatedBundle || !report || !genome || !template ? (
            <RawGenomeDropHero
              isWorking={isWorking}
              statusText={workStatusText}
              variantsScanned={variantsScanned}
              errorMessage={errorMessage}
              coachConfiguredLabel={coachConfig.driveFolderUrl ? coachConfig.coachLabel : null}
              docTarget={docTarget}
              clientLabel={clientLabel}
              onChangeClientLabel={setClientLabel}
              onChangeDocTarget={handleChangeDocTarget}
              onSelectGenomeFile={handleSelectGenomeFile}
            />
          ) : (
            <>
              {/* Active Google Doc Source & Live Sync Bar */}
              <GoogleDocSourceBar
                template={template}
                docTarget={docTarget}
                isLoadingDoc={isLoadingDoc}
                googleOAuthClientId={coachConfig.googleOAuthClientId}
                onRefreshDoc={handleRefreshGoogleDoc}
                onChangeDocTarget={handleChangeDocTarget}
                onUploadDocxFallback={handleUploadDocxFallback}
                onSignInGoogleDoc={handleSignInGoogleDoc}
              />

              {errorMessage && (
                <div className="alert-banner" role="alert">
                  <div>{errorMessage}</div>
                </div>
              )}

              {/* Prioritized Table-of-Contents Summary Overview & Primary Action Bar */}
              <section
                ref={summaryTopRef}
                id="prioritized-summary-top"
                className="report-overview-banner"
                aria-label="Prioritized summary and actions"
                style={{ scrollMarginTop: '5.5rem' }}
              >
                <div>
                  <h2 style={{ fontSize: '1.45rem' }}>
                    Prioritized Summary &amp; Table of Contents
                    {report.clientLabel ? ` — ${report.clientLabel}` : ''}
                  </h2>
                  <div className="report-meta-chips">
                    <span className="meta-chip">
                      Genome: {genome.fileName} ({genome.platform})
                    </span>
                    {genome.genomeDateLabel && (
                      <span className="meta-chip">Dated: {genome.genomeDateLabel}</span>
                    )}
                    <span className="meta-chip">
                      {genome.totalVariantsScanned.toLocaleString()} Markers in File
                    </span>
                    <span className="meta-chip">
                      {report.overallCounts.calledCount} Risk-Scored SNPs (
                      {report.overallCounts.homozygousCount} 2-Risk,{' '}
                      {report.overallCounts.heterozygousCount} 1-Risk)
                    </span>
                    {(report.overallCounts.studyCalledCount ?? 0) > 0 && (
                      <span className="meta-chip">
                        {report.overallCounts.studyCalledCount} Study-Only Matched
                      </span>
                    )}
                    {((report.overallCounts.uncalledCount ?? 0) +
                      (report.overallCounts.studyUncalledCount ?? 0)) >
                      0 && (
                      <span className="meta-chip">
                        {(report.overallCounts.uncalledCount ?? 0) +
                          (report.overallCounts.studyUncalledCount ?? 0)}{' '}
                        Untested (--)
                      </span>
                    )}
                  </div>
                </div>

                <div className="report-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setIsSaveModalOpen(true)}
                  >
                    <Download size={18} aria-hidden="true" />
                    <span>Save Annotated PDF</span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setIsShareModalOpen(true)}
                  >
                    <Share2 size={18} aria-hidden="true" />
                    <span>Share with Coach</span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleExportCsv}
                    title="Export prioritized pathway summary as a spreadsheet (.csv)"
                  >
                    <FileSpreadsheet size={18} aria-hidden="true" />
                    <span>CSV</span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => window.print()}
                    title="Print prioritized summary and annotated lookup tables"
                  >
                    <Printer size={18} aria-hidden="true" />
                    <span>Print</span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={handleSwitchGenomeFile}
                    title="Select a different 23andMe, SelfDecode, or AncestryDNA raw data file"
                  >
                    <FolderOpen size={18} aria-hidden="true" />
                    <span>Switch Genome File</span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={handleForgetLocalData}
                    title="Remove saved genome data from this browser"
                  >
                    <Trash2 size={18} aria-hidden="true" />
                    <span>Clear Saved Data</span>
                  </button>
                </div>
              </section>

              {/* Print-Only Active Slider Audit Trail */}
              <div className="print-only-audit">
                <strong>{auditSummary.headline}</strong>
                <div>{auditSummary.detailLines.join('  •  ')}</div>
              </div>

              {/* Hidden-by-Default Sorting & Focus Control Panel */}
              <FocusControlPanel
                controls={controls}
                hiddenByMinSnpsCount={scoredResult.hiddenByMinSnpsCount}
                onChangeControls={setControls}
              />

              {/* Search & Coaching Focus List Filter (flat pathway sections, no sub-articles) */}
              <SummaryToolbar
                viewMode={viewMode}
                articleTotal={report.articles.length}
                topicTotal={report.topics.length}
                topics={report.topics}
                topicFilterId="ALL"
                searchQuery={searchQuery}
                starredCount={starredIds.size}
                showOnlyStarred={showOnlyStarred}
                flatSectionsOnly={true}
                onChangeViewMode={() => undefined}
                onChangeTopicFilter={() => undefined}
                onChangeSearchQuery={setSearchQuery}
                onToggleShowOnlyStarred={() => setShowOnlyStarred((v) => !v)}
              />

              {/* Prioritized Pathway Summary Entries (1-click jump to annotated pathway below) */}
              <SummaryList
                items={scoredResult.items}
                starredIds={starredIds}
                includeUncalledInDenominator={controls.includeUncalledInDenominator}
                isLookupMode={true}
                onToggleStar={handleToggleStar}
                onJumpToSection={handleJumpToSection}
              />

              {/* Full Annotated Google Doc Lookup Sheet */}
              <AnnotatedLookupSectionView
                bundle={annotatedBundle}
                starredIds={starredIds}
                highlightedSectionId={highlightedSectionId}
                manualFlipRsIds={manualFlipRsIds}
                onToggleStar={handleToggleStar}
                onToggleManualStrandFlip={handleToggleManualStrandFlip}
                onBackToSummary={handleBackToSummary}
              />
            </>
          )}
        </div>
      </main>

      <footer className="site-footer">
        <div className="container">
          <FeedbackSupportBlock />
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: '1rem',
              flexWrap: 'wrap',
            }}
          >
            <span>
              <strong>{BRANDING.brandName}</strong> ({BRANDING.domainName}) —{' '}
              {BRANDING.footerDisclaimer}
            </span>
            <span>100% Client-Side Local Genome Processing</span>
          </div>
        </div>
      </footer>

      {isSaveModalOpen && report && annotatedBundle && (
        <SavePdfDialog
          report={report}
          pdfBytes={null}
          annotatedBundle={annotatedBundle}
          scoredItems={scoredResult.items}
          starredIds={starredIds}
          controls={controls}
          viewMode={viewMode}
          searchQuery={searchQuery}
          onRequestReloadHandle={noopReloadHandle}
          onClose={() => setIsSaveModalOpen(false)}
        />
      )}

      {isShareModalOpen && report && annotatedBundle && (
        <CoachShareDialog
          report={report}
          pdfBytes={null}
          annotatedBundle={annotatedBundle}
          scoredItems={scoredResult.items}
          starredIds={starredIds}
          controls={controls}
          viewMode={viewMode}
          searchQuery={searchQuery}
          coachConfig={coachConfig}
          onUpdateCoachConfig={setCoachConfig}
          onRequestReloadHandle={noopReloadHandle}
          onClose={() => setIsShareModalOpen(false)}
        />
      )}
    </div>
  );
};
