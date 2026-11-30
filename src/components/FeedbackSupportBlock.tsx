import React, { useState } from 'react';
import { Check, Copy, Mail } from 'lucide-react';
import { BRANDING } from '../branding/branding.config';

export const FeedbackSupportBlock: React.FC = () => {
  const [copied, setCopied] = useState(false);
  const { supportEmail, mailtoHref, developerName, developerUrl } =
    BRANDING.feedbackAndSupport;

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(supportEmail);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Ignore clipboard errors gracefully
    }
  };

  return (
    <div
      className="feedback-support-block"
      style={{
        background: 'var(--bg-elevated)',
        border: '1px solid var(--border-subtle)',
        borderRadius: '0.75rem',
        padding: '0.95rem 1.15rem',
        marginBottom: '1rem',
        color: 'var(--text-secondary)',
        fontSize: '0.92rem',
        lineHeight: 1.55,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.45rem',
          fontWeight: 700,
          color: 'var(--text-primary)',
          marginBottom: '0.25rem',
        }}
      >
        <Mail size={17} color="var(--brand-primary)" aria-hidden="true" />
        <span>Feedback and Support</span>
      </div>

      <div>
        For any issue or to provide feedback,{' '}
        <a
          href={mailtoHref}
          style={{
            color: 'var(--brand-primary)',
            fontWeight: 700,
            textDecoration: 'underline',
          }}
        >
          please click here to send email
        </a>{' '}
        or use this address{' '}
        <strong style={{ color: 'var(--text-primary)', userSelect: 'all' }}>
          {supportEmail}
        </strong>
        <button
          type="button"
          onClick={handleCopyEmail}
          className="btn btn-ghost feedback-copy-btn"
          style={{
            minHeight: '1.85rem',
            padding: '0.15rem 0.5rem',
            marginLeft: '0.4rem',
            fontSize: '0.8rem',
            verticalAlign: 'middle',
          }}
          title={`Copy ${supportEmail}`}
          aria-label={`Copy support email address ${supportEmail}`}
        >
          {copied ? (
            <>
              <Check size={14} color="var(--protective-solid)" aria-hidden="true" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy size={14} aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>

      <div style={{ marginTop: '0.2rem' }}>
        Developed by{' '}
        <a
          href={developerUrl}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            color: 'var(--brand-primary)',
            fontWeight: 700,
            textDecoration: 'underline',
          }}
        >
          {developerName}
        </a>
      </div>
    </div>
  );
};
