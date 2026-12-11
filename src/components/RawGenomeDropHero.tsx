import React, { useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Dna,
  ExternalLink,
  FolderOpen,
  HelpCircle,
  Link2,
  Lock,
  Sparkles,
} from 'lucide-react';
import { BRANDING } from '../branding/branding.config';
import { ParsedGoogleDocTarget, normalizeGoogleDocInput } from '../services/googleDocLoader';

interface RawGenomeDropHeroProps {
  isWorking: boolean;
  statusText: string | null;
  variantsScanned: number | null;
  errorMessage: string | null;
  coachConfiguredLabel?: string | null;
  docTarget: ParsedGoogleDocTarget;
  clientLabel: string;
  onChangeClientLabel: (next: string) => void;
  onChangeDocTarget: (next: ParsedGoogleDocTarget) => void;
  onSelectGenomeFile: (file: File) => void;
}

export const RawGenomeDropHero: React.FC<RawGenomeDropHeroProps> = ({
  isWorking,
  statusText,
  variantsScanned,
  errorMessage,
  coachConfiguredLabel,
  docTarget,
  clientLabel,
  onChangeClientLabel,
  onChangeDocTarget,
  onSelectGenomeFile,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showDocEditor, setShowDocEditor] = useState(false);
  const [docUrlInput, setDocUrlInput] = useState(docTarget.canonicalUrl);
  const [docUrlError, setDocUrlError] = useState<string | null>(null);

  const handleBrowseClick = () => {
    if (isWorking) return;
    fileInputRef.current?.click();
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onSelectGenomeFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (isWorking) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onSelectGenomeFile(file);
    }
  };

  const handleApplyDocUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = normalizeGoogleDocInput(docUrlInput);
    if (!parsed.valid) {
      setDocUrlError(
        'Please enter a valid Google Docs link (https://docs.google.com/document/d/...) or Document ID.'
      );
      return;
    }
    setDocUrlError(null);
    onChangeDocTarget(parsed);
    setShowDocEditor(false);
  };

  return (
    <section className="hero-card" aria-labelledby="hero-genome-heading">
      <div className="hero-eyebrow">
        <Sparkles size={18} aria-hidden="true" />
        <span>{BRANDING.brandName} · Methylation &amp; One-Carbon Lookup</span>
      </div>

      <h2 id="hero-genome-heading" className="hero-title">
        Annotate Your Methylation Lookup Sheet &amp; Prioritize Hot Spots
      </h2>
      <p className="hero-lead">
        Select your raw DNA data file from <strong>23andMe</strong>, <strong>SelfDecode</strong>, or{' '}
        <strong>AncestryDNA</strong>. Your browser will load the{' '}
        <a
          href={docTarget.canonicalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="brand-domain"
          style={{ fontSize: 'inherit' }}
        >
          Methylation SNP Lookup Sheet
        </a>
        , match every rsID to your own alleles, and build your prioritized hot-spot summary 100%
        privately on your computer.
      </p>

      {coachConfiguredLabel && (
        <div
          style={{
            background: 'var(--brand-primary-soft)',
            border: '1px solid var(--brand-primary)',
            color: 'var(--brand-primary)',
            borderRadius: '0.65rem',
            padding: '0.7rem 1rem',
            marginBottom: '1.15rem',
            fontWeight: 600,
          }}
        >
          Ready to share with <strong>{coachConfiguredLabel}</strong> — your coach&apos;s Google
          Drive folder is pre-configured for when you&apos;re ready.
        </div>
      )}

      {errorMessage && (
        <div className="alert-banner" role="alert">
          <div>
            <strong>Could not process that file:</strong> {errorMessage}
          </div>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept=".txt,.csv,.tsv,.vcf,.zip,.gz,text/plain,text/csv,application/zip,application/gzip"
        onChange={handleInputChange}
        className="sr-only"
        aria-label="Choose your 23andMe, SelfDecode, or AncestryDNA raw genome data file"
      />

      {isWorking ? (
        <div className="dropzone" aria-live="polite" style={{ cursor: 'default' }}>
          <Dna
            size={44}
            color="var(--brand-primary)"
            style={{ marginBottom: '0.55rem' }}
            aria-hidden="true"
          />
          <h3 style={{ fontSize: '1.25rem', marginBottom: '0.35rem' }}>
            {statusText || 'Reading Your Raw Genome Privately...'}
          </h3>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            {variantsScanned && variantsScanned > 0
              ? `Scanned ${variantsScanned.toLocaleString()} genetic markers on your device...`
              : 'All genetic matching stays strictly inside your web browser.'}
          </p>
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
          <div style={{ marginBottom: '0.85rem' }}>
            <span className="btn btn-primary btn-lg">
              Choose Your 23andMe or SelfDecode Raw Data File
            </span>
          </div>
          <p style={{ margin: '0 0 0.35rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
            Or drag and drop your raw genome file right here
          </p>
          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            Accepts <strong>.txt</strong>, <strong>.csv</strong>, <strong>.tsv</strong>,{' '}
            <strong>.vcf</strong>, or compressed <strong>.zip / .gz</strong> raw DNA downloads
            (23andMe, SelfDecode, AncestryDNA)
          </p>
        </div>
      )}

      {/* Optional Client Name + Target Google Doc Summary */}
      <div
        style={{
          marginTop: '1.25rem',
          padding: '1rem 1.15rem',
          borderRadius: '0.75rem',
          background: 'var(--bg-subtle)',
          border: '1px solid var(--border-subtle)',
          display: 'grid',
          gap: '0.85rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '0.75rem',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <label
            htmlFor="client-label-hero-input"
            style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-primary)' }}
          >
            Optional Name or Initials (shown on saved PDF):
          </label>
          <input
            id="client-label-hero-input"
            type="text"
            className="text-input"
            placeholder="e.g., J.S."
            value={clientLabel}
            onChange={(e) => onChangeClientLabel(e.target.value)}
            style={{ maxWidth: '260px', padding: '0.45rem 0.75rem' }}
          />
        </div>

        <div
          style={{
            borderTop: '1px solid var(--border-subtle)',
            paddingTop: '0.75rem',
            display: 'flex',
            flexWrap: 'wrap',
            gap: '0.6rem',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '0.88rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
            <strong style={{ color: 'var(--text-secondary)' }}>Target Google Doc:</strong>
            <a
              href={docTarget.canonicalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="brand-domain"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.88rem' }}
            >
              <span>Open Google Doc ({docTarget.docId.slice(0, 10)}...)</span>
              <ExternalLink size={14} aria-hidden="true" />
            </a>
          </div>

          <button
            type="button"
            className="btn btn-ghost"
            style={{ minHeight: '2.1rem', padding: '0.25rem 0.65rem', fontSize: '0.84rem' }}
            onClick={() => {
              setDocUrlInput(docTarget.canonicalUrl);
              setShowDocEditor((v) => !v);
            }}
          >
            <Link2 size={15} aria-hidden="true" />
            <span>{showDocEditor ? 'Cancel' : 'Use a Different Google Doc'}</span>
          </button>
        </div>

        {showDocEditor && (
          <form onSubmit={handleApplyDocUrl} style={{ display: 'grid', gap: '0.5rem' }}>
            <label htmlFor="hero-gdoc-url-input" className="field-label" style={{ fontSize: '0.86rem', margin: 0 }}>
              Google Doc Lookup Sheet URL (or pass <code>?gdoc=...</code> in the page address):
            </label>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <input
                id="hero-gdoc-url-input"
                type="text"
                className="text-input"
                style={{ flex: 1, fontSize: '0.88rem' }}
                value={docUrlInput}
                onChange={(e) => setDocUrlInput(e.target.value)}
                placeholder="https://docs.google.com/document/d/..."
              />
              <button type="submit" className="btn btn-secondary">
                Set Google Doc
              </button>
            </div>
            {docUrlError && (
              <div style={{ color: '#9e2a0b', fontSize: '0.84rem', fontWeight: 600 }}>
                {docUrlError}
              </div>
            )}
          </form>
        )}
      </div>

      {/* 3 Simple Steps */}
      <div className="steps-grid">
        <div className="step-box">
          <div className="step-num">1</div>
          <strong>Identify Your Genome File</strong>
          <p style={{ margin: '0.3rem 0 0', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
            Select your 23andMe, SelfDecode, or AncestryDNA raw data file from your computer.
          </p>
        </div>
        <div className="step-box">
          <div className="step-num">2</div>
          <strong>Load &amp; Annotate Google Doc</strong>
          <p style={{ margin: '0.3rem 0 0', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
            We load the Google Doc and annotate every rsID with your strand-aligned alleles and risk
            status.
          </p>
        </div>
        <div className="step-box">
          <div className="step-num">3</div>
          <strong>Prioritize, Save &amp; Share</strong>
          <p style={{ margin: '0.3rem 0 0', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
            Explore your ranked Table-of-Contents summary, jump to any pathway, or save/share a PDF.
          </p>
        </div>
      </div>

      {/* Plain-English Help Drawer for Finding Raw DNA Files */}
      <div style={{ marginTop: '1.15rem' }}>
        <button
          type="button"
          className="btn btn-ghost"
          aria-expanded={showHelp}
          onClick={() => setShowHelp((v) => !v)}
          style={{ padding: '0.4rem 0.65rem', fontSize: '0.9rem' }}
        >
          <HelpCircle size={17} aria-hidden="true" />
          <span>Where do I download my 23andMe or SelfDecode raw data file?</span>
          {showHelp ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {showHelp && (
          <div
            style={{
              marginTop: '0.5rem',
              padding: '1rem 1.15rem',
              borderRadius: '0.75rem',
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
              fontSize: '0.9rem',
              color: 'var(--text-secondary)',
            }}
          >
            <p style={{ margin: '0 0 0.55rem' }}>
              <strong>• SelfDecode:</strong> Sign in to SelfDecode → open <em>Manage Genome Files</em>{' '}
              (or your profile menu → <em>DNA File / Raw Data</em>) → download your raw genotype{' '}
              <code>.txt</code>, <code>.csv</code>, or <code>.zip</code> file.
            </p>
            <p style={{ margin: '0 0 0.55rem' }}>
              <strong>• 23andMe:</strong> Sign in to 23andMe → search for{' '}
              <em>Browse Raw Data → Download</em> → request and download your raw data{' '}
              <code>.zip</code> or <code>.txt</code> file (you do not even need to unzip it!).
            </p>
            <p style={{ margin: 0 }}>
              <strong>• AncestryDNA:</strong> Sign in → <em>DNA → Your DNA Results Summary → Settings</em>{' '}
              → <em>Download DNA Data</em> (<code>.zip</code> or <code>.txt</code>).
            </p>
          </div>
        )}
      </div>

      <div
        style={{
          marginTop: '1.2rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.6rem',
          color: 'var(--text-muted)',
          fontSize: '0.88rem',
        }}
      >
        <Lock size={17} style={{ flexShrink: 0 }} aria-hidden="true" />
        <span>
          <strong>100% On-Device Privacy:</strong> Your raw genome file never leaves your computer.
          All matching, scoring, and PDF creation happen strictly inside your own browser.
        </span>
      </div>
    </section>
  );
};
