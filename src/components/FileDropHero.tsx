import React, { useRef, useState } from 'react';
import { FileText, FolderOpen, Lock, Sparkles } from 'lucide-react';
import { BRANDING } from '../branding/branding.config';

interface OpenPickerWindow {
  showOpenFilePicker?: (options: {
    multiple?: boolean;
    types?: Array<{ description: string; accept: Record<string, string[]> }>;
  }) => Promise<FileSystemFileHandle[]>;
}

interface FileDropHeroProps {
  isParsing: boolean;
  parseProgress: { current: number; total: number } | null;
  errorMessage: string | null;
  coachConfiguredLabel?: string | null;
  onSelectFile: (file: File, handle?: FileSystemFileHandle | null) => void;
}

export const FileDropHero: React.FC<FileDropHeroProps> = ({
  isParsing,
  parseProgress,
  errorMessage,
  coachConfiguredLabel,
  onSelectFile,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const handleBrowseClick = async () => {
    if (isParsing) return;
    const win = window as unknown as OpenPickerWindow;
    if (typeof win.showOpenFilePicker === 'function') {
      try {
        const handles = await win.showOpenFilePicker({
          multiple: false,
          types: [
            {
              description: 'Genetic Interpretation PDF Report',
              accept: { 'application/pdf': ['.pdf'] },
            },
          ],
        });
        if (handles && handles.length > 0) {
          const file = await handles[0].getFile();
          onSelectFile(file, handles[0]);
          return;
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') {
          return;
        }
        // Fall through to standard file input
      }
    }
    fileInputRef.current?.click();
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onSelectFile(file, null);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (isParsing) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onSelectFile(file, null);
    }
  };

  const pct =
    parseProgress && parseProgress.total > 0
      ? Math.round((parseProgress.current / parseProgress.total) * 100)
      : 0;

  return (
    <section className="hero-card" aria-labelledby="hero-heading">
      <div className="hero-eyebrow">
        <Sparkles size={18} aria-hidden="true" />
        <span>{BRANDING.productTitle}</span>
      </div>

      <h2 id="hero-heading" className="hero-title">
        Find Your Genomic Hot Spots in Seconds
      </h2>
      <p className="hero-lead">{BRANDING.missionStatement}</p>

      {coachConfiguredLabel && (
        <div
          style={{
            background: 'var(--brand-primary-soft)',
            border: '1px solid var(--brand-primary)',
            color: 'var(--brand-primary)',
            borderRadius: '0.65rem',
            padding: '0.7rem 1rem',
            marginBottom: '1.2rem',
            fontWeight: 600,
          }}
        >
          Ready to share with <strong>{coachConfiguredLabel}</strong> — your coach&apos;s Google Drive
          folder is pre-configured for when you&apos;re ready.
        </div>
      )}

      {errorMessage && (
        <div className="alert-banner" role="alert">
          <div>
            <strong>Could not read that file:</strong> {errorMessage}
          </div>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        onChange={handleInputChange}
        className="sr-only"
        aria-label="Choose your genes interpretation PDF"
      />

      {isParsing ? (
        <div
          className="dropzone"
          aria-live="polite"
          style={{ cursor: 'default' }}
        >
          <FileText
            size={42}
            color="var(--brand-primary)"
            style={{ marginBottom: '0.5rem' }}
            aria-hidden="true"
          />
          <h3 style={{ fontSize: '1.25rem', marginBottom: '0.35rem' }}>
            Reading Your Genetic Report Privately...
          </h3>
          <p style={{ margin: '0 0 0.75rem', color: 'var(--text-secondary)' }}>
            {parseProgress
              ? `Scanning page ${parseProgress.current} of ${parseProgress.total} (${pct}%)`
              : 'Preparing PDF reader on your computer...'}
          </p>
          <div className="progress-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="progress-fill" style={{ width: `${pct}%` }} />
          </div>
        </div>
      ) : (
        <div
          className={`dropzone ${dragOver ? 'drag-over' : ''}`}
          role="button"
          tabIndex={0}
          onClick={handleBrowseClick}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleBrowseClick();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
        >
          <FolderOpen
            size={44}
            color="var(--brand-primary)"
            style={{ marginBottom: '0.6rem' }}
            aria-hidden="true"
          />
          <div style={{ marginBottom: '0.9rem' }}>
            <span className="btn btn-primary btn-lg">
              Choose Your Genes Interpretation PDF
            </span>
          </div>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontWeight: 500 }}>
            Or drag and drop your Genetic Lifehacks &ldquo;All Topics&rdquo; PDF right here
          </p>
        </div>
      )}

      <div className="steps-grid">
        <div className="step-box">
          <div className="step-num">1</div>
          <strong>Select Your Report</strong>
          <p style={{ margin: '0.3rem 0 0', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
            Open the multi-page Genotype Summary PDF saved on your computer.
          </p>
        </div>
        <div className="step-box">
          <div className="step-num">2</div>
          <strong>Spot Key Hot Spots</strong>
          <p style={{ margin: '0.3rem 0 0', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
            Sections with the highest concentration of 2-risk-allele variants rise right to the top.
          </p>
        </div>
        <div className="step-box">
          <div className="step-num">3</div>
          <strong>Save or Share</strong>
          <p style={{ margin: '0.3rem 0 0', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
            Save a combined clickable PDF to your computer or share a copy with your health coach.
          </p>
        </div>
      </div>

      <div
        style={{
          marginTop: '1.35rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.6rem',
          color: 'var(--text-muted)',
          fontSize: '0.88rem',
        }}
      >
        <Lock size={17} style={{ flexShrink: 0 }} aria-hidden="true" />
        <span>{BRANDING.privacyPromiseDetail}</span>
      </div>
    </section>
  );
};
