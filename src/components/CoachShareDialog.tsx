import React, { useEffect, useState } from 'react';
import {
  Check,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  Link2,
  Share2,
  X,
} from 'lucide-react';
import { generateAnnotatedLookupPdf } from '../domain/annotatedLookupPdfGenerator';
import { AnnotatedLookupBundle } from '../domain/lookupTypes';
import { buildSensibleDefaultFilename, generateSummaryPdf } from '../domain/pdfGenerator';
import { formatControlsAuditSummary } from '../domain/scoring';
import {
  ParsedReport,
  ScoredSummaryItem,
  ScoringControls,
  SummaryViewMode,
} from '../domain/types';
import {
  buildCoachShareMessage,
  buildCoachStartupUrl,
  normalizeGoogleDriveFolderInput,
  ResolvedCoachShareConfig,
  uploadPdfViaAppsScriptDropbox,
  uploadPdfViaGoogleOAuth,
} from '../services/googleDriveShare';
import { saveFileToLocalDisk, saveStoredCoachOverrides } from '../services/storage';

interface CoachShareDialogProps {
  report: ParsedReport;
  pdfBytes: Uint8Array | null;
  annotatedBundle?: AnnotatedLookupBundle | null;
  scoredItems: ScoredSummaryItem[];
  starredIds: Set<string>;
  controls: ScoringControls;
  viewMode: SummaryViewMode;
  searchQuery: string;
  coachConfig: ResolvedCoachShareConfig;
  onUpdateCoachConfig: (updated: ResolvedCoachShareConfig) => void;
  onRequestReloadHandle: () => Promise<Uint8Array | null>;
  onClose: () => void;
}

