import { BRANDING, BrandingConfig } from '../branding/branding.config';
import { formatControlsAuditSummary } from '../domain/scoring';
import {
  ParsedReport,
  ScoredSummaryItem,
  ScoringControls,
  SummaryViewMode,
} from '../domain/types';
import { loadStoredCoachOverrides, saveStoredCoachOverrides } from './storage';

export interface ResolvedCoachShareConfig {
  driveFolderUrl: string;
  driveFolderId: string | null;
  dropboxUrl: string;
  googleOAuthClientId: string;
  coachLabel: string;
  configuredViaQueryParam: boolean;
}

/**
 * Validates and normalizes a Google Drive Folder URL or raw folder ID.
 * Rejects non-Google-Drive domains to prevent open-redirect / phishing injection via query params.
 */
export function normalizeGoogleDriveFolderInput(rawInput: string): {
  valid: boolean;
  folderUrl: string;
  folderId: string | null;
} {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { valid: true, folderUrl: '', folderId: null };
  }

  // Match standard Google Drive folder URLs:
  // https://drive.google.com/drive/folders/1AbCdEf...
  // https://drive.google.com/drive/u/0/folders/1AbCdEf...?usp=sharing
  const urlMatch = trimmed.match(
    /^https:\/\/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([A-Za-z0-9_-]{10,})/i
  );
  if (urlMatch) {
    const id = urlMatch[1];
    return {
      valid: true,
      folderUrl: `https://drive.google.com/drive/folders/${id}`,
      folderId: id,
    };
  }

  // Also support ?id=FOLDER_ID style Google Drive links
  const openMatch = trimmed.match(
    /^https:\/\/drive\.google\.com\/open\?id=([A-Za-z0-9_-]{10,})/i
  );
  if (openMatch) {
    const id = openMatch[1];
    return {
      valid: true,
      folderUrl: `https://drive.google.com/drive/folders/${id}`,
      folderId: id,
    };
  }

  // Support raw Google Drive Folder IDs (15+ alphanumeric/dash/underscore chars)
  if (/^[A-Za-z0-9_-]{15,80}$/.test(trimmed)) {
    return {
      valid: true,
      folderUrl: `https://drive.google.com/drive/folders/${trimmed}`,
      folderId: trimmed,
    };
  }

  return { valid: false, folderUrl: '', folderId: null };
}

/**
 * Strictly validates a Google Apps Script Web App drop-box URL.
 */
export function normalizeAppsScriptDropboxUrl(rawInput: string): {
  valid: boolean;
  dropboxUrl: string;
} {
  const trimmed = rawInput.trim();
  if (!trimmed) return { valid: true, dropboxUrl: '' };

  if (/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{15,}\/exec$/i.test(trimmed)) {
    return { valid: true, dropboxUrl: trimmed };
  }
  return { valid: false, dropboxUrl: '' };
}

