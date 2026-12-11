/**
 * Live Google Doc Lookup Sheet Loader
 * ===================================
 * Fetches the Methylation SNP Lookup Sheet live from Google Docs on every page load:
 *   1. Anonymous cross-origin `.docx` export (`/export?format=docx`) — works immediately
 *      with zero sign-in whenever the Google Doc is shared as "Anyone with the link: Viewer".
 *   2. Google Identity Services OAuth (`documents.readonly` -> Google Docs REST API v1) —
 *      optional interactive fallback for private/restricted Google Docs.
 *   3. Built-in verified snapshot fallback (for DEFAULT_GOOGLE_DOC_ID) when offline or
 *      before "Anyone with the link" sharing is enabled, with a clear status banner.
 */

import {
  DEFAULT_GOOGLE_DOC_ID,
  DEFAULT_GOOGLE_DOC_URL,
  getBuiltinMethylationLookupTemplate,
} from '../domain/fallbackLookupSnapshot';
import {
  GDocsApiDocument,
  parseLookupDocxBytes,
  parseLookupGoogleDocsJson,
} from '../domain/lookupDocParser';
import { LookupSheetTemplate } from '../domain/lookupTypes';
import { isZipBytes } from '../domain/zipUtils';

export interface ParsedGoogleDocTarget {
  valid: boolean;
  docId: string;
  tabId?: string;
  canonicalUrl: string;
}

const DOC_ID_REGEX = /^[a-zA-Z0-9_-]{20,80}$/;

/**
 * Normalizes a Google Docs URL or raw document ID into a validated `{ docId, tabId, canonicalUrl }`.
 */
export function normalizeGoogleDocInput(rawInput: string): ParsedGoogleDocTarget {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      valid: false,
      docId: '',
      canonicalUrl: '',
    };
  }

  if (DOC_ID_REGEX.test(trimmed)) {
    return {
      valid: true,
      docId: trimmed,
      canonicalUrl: `https://docs.google.com/document/d/${trimmed}/edit`,
    };
  }

  try {
    const url = new URL(trimmed);
    const hostname = url.hostname.toLowerCase();
    if (hostname !== 'docs.google.com') {
      return { valid: false, docId: '', canonicalUrl: '' };
    }
    const match = url.pathname.match(/\/document\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]{20,80})/);
    if (!match) {
      return { valid: false, docId: '', canonicalUrl: '' };
    }
    const docId = match[1];
    const tabId = url.searchParams.get('tab') || undefined;
    const hash = url.hash || '';
    const tabQuery = tabId ? `?tab=${encodeURIComponent(tabId)}` : '';
    return {
      valid: true,
      docId,
      tabId,
      canonicalUrl: `https://docs.google.com/document/d/${docId}/edit${tabQuery}${hash}`,
    };
  } catch {
    return { valid: false, docId: '', canonicalUrl: '' };
  }
}

/**
 * Resolves the startup Google Doc target from `?gdoc=` / `?doc=` URL query parameters,
 * falling back to the default Methylation SNP Lookup Sheet (`1SSIe3hdgBTPPCxTSppzX54kc-QsyoMrHQveSapcnpf8`).
 */
export function resolveInitialGoogleDocTarget(
  searchString: string = typeof window !== 'undefined' ? window.location.search : ''
): ParsedGoogleDocTarget {
  if (searchString) {
    const params = new URLSearchParams(searchString);
    const rawOverride = params.get('gdoc') || params.get('doc') || params.get('googleDoc');
    if (rawOverride) {
      const parsed = normalizeGoogleDocInput(rawOverride);
      if (parsed.valid) {
        return parsed;
      }
    }
  }

  return {
    valid: true,
    docId: DEFAULT_GOOGLE_DOC_ID,
    tabId: 't.0',
    canonicalUrl: DEFAULT_GOOGLE_DOC_URL,
  };
}

/**
 * Fetches a Google Doc live via anonymous `/export?format=docx`.
 * Requires the Google Doc to be shared as "Anyone with the link -> Viewer".
 */
