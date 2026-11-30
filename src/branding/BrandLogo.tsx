import React from 'react';
import { BRANDING } from './branding.config';

interface BrandLogoProps {
  size?: number;
}

/**
 * Custom botanical/horizon emblem for "Inner Liberty":
 * An open botanical leaf cradling a rising sun arc — symbolizing inner vitality opening into outer freedom.
 * Isolated here so swapping brands requires only replacing this mark and branding.config.ts.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({ size = 44 }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
      style={{ flexShrink: 0 }}
    >
      <rect
        x="2"
        y="2"
        width="44"
        height="44"
        rx="12"
        fill={BRANDING.colors.brandPrimary}
      />
      {/* Warm rising sun arc */}
      <circle cx="24" cy="22" r="7.5" fill="#F6D386" />
      {/* Open botanical wings / leaves symbolizing inner liberty */}
      <path
        d="M24 37C16.5 36.2 10.5 30.2 10.5 22.2C16.8 22.2 21.8 26.5 24 33.2C26.2 26.5 31.2 22.2 37.5 22.2C37.5 30.2 31.5 36.2 24 37Z"
        fill="#FAF9F5"
      />
      <path
        d="M24 37V25"
        stroke={BRANDING.colors.brandPrimary}
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
};