function sanitizeCoachLabel(raw: string): string {
  return raw.replace(/[<>"]/g, '').trim().slice(0, 60);
}

/**
 * Resolves active Health Coach sharing configuration from:
 * 1. URL query parameters (?driveFolder=... / ?folder=... / ?driveFolderId=..., ?dropboxUrl=..., ?coachName=...)
 * 2. Saved local overrides (localStorage)
 * 3. Branding configuration defaults (branding.config.ts)
 */
export function resolveCoachShareConfig(
  searchString: string = typeof window !== 'undefined' ? window.location.search : '',
  branding: BrandingConfig = BRANDING
): ResolvedCoachShareConfig {
  const params = new URLSearchParams(searchString);
  const stored = loadStoredCoachOverrides();

  const rawQueryFolder =
    params.get('driveFolder') ??
    params.get('driveFolderUrl') ??
    params.get('folder') ??
    params.get('driveFolderId') ??
    '';
  const rawQueryDropbox = params.get('dropboxUrl') ?? params.get('dropbox') ?? '';
  const rawQueryCoach = params.get('coachName') ?? params.get('coach') ?? '';

  let configuredViaQueryParam = false;
  const updatedOverrides = { ...stored };

  if (rawQueryFolder) {
    const parsedFolder = normalizeGoogleDriveFolderInput(rawQueryFolder);
    if (parsedFolder.valid && parsedFolder.folderUrl) {
      updatedOverrides.driveFolderUrl = parsedFolder.folderUrl;
      configuredViaQueryParam = true;
    }
  }

  if (rawQueryDropbox) {
    const parsedDropbox = normalizeAppsScriptDropboxUrl(rawQueryDropbox);
    if (parsedDropbox.valid && parsedDropbox.dropboxUrl) {
      updatedOverrides.dropboxUrl = parsedDropbox.dropboxUrl;
      configuredViaQueryParam = true;
    }
  }

  if (rawQueryCoach) {
    const cleanCoach = sanitizeCoachLabel(rawQueryCoach);
    if (cleanCoach) {
      updatedOverrides.coachLabel = cleanCoach;
      configuredViaQueryParam = true;
    }
  }

  if (configuredViaQueryParam) {
    saveStoredCoachOverrides(updatedOverrides);
  }

  const effectiveFolderRaw =
    updatedOverrides.driveFolderUrl || branding.coachSharing.defaultDriveFolderUrl || '';
  const normFolder = normalizeGoogleDriveFolderInput(effectiveFolderRaw);

  const effectiveDropboxRaw =
    updatedOverrides.dropboxUrl || branding.coachSharing.appsScriptDropboxUrl || '';
  const normDropbox = normalizeAppsScriptDropboxUrl(effectiveDropboxRaw);

  const effectiveCoachLabel =
    updatedOverrides.coachLabel || branding.coachSharing.defaultCoachLabel || 'Your Health Coach';

  return {
    driveFolderUrl: normFolder.valid ? normFolder.folderUrl : '',
    driveFolderId: normFolder.valid ? normFolder.folderId : null,
    dropboxUrl: normDropbox.valid ? normDropbox.dropboxUrl : '',
    googleOAuthClientId: branding.coachSharing.googleOAuthClientId.trim(),
    coachLabel: effectiveCoachLabel,
    configuredViaQueryParam,
  };
}

/**
 * Builds a shareable app startup link that a Health Coach can send to their clients
 * with their Google Drive folder (and optional Apps Script drop-box) pre-configured.
 */
export function buildCoachStartupUrl(
  baseAppHref: string,
  opts: { driveFolderUrl?: string; dropboxUrl?: string; coachLabel?: string }
): string {
  const url = new URL(baseAppHref);
  url.search = '';
  url.hash = '';
  if (opts.driveFolderUrl) {
    const norm = normalizeGoogleDriveFolderInput(opts.driveFolderUrl);
    if (norm.valid && norm.folderUrl) {
      url.searchParams.set('driveFolder', norm.folderUrl);
    }
  }
  if (opts.dropboxUrl) {
    const normDb = normalizeAppsScriptDropboxUrl(opts.dropboxUrl);
    if (normDb.valid && normDb.dropboxUrl) {
      url.searchParams.set('dropboxUrl', normDb.dropboxUrl);
    }
  }
  if (opts.coachLabel && opts.coachLabel !== BRANDING.coachSharing.defaultCoachLabel) {
    url.searchParams.set('coachName', sanitizeCoachLabel(opts.coachLabel));
  }
  return url.toString();
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

export interface DriveUploadResult {
  fileName: string;
  fileUrl: string;
  folderUrl?: string;
}

/**
 * Mode 1: Zero-login 1-click upload via Google Apps Script Web App attached to the coach's Drive folder.
 * Uses Content-Type: text/plain;charset=utf-8 to avoid CORS preflight rejection on script.google.com.
 */
export async function uploadPdfViaAppsScriptDropbox(options: {
  dropboxUrl: string;
  pdfBytes: Uint8Array;
  fileName: string;
  folderId: string | null;
  auditHeadline: string;
}): Promise<DriveUploadResult> {
  const norm = normalizeAppsScriptDropboxUrl(options.dropboxUrl);
  if (!norm.valid || !norm.dropboxUrl) {
    throw new Error('Invalid Google Apps Script Drop-Box URL.');
  }

  const payload = JSON.stringify({
    fileName: options.fileName,
    mimeType: 'application/pdf',
    folderId: options.folderId ?? '',
    description: `Generated via ${BRANDING.brandName} (${options.auditHeadline})`,
    base64Data: uint8ArrayToBase64(options.pdfBytes),
  });

  const response = await fetch(norm.dropboxUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: payload,
  });

  if (!response.ok) {
    throw new Error(`Upload endpoint returned HTTP ${response.status}.`);
  }

  const data = (await response.json()) as {
    ok?: boolean;
    error?: string;
    fileUrl?: string;
    folderUrl?: string;
    fileName?: string;
  };

  if (!data.ok || !data.fileUrl) {
    throw new Error(data.error || 'Upload script did not return a valid Drive file URL.');
  }

  return {
    fileName: data.fileName || options.fileName,
    fileUrl: data.fileUrl,
    folderUrl: data.folderUrl,
  };
}

interface GisWindow {
  google?: {
    accounts?: {
      oauth2?: {
        initTokenClient: (config: {
          client_id: string;
          scope: string;
          callback: (resp: { access_token?: string; error?: string }) => void;
        }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
      };
    };
  };
}

async function loadGoogleIdentityServicesScript(): Promise<void> {
  const win = window as unknown as GisWindow;
  if (win.google?.accounts?.oauth2) return;

  await new Promise<void>((resolve, reject) => {
    const existing = document.querySelector('script[data-gis-client="true"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Sign-In')), {
        once: true,
      });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.gisClient = 'true';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Could not reach Google Sign-In script.'));
    document.head.appendChild(script);
  });
}

/**
 * Mode 2: Direct browser upload via Google Identity Services OAuth 2.0 + Google Drive API v3.
 * Only loads Google's script when explicitly invoked by the user!
 */
export async function uploadPdfViaGoogleOAuth(options: {
  clientId: string;
  pdfBytes: Uint8Array;
  fileName: string;
  folderId: string | null;
  auditHeadline: string;
}): Promise<DriveUploadResult> {
  await loadGoogleIdentityServicesScript();
  const win = window as unknown as GisWindow;
  const oauth2 = win.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google Sign-In failed to initialize in this browser.');
  }

  // If depositing into a pre-shared coach folder ID directly, Drive scope is needed;
  // otherwise drive.file creates in the user's own Drive and enables link sharing.
  const scope = options.folderId
    ? 'https://www.googleapis.com/auth/drive'
    : 'https://www.googleapis.com/auth/drive.file';

  const accessToken = await new Promise<string>((resolve, reject) => {
    const tokenClient = oauth2.initTokenClient({
      client_id: options.clientId,
      scope,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error || 'Google Sign-In was cancelled.'));
        } else {
          resolve(resp.access_token);
        }
      },
    });
    tokenClient.requestAccessToken({ prompt: 'consent' });
  });

  const metadata: Record<string, unknown> = {
    name: options.fileName,
    mimeType: 'application/pdf',
    description: `Generated via ${BRANDING.brandName} (${options.auditHeadline})`,
  };
  if (options.folderId) {
    metadata.parents = [options.folderId];
  }

  const boundary = `glh_boundary_${Date.now().toString(36)}`;
  const metaPart =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/pdf\r\n\r\n`;
  const endPart = `\r\n--${boundary}--`;

  const enc = new TextEncoder();
  const headBytes = enc.encode(metaPart);
  const tailBytes = enc.encode(endPart);
  const body = new Uint8Array(headBytes.length + options.pdfBytes.length + tailBytes.length);
  body.set(headBytes, 0);
  body.set(options.pdfBytes, headBytes.length);
  body.set(tailBytes, headBytes.length + options.pdfBytes.length);

  const uploadResp = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );

  if (!uploadResp.ok) {
    const errText = await uploadResp.text();
    throw new Error(`Google Drive API error (${uploadResp.status}): ${errText.slice(0, 180)}`);
  }

  const created = (await uploadResp.json()) as {
    id: string;
    name: string;
    webViewLink?: string;
  };

  // If uploaded to client's personal root Drive (no coach folderId), grant anyoneWithLink reader
  if (!options.folderId && created.id) {
    await fetch(
      `https://www.googleapis.com/drive/v3/files/${created.id}/permissions?supportsAllDrives=true`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ role: 'reader', type: 'anyone' }),
      }
    ).catch(() => undefined);
  }

  return {
    fileName: created.name || options.fileName,
    fileUrl: created.webViewLink || `https://drive.google.com/file/d/${created.id}/view`,
    folderUrl: options.folderId
      ? `https://drive.google.com/drive/folders/${options.folderId}`
      : undefined,
  };
}

