import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, X } from 'lucide-react';
import { generateAnnotatedLookupPdf } from '../domain/annotatedLookupPdfGenerator';
import { AnnotatedLookupBundle } from '../domain/lookupTypes';
import {
  buildSensibleDefaultFilename,
  generateSummaryPdf,
  PdfExportMode,
} from '../domain/pdfGenerator';
import { formatControlsAuditSummary } from '../domain/scoring';
import {
  ParsedReport,
  ScoredSummaryItem,
  ScoringControls,
  SummaryViewMode,
} from '../domain/types';
import { saveFileToLocalDisk } from '../services/storage';

interface SavePdfDialogProps {
  report: ParsedReport;
  pdfBytes: Uint8Array | null;
  annotatedBundle?: AnnotatedLookupBundle | null;
  scoredItems: ScoredSummaryItem[];
  starredIds: Set<string>;
  controls: ScoringControls;
  viewMode: SummaryViewMode;
  searchQuery: string;
  onRequestReloadHandle: () => Promise<Uint8Array | null>;
  onClose: () => void;
}

export const SavePdfDialog: React.FC<SavePdfDialogProps> = ({
  report,
  pdfBytes,
  annotatedBundle = null,
  scoredItems,
  starredIds,
  controls,
  viewMode,
  searchQuery,
  onRequestReloadHandle,
  onClose,
}) => {
  const [exportMode, setExportMode] = useState<PdfExportMode>('combined');
  const [fileName, setFileName] = useState<string>(() =>
    buildSensibleDefaultFilename(report, 'combined')
  );
  const [userEditedName, setUserEditedName] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!userEditedName) {
      setFileName(buildSensibleDefaultFilename(report, exportMode));
    }
  }, [exportMode, report, userEditedName]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const audit = formatControlsAuditSummary(controls, viewMode);

  const handleSave = async () => {
    setErrorMsg(null);
    setSavedNotice(null);
    setIsGenerating(true);

    try {
      const cleanName = fileName.trim().endsWith('.pdf')
        ? fileName.trim()
        : `${fileName.trim() || 'InnerLiberty-Summary'}.pdf`;

      let outBytes: Uint8Array;
      if (annotatedBundle) {
        const generated = await generateAnnotatedLookupPdf({
          bundle: annotatedBundle,
          scoredItems,
          starredIds,
          controls,
          viewMode,
          searchQuery,
          mode: exportMode,
        });
        outBytes = generated.pdfBytes;
      } else {
        let activeBytes = pdfBytes;
        if (exportMode === 'combined' && !activeBytes) {
          activeBytes = await onRequestReloadHandle();
          if (!activeBytes) {
            throw new Error(
              'Original PDF bytes are needed to build the combined PDF. Please re-select your PDF file or choose "Summary Pages Only".'
            );
          }
        }

        const generated = await generateSummaryPdf({
          originalPdfBytes: activeBytes ?? new Uint8Array(),
          report,
          scoredItems,
          starredIds,
          controls,
          viewMode,
          searchQuery,
          mode: exportMode,
        });
        outBytes = generated.pdfBytes;
      }

      const res = await saveFileToLocalDisk(outBytes, cleanName, 'application/pdf');
      if (res.saved) {
        setSavedNotice(`Saved "${res.finalFileName}" to your computer.`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate PDF.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-pdf-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <h3 id="save-pdf-title" style={{ fontSize: '1.25rem' }}>
            Save Summary PDF to Your Computer
          </h3>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X size={20} />
          </button>
        </div>

        <div className="modal-body">
          {errorMsg && (
            <div className="alert-banner" role="alert">
              {errorMsg}
            </div>
          )}

          {savedNotice && (
            <div
              style={{
                background: 'var(--protective-soft)',
                border: '1.5px solid var(--protective-solid)',
                color: 'var(--protective-text)',
                borderRadius: '0.7rem',
                padding: '0.85rem 1rem',
                marginBottom: '1rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.55rem',
                fontWeight: 600,
              }}
            >
              <CheckCircle2 size={20} />
              <span>{savedNotice}</span>
            </div>
          )}

          <div style={{ marginBottom: '1.15rem' }}>
            <span className="field-label">1. Choose Document Format</span>
            <label className={`radio-card ${exportMode === 'combined' ? 'selected' : ''}`}>
              <input
                type="radio"
                name="pdf-export-mode"
                checked={exportMode === 'combined'}
                onChange={() => setExportMode('combined')}
                style={{ marginTop: '0.25rem', width: '1.2rem', height: '1.2rem' }}
              />
              <div>
                <strong>
                  {annotatedBundle
                    ? 'Complete Annotated Lookup Document + Prioritized Summary (Recommended)'
                    : 'Complete Report + Clickable Grand Summary (Recommended)'}
                </strong>
                <div style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                  {annotatedBundle
                    ? `Places your prioritized Table-of-Contents summary at the front with 1-click links to all ${annotatedBundle.annotatedSections.length} pathway tables annotated with your alleles and risk status.`
                    : `Inserts your Grand Summary right at the front of your ${report.totalPages}-page report with 1-click links and bookmarks to every section.`}
                </div>
              </div>
            </label>

            <label className={`radio-card ${exportMode === 'summary-only' ? 'selected' : ''}`}>
              <input
                type="radio"
                name="pdf-export-mode"
                checked={exportMode === 'summary-only'}
                onChange={() => setExportMode('summary-only')}
                style={{ marginTop: '0.25rem', width: '1.2rem', height: '1.2rem' }}
              />
              <div>
                <strong>Prioritized Summary Pages Only (Compact for Paper Printing)</strong>
                <div style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                  {annotatedBundle
                    ? 'Saves just the prioritized Table-of-Contents summary pages without the detailed pathway tables.'
                    : `Saves just the short summary pages without attaching the ${report.totalPages} original pages.`}
                </div>
              </div>
            </label>
          </div>

          <div style={{ marginBottom: '1.15rem' }}>
            <label htmlFor="save-filename-input" className="field-label">
              2. File Name (Edit if you like)
            </label>
            <input
              id="save-filename-input"
              type="text"
              className="text-input"
              value={fileName}
              onChange={(e) => {
                setFileName(e.target.value);
                setUserEditedName(true);
              }}
            />
          </div>

          <div
            style={{
              background: 'var(--bg-subtle)',
              borderRadius: '0.7rem',
              padding: '0.85rem 1rem',
              border: '1px solid var(--border-subtle)',
              fontSize: '0.86rem',
            }}
          >
            <strong>Settings Recorded on Page 1 of PDF (Audit Trail):</strong>
            <ul style={{ margin: '0.4rem 0 0', paddingLeft: '1.2rem', color: 'var(--text-secondary)' }}>
              {audit.detailLines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={isGenerating}
            onClick={handleSave}
          >
            <Download size={18} aria-hidden="true" />
            <span>{isGenerating ? 'Creating PDF...' : 'Save PDF to Computer'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
