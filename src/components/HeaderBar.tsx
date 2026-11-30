import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { BRANDING } from '../branding/branding.config';
import { BrandLogo } from '../branding/BrandLogo';
import { TextComfortSize } from '../domain/types';

interface HeaderBarProps {
  textSize: TextComfortSize;
  onChangeTextSize: (size: TextComfortSize) => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({ textSize, onChangeTextSize }) => {
  return (
    <header className="site-header">
      <div className="container header-inner">
        <div className="brand-identity">
          <BrandLogo size={46} />
          <div className="brand-titles">
            <div className="brand-name-row">
              <h1 className="brand-name">{BRANDING.brandName}</h1>
              <a
                href={BRANDING.websiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="brand-domain"
              >
                {BRANDING.domainName}
              </a>
            </div>
            <span className="brand-tagline">{BRANDING.tagline}</span>
          </div>
        </div>

        <div className="header-tools">
          <div className="privacy-pill" title={BRANDING.privacyPromiseDetail}>
            <ShieldCheck size={18} aria-hidden="true" />
            <span>{BRANDING.privacyBadgeText}</span>
          </div>

          <div
            className="comfort-group"
            role="group"
            aria-label="Reading text size comfort"
          >
            <button
              type="button"
              className="comfort-btn"
              aria-pressed={textSize === 'standard'}
              onClick={() => onChangeTextSize('standard')}
              title="Standard text size"
            >
              A
            </button>
            <button
              type="button"
              className="comfort-btn"
              aria-pressed={textSize === 'large'}
              onClick={() => onChangeTextSize('large')}
              title="Large comfortable text size"
            >
              A+
            </button>
            <button
              type="button"
              className="comfort-btn"
              aria-pressed={textSize === 'xlarge'}
              onClick={() => onChangeTextSize('xlarge')}
              title="Extra-large text size"
            >
              A++
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
