import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileUp,
  Info,
  KeyRound,
  Link2,
  RefreshCw,
} from 'lucide-react';
import { LookupSheetTemplate } from '../domain/lookupTypes';
import { ParsedGoogleDocTarget, normalizeGoogleDocInput } from '../services/googleDocLoader';

interface GoogleDocSourceBarProps {
  template: LookupSheetTemplate;
  docTarget: ParsedGoogleDocTarget;
  isLoadingDoc: boolean;
  googleOAuthClientId: string;
  onRefreshDoc: () => void;
  onChangeDocTarget: (next: ParsedGoogleDocTarget) => void;
  onUploadDocxFallback: (file: File) => void;
  onSignInGoogleDoc: () => void;
}

export const GoogleDocSourceBar: React.FC<GoogleDocSourceBarProps> = ({
  template,
  docTarget,
  isLoadingDoc,
  googleOAuthClientId,
  onRefreshDoc,
  onChangeDocTarget,
  onUploadDocxFallback,
  onSignInGoogleDoc,
}) => {
  const docxInputRef = useRef<HTMLInputElement | null>(null);
  const [showUrlEditor, setShowUrlEditor] = useState(false);
  const [showSyncDetails, setShowSyncDetails] = useState(false);
  const [urlDraft, setUrlDraft] = useState(docTarget.canonicalUrl);
  const [urlError, setUrlError] = useState<string | null>(null);

  const isLive =
    template.sourceKind === 'live-google-export' || template.sourceKind === 'live-google-api';
  const isUploaded = template.sourceKind === 'uploaded-docx';

  const statusLabel =
    template.sourceKind === 'live-google-export'
      ? 'Live from Google Docs'
      : template.sourceKind === 'live-google-api'
        ? 'Live via Google Sign-In'
        : isUploaded
          ? 'Loaded from Local .docx'
          : 'Verified Snapshot Active';

  const totalRows = template.sections.reduce((acc, s) => acc + s.rows.length, 0);

  const handleApplyUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = normalizeGoogleDocInput(urlDraft);
    if (!parsed.valid) {
      setUrlError('Please enter a valid https://docs.google.com/document/d/... link.');
      return;
    }
    setUrlError(null);
    onChangeDocTarget(parsed);
    setShowUrlEditor(false);
  };

  return (
    <section
      aria-label="Google Doc lookup sheet source"
      style={{
        background: 'var(--bg-surface)',
        border: '1.5px solid var(--border-subtle)',
        borderRadius: '0.85rem',
        padding: '0.95rem 1.2rem',
        marginBottom: '1.1rem',
      }}
    >
      <input
        ref={docxInputRef}
        type="file"
        accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        className="sr-only"
        aria-label="Upload exported Google Doc .docx file"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onUploadDocxFallback(f);
          e.target.value = '';
        }}
      />

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.85rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
            <strong style={{ fontSize: '1.05rem', color: 'var(--text-primary)' }}>
              {template.title}
            </strong>
            <span
              className={`stat-pill ${isLive ? 'stat-protective' : isUploaded ? 'stat-wild' : 'stat-het'}`}
              style={{ fontSize: '0.78rem' }}
            >
              {isLive ? <CheckCircle2 size={14} aria-hidden="true" /> : <Info size={14} aria-hidden="true" />}
              <span>{statusLabel}</span>
            </span>
            <span className="topic-tag">
              {template.sections.length} Pathways · {totalRows} Markers
            </span>
          </div>

          {template.subtitle && (
            <div style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
              {template.subtitle}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', alignItems: 'center' }}>
          <a
            href={template.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-secondary"
            style={{ minHeight: '2.35rem', padding: '0.35rem 0.75rem', fontSize: '0.86rem' }}
          >
            <span>Open Google Doc</span>
            <ExternalLink size={15} aria-hidden="true" />
          </a>

          <button
            type="button"
            className="btn btn-secondary"
            disabled={isLoadingDoc}
            onClick={onRefreshDoc}
            style={{ minHeight: '2.35rem', padding: '0.35rem 0.75rem', fontSize: '0.86rem' }}
            title="Re-fetch the latest edits live from Google Docs"
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span>{isLoadingDoc ? 'Loading...' : 'Refresh Doc'}</span>
          </button>

          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setUrlDraft(docTarget.canonicalUrl);
              setShowUrlEditor((v) => !v);
            }}
            style={{ minHeight: '2.35rem', padding: '0.35rem 0.65rem', fontSize: '0.85rem' }}
          >
            <Link2 size={15} aria-hidden="true" />
            <span>{showUrlEditor ? 'Close' : 'Change Doc'}</span>
          </button>
        </div>
      </div>

      {template.statusNotice && (
        <div
          style={{
            marginTop: '0.7rem',
            padding: '0.65rem 0.9rem',
            borderRadius: '0.65rem',
            background: '#fef8ea',
            border: '1px solid #dfbe6f',
            fontSize: '0.85rem',
            color: '#5c3a00',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <span>
              <strong>Live Google Doc Sync Tip:</strong> Enable{' '}
              <em>Share → &ldquo;Anyone with the link: Viewer&rdquo;</em> on the Google Doc so every
              page load pulls live edits automatically without signing in.
            </span>
            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
              {googleOAuthClientId && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ minHeight: '2rem', padding: '0.2rem 0.6rem', fontSize: '0.8rem' }}
                  onClick={onSignInGoogleDoc}
                >
                  <KeyRound size={14} aria-hidden="true" />
                  <span>Sign in with Google</span>
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary"
                style={{ minHeight: '2rem', padding: '0.2rem 0.6rem', fontSize: '0.8rem' }}
                onClick={() => docxInputRef.current?.click()}
              >
                <FileUp size={14} aria-hidden="true" />
                <span>Load .docx Export</span>
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ minHeight: '2rem', padding: '0.2rem 0.5rem', fontSize: '0.8rem' }}
                onClick={() => setShowSyncDetails((v) => !v)}
              >
                {showSyncDetails ? 'Hide details' : 'Details'}
              </button>
            </div>
          </div>
          {showSyncDetails && (
            <div style={{ marginTop: '0.45rem', fontSize: '0.82rem' }}>{template.statusNotice}</div>
          )}
        </div>
      )}

      {showUrlEditor && (
        <form
          onSubmit={handleApplyUrl}
          style={{
            marginTop: '0.8rem',
            paddingTop: '0.8rem',
            borderTop: '1px solid var(--border-subtle)',
            display: 'grid',
            gap: '0.45rem',
          }}
        >
          <label htmlFor="source-bar-gdoc-url" className="field-label" style={{ fontSize: '0.86rem', margin: 0 }}>
            Google Doc Lookup Sheet URL (or load a local <code>.docx</code> export):
          </label>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <input
              id="source-bar-gdoc-url"
              type="text"
              className="text-input"
              style={{ flex: 1, fontSize: '0.88rem' }}
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
            />
            <button type="submit" className="btn btn-primary" disabled={isLoadingDoc}>
              Load Google Doc
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => docxInputRef.current?.click()}
            >
              <FileUp size={16} aria-hidden="true" />
              <span>Upload .docx</span>
            </button>
          </div>
          {urlError && (
            <div style={{ color: '#9e2a0b', fontSize: '0.84rem', fontWeight: 600 }}>
              {urlError}
            </div>
          )}
        </form>
      )}
    </section>
  );
};