export async function fetchLiveGoogleDocAnonymous(
  target: ParsedGoogleDocTarget,
  signal?: AbortSignal
): Promise<LookupSheetTemplate> {
  const tabParam = target.tabId ? `&tab=${encodeURIComponent(target.tabId)}` : '';
  const exportUrl = `https://docs.google.com/document/d/${encodeURIComponent(
    target.docId
  )}/export?format=docx${tabParam}`;

  const response = await fetch(exportUrl, {
    method: 'GET',
    mode: 'cors',
    credentials: 'omit',
    cache: 'no-store',
    signal,
  });

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error(
        'Google Doc is currently restricted. Share it as "Anyone with the link: Viewer" for automatic live loading, or sign in with Google.'
      );
    }
    if (response.status === 404) {
      throw new Error('Google Doc was not found (HTTP 404). Please check the Document link.');
    }
    throw new Error(`Google Docs returned HTTP ${response.status} while exporting the lookup sheet.`);
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/html')) {
    throw new Error(
      'Google Docs redirected to a sign-in page because this document is private. Set Share -> "Anyone with the link: Viewer" for zero-login live updates, or sign in below.'
    );
  }

  const arrayBuffer = await response.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);

  if (!isZipBytes(bytes)) {
    throw new Error(
      'Google Docs response was not a valid .docx archive (document likely requires sign-in or "Anyone with the link: Viewer" access).'
    );
  }

  return parseLookupDocxBytes(bytes, {
    docId: target.docId,
    sourceUrl: target.canonicalUrl,
    sourceKind: 'live-google-export',
    fetchedAtIso: new Date().toISOString(),
  });
}

/**
 * Attempts a live Google Doc fetch first; if blocked by network/CORS/private sharing
 * and the target is the default Methylation Lookup Sheet, seamlessly falls back to
 * the built-in verified snapshot while surfacing an actionable status notice.
 */
export async function loadGoogleDocWithFallback(
  target: ParsedGoogleDocTarget,
  options?: { signal?: AbortSignal; allowBuiltinFallback?: boolean }
): Promise<LookupSheetTemplate> {
  const allowFallback = options?.allowBuiltinFallback ?? true;

  try {
    return await fetchLiveGoogleDocAnonymous(target, options?.signal);
  } catch (err) {
    const reason =
      err instanceof Error
        ? err.message
        : 'Live connection to Google Docs was blocked or offline.';

    if (allowFallback && target.docId === DEFAULT_GOOGLE_DOC_ID) {
      return getBuiltinMethylationLookupTemplate(
        `Using built-in verified snapshot of the Methylation SNP Lookup Sheet because live anonymous Google Docs sync could not connect (${reason}). To enable automatic live edits for all visitors without sign-in, set the Google Doc's Share setting to "Anyone with the link → Viewer" and click Refresh.`
      );
    }

    throw new Error(reason);
  }
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GisWindow {
  google?: {
    accounts?: {
      oauth2?: {
        initTokenClient: (config: {
          client_id: string;
          scope: string;
          callback: (resp: { access_token?: string; error?: string; error_description?: string }) => void;
          error_callback?: (err: { message?: string; type?: string }) => void;
        }) => GisTokenClient;
      };
    };
  };
}

let gisScriptPromise: Promise<void> | null = null;

function ensureGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Sign-In is only available in a browser window.'));
  }
  const win = window as unknown as GisWindow;
  if (win.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gisScriptPromise) return gisScriptPromise;

  gisScriptPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisScriptPromise = null;
      reject(new Error('Could not load Google Identity Services script.'));
    };
    document.head.appendChild(script);
  });

  return gisScriptPromise;
}

/**
 * Fetches a private/restricted Google Doc live via Google Sign-In OAuth 2.0 (`documents.readonly`)
 * and Google Docs REST API v1 (`https://docs.googleapis.com/v1/documents/<DOC_ID>?includeTabsContent=true`).
 */
export async function fetchPrivateGoogleDocViaOAuth(options: {
  clientId: string;
  target: ParsedGoogleDocTarget;
}): Promise<LookupSheetTemplate> {
  const { clientId, target } = options;
  if (!clientId.trim()) {
    throw new Error('A Google Cloud OAuth 2.0 Web Client ID is required for Google Sign-In.');
  }

  await ensureGoogleIdentityScript();
  const win = window as unknown as GisWindow;
  const oauth2 = win.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google OAuth client failed to initialize.');
  }

  const accessToken = await new Promise<string>((resolve, reject) => {
    const tokenClient = oauth2.initTokenClient({
      client_id: clientId.trim(),
      scope: 'https://www.googleapis.com/auth/documents.readonly',
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error_description || resp.error || 'Google Sign-In was cancelled.'));
          return;
        }
        resolve(resp.access_token);
      },
      error_callback: (err) => {
        reject(new Error(err.message || 'Google Sign-In popup was closed or blocked.'));
      },
    });
    tokenClient.requestAccessToken({ prompt: '' });
  });

  const apiUrl = `https://docs.googleapis.com/v1/documents/${encodeURIComponent(
    target.docId
  )}?includeTabsContent=true`;

  const res = await fetch(apiUrl, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new Error(
      `Google Docs API returned HTTP ${res.status}. Verify your Google account has view access to this document.`
    );
  }

  const docJson = (await res.json()) as GDocsApiDocument;
  return parseLookupGoogleDocsJson(docJson, {
    docId: target.docId,
    tabId: target.tabId,
    sourceUrl: target.canonicalUrl,
    sourceKind: 'live-google-api',
    fetchedAtIso: new Date().toISOString(),
  });
}