/**
 * Generates a warm, plain-English ready-to-copy message for the client to email/text to their health coach,
 * including the exact Drive link, filename, Priority Focus List, and active slider audit summary.
 */
export function buildCoachShareMessage(options: {
  coachLabel: string;
  report: ParsedReport;
  fileName: string;
  sharedUrl?: string;
  scoredItems: ScoredSummaryItem[];
  starredIds: Set<string>;
  controls: ScoringControls;
  viewMode: SummaryViewMode;
}): string {
  const { coachLabel, report, fileName, sharedUrl, scoredItems, starredIds, controls, viewMode } =
    options;
  const audit = formatControlsAuditSummary(controls, viewMode);
  const starredItems = scoredItems.filter((i) => starredIds.has(i.id));
  const topThree = scoredItems.slice(0, 3);

  const lines: string[] = [
    `Hi ${coachLabel === 'Your Health Coach' ? 'there' : coachLabel},`,
    '',
    `I generated my ${BRANDING.brandName} Genomic Hot-Spots Summary${
      report.clientLabel ? ` (${report.clientLabel})` : ''
    } and placed the PDF in Google Drive:`,
    `• File Name: ${fileName}`,
  ];

  if (sharedUrl) {
    lines.push(`• Google Drive Link: ${sharedUrl}`);
  }

  if (starredItems.length > 0) {
    lines.push('', 'Priority Topics I Starred for Our Session:');
    for (const item of starredItems.slice(0, 8)) {
      lines.push(
        `  * ${item.title} — ${Math.round(item.homoRatio * 100)}% Homozygous (${item.counts.homozygousCount}), ${Math.round(item.hetRatio * 100)}% Het (${item.counts.heterozygousCount})`
      );
    }
  } else if (topThree.length > 0) {
    lines.push('', 'Top Ranked Hot-Spot Sections:');
    for (const item of topThree) {
      lines.push(
        `  ${item.rank}. ${item.title} — ${Math.round(item.homoRatio * 100)}% Homozygous (${item.counts.homozygousCount}/${item.denominator} SNPs)`
      );
    }
  }

  lines.push('', `Summary Scoring Settings (${audit.headline}):`);
  for (const d of audit.detailLines) {
    lines.push(`  - ${d}`);
  }

  return lines.join('\n');
}
