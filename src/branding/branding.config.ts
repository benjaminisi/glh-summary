/**
 * Isolated Brand Identity & Theme Configuration
 * ==============================================
 * Swap this single configuration object to re-skin the entire web application
 * AND all generated PDF summary headers/footers without modifying UI or domain logic.
 */

export interface BrandColors {
  bgCanvas: string;
  bgSurface: string;
  bgSubtle: string;
  bgElevated: string;
  borderSubtle: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  brandPrimary: string;
  brandPrimaryHover: string;
  brandPrimarySoft: string;
  brandAccent: string;
  focusRing: string;
  // Zygosity visual tokens (always paired with text labels, icons, and SVG/CSS patterns)
  homoSolid: string;
  homoSoft: string;
  homoBorder: string;
  homoText: string;
  hetSolid: string;
  hetSoft: string;
  hetBorder: string;
  hetText: string;
  wildSolid: string;
  wildSoft: string;
  wildText: string;
  protectiveSolid: string;
  protectiveSoft: string;
  protectiveText: string;
  uncalledSoft: string;
  uncalledText: string;
}

export interface CoachSharingConfig {
  /**
   * Placeholder for a shared writable Google Drive folder URL.
   * Can also be supplied dynamically when launching the app via URL query parameter:
   *   ?driveFolder=https://drive.google.com/drive/folders/YOUR_FOLDER_ID
   */
  defaultDriveFolderUrl: string;
  /**
   * Optional Google Apps Script Web App endpoint (see /scripts/google-apps-script-dropbox.gs)
   * enabling 1-click zero-login PDF deposits into the coach's Drive folder.
   * Can also be supplied via ?dropboxUrl=https://script.google.com/macros/s/.../exec
   */
  appsScriptDropboxUrl: string;
  /**
   * Optional Google Cloud OAuth 2.0 Client ID for browser Google Sign-In uploads.
   */
  googleOAuthClientId: string;
  /**
   * Friendly label used in sharing dialogs (can also be overridden via ?coachName=...).
   */
  defaultCoachLabel: string;
}

export interface FeedbackAndSupportConfig {
  supportEmail: string;
  mailtoHref: string;
  developerName: string;
  developerUrl: string;
}

export interface BrandingConfig {
  id: string;
  brandName: string;
  productTitle: string;
  tagline: string;
  missionStatement: string;
  domainName: string;
  websiteUrl: string;
  privacyBadgeText: string;
  privacyPromiseDetail: string;
  footerDisclaimer: string;
  defaultFilenamePrefix: string;
  fonts: {
    heading: string;
    body: string;
  };
  colors: BrandColors;
  pdfPalette: {
    primaryRgb: [number, number, number];
    accentRgb: [number, number, number];
    textDarkRgb: [number, number, number];
    textMutedRgb: [number, number, number];
    surfaceWarmRgb: [number, number, number];
    borderRgb: [number, number, number];
    homoRgb: [number, number, number];
    hetRgb: [number, number, number];
    wildRgb: [number, number, number];
  };
  coachSharing: CoachSharingConfig;
  feedbackAndSupport: FeedbackAndSupportConfig;
}

export const BRANDING: BrandingConfig = {
  id: 'inner-liberty',
  brandName: 'Inner Liberty',
  productTitle: 'Genomic Hot-Spots Summary',
  tagline: 'Nourish your root health. Reclaim the liberty to live fully.',
  missionStatement:
    'Optimized inner health gives you the freedom and vitality to enjoy life to its fullest. Use this summary alongside your health coach to spot key genetic patterns at a glance.',
  domainName: 'innerliberty.com',
  websiteUrl: 'https://innerliberty.com',
  privacyBadgeText: '100% On-Device Privacy',
  privacyPromiseDetail:
    'Your genetic PDF never leaves your computer automatically. All reading, scoring, and summary creation happen privately inside your own web browser.',
  footerDisclaimer:
    'For educational and functional health coaching support only. Not intended to diagnose, treat, cure, or prevent any disease.',
  defaultFilenamePrefix: 'InnerLiberty-Genomic-Summary',
  fonts: {
    heading: "'Fraunces', Georgia, 'Times New Roman', serif",
    body: "'Source Sans 3', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  },
  colors: {
    bgCanvas: '#FAF9F5',
    bgSurface: '#FFFFFF',
    bgSubtle: '#F1EFE7',
    bgElevated: '#F7F5EE',
    borderSubtle: '#D8D4C8',
    borderStrong: '#8E9B94',
    textPrimary: '#152621',
    textSecondary: '#394E47',
    textMuted: '#586D66',
    brandPrimary: '#195C49',
    brandPrimaryHover: '#124436',
    brandPrimarySoft: '#E5F2ED',
    brandAccent: '#B56A12',
    focusRing: '#195C49',
    // Accessible high-contrast zygosity colors
    homoSolid: '#C84B24',
    homoSoft: '#FCEBE5',
    homoBorder: '#D46A48',
    homoText: '#7D260B',
    hetSolid: '#D99B16',
    hetSoft: '#FDF5DF',
    hetBorder: '#C78C10',
    hetText: '#6E4B00',
    wildSolid: '#BFCAC4',
    wildSoft: '#EEF2F0',
    wildText: '#354942',
    protectiveSolid: '#24734D',
    protectiveSoft: '#E5F5EC',
    protectiveText: '#144D31',
    uncalledSoft: '#EFECE6',
    uncalledText: '#56635E',
  },
  pdfPalette: {
    primaryRgb: [0.098, 0.361, 0.286], // #195C49
    accentRgb: [0.71, 0.416, 0.071], // #B56A12
    textDarkRgb: [0.082, 0.149, 0.129], // #152621
    textMutedRgb: [0.345, 0.427, 0.4], // #586D66
    surfaceWarmRgb: [0.965, 0.961, 0.941], // #F6F5F0
    borderRgb: [0.82, 0.804, 0.76], // #D1CDC2
    homoRgb: [0.784, 0.294, 0.141], // #C84B24
    hetRgb: [0.851, 0.608, 0.086], // #D99B16
    wildRgb: [0.78, 0.816, 0.796], // #C7D0CB
  },
  coachSharing: {
    // Replace with a default writable Google Drive folder URL if desired, or pass ?driveFolder=<URL>
    defaultDriveFolderUrl: '',
    // Optional: Replace with deployed Google Apps Script Web App URL for 1-click zero-login uploads
    appsScriptDropboxUrl: '',
    // Optional: Replace with Google Cloud OAuth 2.0 Web Client ID
    googleOAuthClientId: '',
    defaultCoachLabel: 'Your Health Coach',
  },
  feedbackAndSupport: {
    supportEmail: 'snparrot-support@dbenjamin.com',
    mailtoHref: 'mailto:snparrot-support@dbenjamin.com?subject=GLHSummary%20feedback%20v0.1',
    developerName: 'David Benjamin',
    developerUrl: 'https://www.linkedin.com/in/david-p-benjamin',
  },
};
