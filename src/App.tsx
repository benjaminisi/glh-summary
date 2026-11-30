import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  FolderOpen,
  Printer,
  Share2,
  Trash2,
} from 'lucide-react';
import { applyBrandTheme } from './branding/applyBrandTheme';
import { BRANDING } from './branding/branding.config';
import { CoachShareDialog } from './components/CoachShareDialog';
import { FeedbackSupportBlock } from './components/FeedbackSupportBlock';
import { FileDropHero } from './components/FileDropHero';
import { FocusControlPanel } from './components/FocusControlPanel';
import { HeaderBar } from './components/HeaderBar';
import { PdfSectionViewerModal } from './components/PdfSectionViewerModal';
import { SavePdfDialog } from './components/SavePdfDialog';
import { SummaryList } from './components/SummaryList';
import { SummaryToolbar } from './components/SummaryToolbar';
import { generateSummaryCsv } from './domain/csvExporter';
import { parseGeneticReportPdf } from './domain/pdfParser';
import { formatControlsAuditSummary, scoreAndSortSections } from './domain/scoring';
import {
  ParsedReport,
  ScoredSummaryItem,
  ScoringControls,
  SummaryViewMode,
  TextComfortSize,
} from './domain/types';
import {
  resolveCoachShareConfig,
  ResolvedCoachShareConfig,
} from './services/googleDriveShare';
import {
  clearAllLocalSessionData,
  loadStarredIds,
  loadUiPreferences,
  reloadPdfFromStoredHandle,
  restoreActiveReportSession,
  saveActiveReportSession,
  saveFileToLocalDisk,
  saveStarredIds,
  saveUiPreferences,
} from './services/storage';