export const CoachShareDialog: React.FC<CoachShareDialogProps> = ({
  report,
  pdfBytes,
  annotatedBundle = null,
  scoredItems,
  starredIds,
  controls,
  viewMode,
  searchQuery,
  coachConfig,
  onUpdateCoachConfig,
  onRequestReloadHandle,
  onClose,
}) => {
  const [folderInput, setFolderInput] = useState(coachConfig.driveFolderUrl);
  const [fileName, setFileName] = useState(() =>
    buildSensibleDefaultFilename(report, 'combined')
  );
  const [isWorking, setIsWorking] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [uploadedFileUrl, setUploadedFileUrl] = useState<string | null>(null);
  const [copiedMessage, setCopiedMessage] = useState(false);
  const [showCoachLinkBuilder, setShowCoachLinkBuilder] = useState(false);
  const [copiedCoachStartupUrl, setCopiedCoachStartupUrl] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const parsedFolder = normalizeGoogleDriveFolderInput(folderInput);
  const activeFolderUrl = parsedFolder.valid ? parsedFolder.folderUrl : '';
  const activeFolderId = parsedFolder.valid ? parsedFolder.folderId : null;

  const audit = formatControlsAuditSummary(controls, viewMode);

  const handlePersistFolderInput = (raw: string) => {
    setFolderInput(raw);
    const norm = normalizeGoogleDriveFolderInput(raw);
    if (norm.valid) {
      saveStoredCoachOverrides({
        driveFolderUrl: norm.folderUrl,
        dropboxUrl: coachConfig.dropboxUrl || undefined,
        coachLabel: coachConfig.coachLabel,
      });
      onUpdateCoachConfig({
        ...coachConfig,
        driveFolderUrl: norm.folderUrl,
        driveFolderId: norm.folderId,
      });
    }
  };

  const buildCombinedPdfBytes = async (): Promise<{ bytes: Uint8Array; cleanName: string }> => {
    const cleanName = fileName.trim().endsWith('.pdf')
      ? fileName.trim()
      : `${fileName.trim() || 'InnerLiberty-Summary'}.pdf`;

    if (annotatedBundle) {
      const { pdfBytes: outBytes } = await generateAnnotatedLookupPdf({
        bundle: annotatedBundle,
        scoredItems,
        starredIds,
        controls,
        viewMode,
        searchQuery,
        mode: 'combined',
      });
      return { bytes: outBytes, cleanName };
    }

    let activeBytes = pdfBytes;
    if (!activeBytes) {
      activeBytes = await onRequestReloadHandle();
    }

    const { pdfBytes: outBytes } = await generateSummaryPdf({
      originalPdfBytes: activeBytes ?? new Uint8Array(),
      report,
      scoredItems,
      starredIds,
      controls,
      viewMode,
      searchQuery,
      mode: activeBytes ? 'combined' : 'summary-only',
    });
    return { bytes: outBytes, cleanName };
  };

  const handleAppsScriptUpload = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setIsWorking(true);
    try {
      const { bytes, cleanName } = await buildCombinedPdfBytes();
      const result = await uploadPdfViaAppsScriptDropbox({
        dropboxUrl: coachConfig.dropboxUrl,
        pdfBytes: bytes,
        fileName: cleanName,
        folderId: activeFolderId,
        auditHeadline: audit.headline,
      });
      setUploadedFileUrl(result.fileUrl);
      setStatusMessage(`Uploaded "${result.fileName}" directly to ${coachConfig.coachLabel}'s Google Drive!`);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Direct Drive upload encountered an error.'
      );
    } finally {
      setIsWorking(false);
    }
  };

  const handleOAuthUpload = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setIsWorking(true);
    try {
      const { bytes, cleanName } = await buildCombinedPdfBytes();
      const result = await uploadPdfViaGoogleOAuth({
        clientId: coachConfig.googleOAuthClientId,
        pdfBytes: bytes,
        fileName: cleanName,
        folderId: activeFolderId,
        auditHeadline: audit.headline,
      });
      setUploadedFileUrl(result.fileUrl);
      setStatusMessage(`Uploaded "${result.fileName}" to Google Drive!`);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Google Sign-In upload was cancelled or failed.'
      );
    } finally {
      setIsWorking(false);
    }
  };

  const handleGuidedSaveAndOpenFolder = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setIsWorking(true);
    try {
      const { bytes, cleanName } = await buildCombinedPdfBytes();
      const saved = await saveFileToLocalDisk(bytes, cleanName, 'application/pdf');
      if (saved.saved) {
        if (activeFolderUrl) {
          window.open(activeFolderUrl, '_blank', 'noopener,noreferrer');
          setStatusMessage(
            `Saved "${saved.finalFileName}" and opened your coach's shared Google Drive folder in a new tab — drag the saved PDF into that folder, then copy the message below.`
          );
        } else {
          setStatusMessage(
            `Saved "${saved.finalFileName}" to your computer. Paste your coach's shared Google Drive folder link above to open it, or attach the PDF directly.`
          );
        }
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not save PDF.');
    } finally {
      setIsWorking(false);
    }
  };

  const shareLinkForMessage = uploadedFileUrl || activeFolderUrl || undefined;
  const coachMessage = buildCoachShareMessage({
    coachLabel: coachConfig.coachLabel,
    report,
    fileName,
    sharedUrl: shareLinkForMessage,
    scoredItems,
    starredIds,
    controls,
    viewMode,
  });

  const handleCopyMessage = async () => {
    await navigator.clipboard.writeText(coachMessage);
    setCopiedMessage(true);
    setTimeout(() => setCopiedMessage(false), 2500);
  };

  const coachStartupLink =
    typeof window !== 'undefined' && activeFolderUrl
      ? buildCoachStartupUrl(window.location.href, {
          driveFolderUrl: activeFolderUrl,
          dropboxUrl: coachConfig.dropboxUrl,
          coachLabel: coachConfig.coachLabel,
        })
      : '';

  const handleCopyCoachStartupUrl = async () => {
    if (!coachStartupLink) return;
    await navigator.clipboard.writeText(coachStartupLink);
    setCopiedCoachStartupUrl(true);
    setTimeout(() => setCopiedCoachStartupUrl(false), 2500);
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="coach-share-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel" style={{ maxWidth: '720px' }}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <Share2 size={21} color="var(--brand-primary)" aria-hidden="true" />
            <h3 id="coach-share-title" style={{ fontSize: '1.25rem' }}>
              Share Summary PDF with {coachConfig.coachLabel}
            </h3>
          </div>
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
          <p style={{ marginTop: 0, color: 'var(--text-secondary)' }}>
            Your shared PDF automatically includes an <strong>Audit Box on Page 1</strong> showing
            the exact slider and scoring settings active right now ({audit.headline}).
          </p>

          {errorMessage && (
            <div className="alert-banner" role="alert">
              {errorMessage}
            </div>
          )}

          {statusMessage && (
            <div
              style={{
                background: 'var(--protective-soft)',
                border: '1.5px solid var(--protective-solid)',
                color: 'var(--protective-text)',
                borderRadius: '0.7rem',
                padding: '0.85rem 1rem',
                marginBottom: '1rem',
                fontWeight: 600,
              }}
            >
              <div>{statusMessage}</div>
              {uploadedFileUrl && (
                <a
                  href={uploadedFileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    marginTop: '0.4rem',
                    color: 'var(--protective-text)',
                    fontWeight: 700,
                  }}
                >
                  <span>Open Uploaded File in Google Drive</span>
                  <ExternalLink size={15} />
                </a>
              )}
            </div>
          )}

          {/* Step 1: File Name & Coach Drive Folder URL */}
          <div style={{ marginBottom: '1rem' }}>
            <label htmlFor="coach-filename-input" className="field-label">
              1. Summary PDF File Name
            </label>
            <input
              id="coach-filename-input"
              type="text"
              className="text-input"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
            />
          </div>

          <div style={{ marginBottom: '1.15rem' }}>
            <label htmlFor="coach-folder-input" className="field-label">
              2. Shared Writable Google Drive Folder URL
            </label>
            <input
              id="coach-folder-input"
              type="url"
              className="text-input"
              placeholder="https://drive.google.com/drive/folders/YOUR_SHARED_FOLDER_ID"
              value={folderInput}
              onChange={(e) => handlePersistFolderInput(e.target.value)}
            />
            {!parsedFolder.valid && folderInput.trim() !== '' && (
              <div style={{ color: '#9e2a0b', fontSize: '0.84rem', marginTop: '0.3rem', fontWeight: 600 }}>
                Please enter a valid https://drive.google.com/drive/folders/... link.
              </div>
            )}
          </div>

          {/* Step 2: Deposit Actions */}
          <div
            style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '0.8rem',
              padding: '1rem 1.1rem',
              marginBottom: '1.2rem',
            }}
          >
            <strong style={{ display: 'block', marginBottom: '0.6rem' }}>
              3. Deposit PDF into Google Drive
            </strong>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem' }}>
              {coachConfig.dropboxUrl && (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={isWorking}
                  onClick={handleAppsScriptUpload}
                >
                  <CloudUpload size={18} aria-hidden="true" />
                  <span>
                    {isWorking ? 'Uploading to Drive...' : '1-Click Upload to Coach Drive'}
                  </span>
                </button>
              )}

              {coachConfig.googleOAuthClientId && (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={isWorking}
                  onClick={handleOAuthUpload}
                >
                  <CloudUpload size={18} aria-hidden="true" />
                  <span>
                    {isWorking ? 'Uploading...' : 'Upload via Google Sign-In'}
                  </span>
                </button>
              )}

              <button
                type="button"
                className={
                  !coachConfig.dropboxUrl && !coachConfig.googleOAuthClientId
                    ? 'btn btn-primary'
                    : 'btn btn-secondary'
                }
                disabled={isWorking}
                onClick={handleGuidedSaveAndOpenFolder}
              >
                <Download size={18} aria-hidden="true" />
                <span>
                  {activeFolderUrl
                    ? 'Save PDF & Open Shared Drive Folder'
                    : 'Save Audited PDF to Computer'}
                </span>
              </button>

              {activeFolderUrl && (
                <a
                  href={activeFolderUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-secondary"
                >
                  <span>Open Drive Folder</span>
                  <ExternalLink size={16} aria-hidden="true" />
                </a>
              )}
            </div>
          </div>

          {/* Step 3: Ready-to-Copy Coach Message & Link */}
          <div style={{ marginBottom: '1rem' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.5rem',
                marginBottom: '0.4rem',
              }}
            >
              <label htmlFor="coach-ready-msg" className="field-label" style={{ margin: 0 }}>
                4. Message & Link to Send Your Health Coach
              </label>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleCopyMessage}
                style={{ minHeight: '2.25rem', padding: '0.35rem 0.8rem' }}
              >
                {copiedMessage ? (
                  <>
                    <Check size={17} color="var(--protective-solid)" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy size={17} />
                    <span>Copy Message & Link</span>
                  </>
                )}
              </button>
            </div>
            <textarea
              id="coach-ready-msg"
              className="textarea-input"
              rows={7}
              readOnly
              value={coachMessage}
              style={{ fontSize: '0.86rem', lineHeight: 1.45 }}
            />
          </div>

          {/* Optional Helper for Coaches: Create Pre-Configured Client Startup Link (?driveFolder=...) */}
          <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '0.8rem' }}>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ padding: '0.3rem 0.5rem', fontSize: '0.85rem' }}
              onClick={() => setShowCoachLinkBuilder((v) => !v)}
            >
              <Link2 size={16} />
              <span>
                {showCoachLinkBuilder
                  ? 'Hide Health Coach Link Builder'
                  : 'For Health Coaches: Copy a Client Startup Link with This Drive Folder Pre-Set'}
              </span>
            </button>

            {showCoachLinkBuilder && (
              <div
                style={{
                  marginTop: '0.55rem',
                  padding: '0.8rem',
                  borderRadius: '0.65rem',
                  background: 'var(--bg-subtle)',
                  fontSize: '0.85rem',
                }}
              >
                {coachStartupLink ? (
                  <>
                    <p style={{ margin: '0 0 0.45rem', color: 'var(--text-secondary)' }}>
                      Send this URL to clients so this app opens with your Google Drive folder
                      automatically configured via <code>?driveFolder=...</code>:
                    </p>
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <input
                        type="text"
                        readOnly
                        className="text-input"
                        style={{ flex: 1, fontSize: '0.82rem' }}
                        value={coachStartupLink}
                      />
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={handleCopyCoachStartupUrl}
                      >
                        {copiedCoachStartupUrl ? 'Copied Link!' : 'Copy Client Link'}
                      </button>
                    </div>
                  </>
                ) : (
                  <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
                    Enter a valid Google Drive folder URL in Step 2 above to generate your reusable
                    client startup link.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
