import { BRANDING, BrandingConfig } from './branding.config';

/**
 * Applies the active BrandingConfig as CSS custom properties on :root
 * and updates the document title so application stylesheets remain 100% brand-agnostic.
 */
export function applyBrandTheme(config: BrandingConfig = BRANDING): void {
  if (typeof document === 'undefined') return;

  document.title = `${config.brandName} — ${config.productTitle}`;

  const root = document.documentElement;
  root.style.setProperty('--font-heading', config.fonts.heading);
  root.style.setProperty('--font-body', config.fonts.body);

  const c = config.colors;
  root.style.setProperty('--bg-canvas', c.bgCanvas);
  root.style.setProperty('--bg-surface', c.bgSurface);
  root.style.setProperty('--bg-subtle', c.bgSubtle);
  root.style.setProperty('--bg-elevated', c.bgElevated);
  root.style.setProperty('--border-subtle', c.borderSubtle);
  root.style.setProperty('--border-strong', c.borderStrong);
  root.style.setProperty('--text-primary', c.textPrimary);
  root.style.setProperty('--text-secondary', c.textSecondary);
  root.style.setProperty('--text-muted', c.textMuted);
  root.style.setProperty('--brand-primary', c.brandPrimary);
  root.style.setProperty('--brand-primary-hover', c.brandPrimaryHover);
  root.style.setProperty('--brand-primary-soft', c.brandPrimarySoft);
  root.style.setProperty('--brand-accent', c.brandAccent);
  root.style.setProperty('--focus-ring', c.focusRing);

  root.style.setProperty('--homo-solid', c.homoSolid);
  root.style.setProperty('--homo-soft', c.homoSoft);
  root.style.setProperty('--homo-border', c.homoBorder);
  root.style.setProperty('--homo-text', c.homoText);

  root.style.setProperty('--het-solid', c.hetSolid);
  root.style.setProperty('--het-soft', c.hetSoft);
  root.style.setProperty('--het-border', c.hetBorder);
  root.style.setProperty('--het-text', c.hetText);

  root.style.setProperty('--wild-solid', c.wildSolid);
  root.style.setProperty('--wild-soft', c.wildSoft);
  root.style.setProperty('--wild-text', c.wildText);

  root.style.setProperty('--protective-solid', c.protectiveSolid);
  root.style.setProperty('--protective-soft', c.protectiveSoft);
  root.style.setProperty('--protective-text', c.protectiveText);

  root.style.setProperty('--uncalled-soft', c.uncalledSoft);
  root.style.setProperty('--uncalled-text', c.uncalledText);
}