export const App: React.FC = () => {
  const initialPrefs = useMemo(() => loadUiPreferences(), []);

  const [textSize, setTextSize] = useState<TextComfortSize>(initialPrefs.textSize);
  const [controls, setControls] = useState<ScoringControls>(initialPrefs.controls);
  const [viewMode, setViewMode] = useState<SummaryViewMode>(initialPrefs.viewMode);

  const [coachConfig, setCoachConfig] = useState<ResolvedCoachShareConfig>(() =>
    resolveCoachShareConfig()
  );

  const [report, setReport] = useState<ParsedReport | null>(null);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [hasStoredHandle, setHasStoredHandle] = useState<boolean>(false);
  const [starredIds, setStarredIds] = useState<Set<string>>(new Set());

  const [isRestoring, setIsRestoring] = useState<boolean>(true);
  const [isParsing, setIsParsing] = useState<boolean>(false);
  const [parseProgress, setParseProgress] = useState<{ current: number; total: number } | null>(
    null
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [topicFilterId, setTopicFilterId] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showOnlyStarred, setShowOnlyStarred] = useState<boolean>(false);

  const [activeViewerItem, setActiveViewerItem] = useState<ScoredSummaryItem | null>(null);
  const [isSaveModalOpen, setIsSaveModalOpen] = useState<boolean>(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState<boolean>(false);

  useEffect(() => {
    applyBrandTheme(BRANDING);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-comfort-size', textSize);
    saveUiPreferences({ textSize, controls, viewMode });
  }, [textSize, controls, viewMode]);

  useEffect(() => {
    let mounted = true;
    restoreActiveReportSession()
      .then(async (restored) => {
        if (!mounted || !restored) return;
        setReport(restored.report);
        setPdfBytes(restored.pdfBytes);
        setHasStoredHandle(restored.hasFileHandle);
        const stars = await loadStarredIds(restored.report.reportFingerprint);
        if (mounted) {
          setStarredIds(stars);
        }
      })
      .finally(() => {
        if (mounted) setIsRestoring(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleSelectFile = useCallback(
    async (file: File, handle?: FileSystemFileHandle | null) => {
      setErrorMessage(null);
      setIsParsing(true);
      setParseProgress(null);

      try {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        const parsed = await parseGeneticReportPdf(bytes, {
          fileName: file.name,
          onProgress: (current, total) => setParseProgress({ current, total }),
        });

        if (parsed.articles.length === 0) {
          throw new Error(
            'No Genetic Lifehacks "Article:" SNP tables were found in this PDF. Please verify you selected your Genes Interpretation Summary PDF.'
          );
        }

        setReport(parsed);
        setPdfBytes(bytes);
        setHasStoredHandle(Boolean(handle));
        setTopicFilterId('ALL');
        setSearchQuery('');
        setShowOnlyStarred(false);

        const existingStars = await loadStarredIds(parsed.reportFingerprint);
        setStarredIds(existingStars);
        await saveActiveReportSession(bytes, parsed, handle);
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Unable to read that PDF file. Please choose a valid PDF report.'
        );
      } finally {
        setIsParsing(false);
        setParseProgress(null);
      }
    },
    []
  );

  const handleRequestReloadHandle = useCallback(async (): Promise<Uint8Array | null> => {
    const reloaded = await reloadPdfFromStoredHandle();
    if (reloaded) {
      setPdfBytes(reloaded);
    }
    return reloaded;
  }, []);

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

  const handleSwitchPdf = useCallback(() => {
    setReport(null);
    setPdfBytes(null);
    setErrorMessage(null);
  }, []);

  const handleForgetLocalData = useCallback(async () => {
    await clearAllLocalSessionData(report?.reportFingerprint);
    setReport(null);
    setPdfBytes(null);
    setStarredIds(new Set());
    setHasStoredHandle(false);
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
      topicFilterId,
      searchQuery,
      onlyStarredIds: showOnlyStarred ? starredIds : null,
    });
  }, [report, viewMode, controls, topicFilterId, searchQuery, showOnlyStarred, starredIds]);

  // Also compute the unfiltered scored list for complete PDF saving/sharing when no search is intended,
  // or pass scoredResult.items so what the user sees matches what they export!
  const auditSummary = useMemo(
    () => formatControlsAuditSummary(controls, viewMode),
    [controls, viewMode]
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
  }, [report, scoredResult.items, starredIds, controls, viewMode]);

  return (
    <div className="app-shell">
      <HeaderBar textSize={textSize} onChangeTextSize={setTextSize} />

      <main className="main-content">
        <div className="container">
          {isRestoring ? (
            <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-secondary)' }}>
              Checking saved session on this device...
            </div>
          ) : !report ? (
            <FileDropHero
              isParsing={isParsing}
              parseProgress={parseProgress}
              errorMessage={errorMessage}
              coachConfiguredLabel={
                coachConfig.driveFolderUrl ? coachConfig.coachLabel : null
              }
              onSelectFile={handleSelectFile}
            />
          ) : (
            <>
              {/* Overview & Primary Action Bar */}
              <section className="report-overview-banner" aria-label="Loaded report summary">
                <div>
                  <h2 style={{ fontSize: '1.45rem' }}>
                    Grand Summary of Genomic Hot Spots
                    {report.clientLabel ? ` — ${report.clientLabel}` : ''}
                  </h2>
                  <div className="report-meta-chips">
                    <span className="meta-chip">File: {report.fileName}</span>
                    <span className="meta-chip">{report.totalPages} Pages</span>
                    <span className="meta-chip">{report.articles.length} Sections</span>
                    <span className="meta-chip">
                      {report.overallCounts.calledCount} Measured SNPs (
                      {report.overallCounts.homozygousCount} 2-Risk,{' '}
                      {report.overallCounts.heterozygousCount} 1-Risk)
                    </span>
                    {report.overallCounts.uncalledCount > 0 && (
                      <span className="meta-chip">
                        {report.overallCounts.uncalledCount} Untested (--)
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
                    <span>Save Summary PDF</span>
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
                    title="Export summary table as a spreadsheet (.csv)"
                  >
                    <FileSpreadsheet size={18} aria-hidden="true" />
                    <span>CSV</span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => window.print()}
                    title="Print this summary list"
                  >
                    <Printer size={18} aria-hidden="true" />
                    <span>Print</span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={handleSwitchPdf}
                    title="Open a different PDF report"
                  >
                    <FolderOpen size={18} aria-hidden="true" />
                    <span>Switch PDF</span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={handleForgetLocalData}
                    title="Remove saved report data from this browser"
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

              {/* Parser Warnings (e.g., if printed without background colors) */}
              {report.warnings.map((w) => (
                <div key={w} className="alert-banner" role="status">
                  <AlertTriangle size={22} style={{ flexShrink: 0, marginTop: '0.1rem' }} />
                  <div>{w}</div>
                </div>
              ))}

              {/* Hidden-by-Default Sorting & Focus Control Panel */}
              <FocusControlPanel
                controls={controls}
                hiddenByMinSnpsCount={scoredResult.hiddenByMinSnpsCount}
                onChangeControls={setControls}
              />

              {/* View Mode Toggle, Search, Topic Filter, & Focus List Filter */}
              <SummaryToolbar
                viewMode={viewMode}
                articleTotal={report.articles.length}
                topicTotal={report.topics.length}
                topics={report.topics}
                topicFilterId={topicFilterId}
                searchQuery={searchQuery}
                starredCount={starredIds.size}
                showOnlyStarred={showOnlyStarred}
                onChangeViewMode={(m) => {
                  setViewMode(m);
                  setShowOnlyStarred(false);
                }}
                onChangeTopicFilter={setTopicFilterId}
                onChangeSearchQuery={setSearchQuery}
                onToggleShowOnlyStarred={() => setShowOnlyStarred((v) => !v)}
              />

              {/* Ranked Summary Entries */}
              <SummaryList
                items={scoredResult.items}
                starredIds={starredIds}
                includeUncalledInDenominator={controls.includeUncalledInDenominator}
                onToggleStar={handleToggleStar}
                onJumpToSection={(item) => setActiveViewerItem(item)}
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
            <span>100% Client-Side Local Processing</span>
          </div>
        </div>
      </footer>

      {activeViewerItem && report && (
        <PdfSectionViewerModal
          item={activeViewerItem}
          pdfBytes={pdfBytes}
          totalPages={report.totalPages}
          hasStoredFileHandle={hasStoredHandle}
          onRequestReloadHandle={handleRequestReloadHandle}
          onClose={() => setActiveViewerItem(null)}
        />
      )}

      {isSaveModalOpen && report && (
        <SavePdfDialog
          report={report}
          pdfBytes={pdfBytes}
          scoredItems={scoredResult.items}
          starredIds={starredIds}
          controls={controls}
          viewMode={viewMode}
          searchQuery={searchQuery}
          onRequestReloadHandle={handleRequestReloadHandle}
          onClose={() => setIsSaveModalOpen(false)}
        />
      )}

      {isShareModalOpen && report && (
        <CoachShareDialog
          report={report}
          pdfBytes={pdfBytes}
          scoredItems={scoredResult.items}
          starredIds={starredIds}
          controls={controls}
          viewMode={viewMode}
          searchQuery={searchQuery}
          coachConfig={coachConfig}
          onUpdateCoachConfig={setCoachConfig}
          onRequestReloadHandle={handleRequestReloadHandle}
          onClose={() => setIsShareModalOpen(false)}
        />
      )}
    </div>
  );
};
