import { del, get, set } from 'idb-keyval';
import { GenomePlatformKind, ParsedRawGenome } from '../domain/lookupTypes';
import {
  DEFAULT_SCORING_CONTROLS,
  ParsedReport,
  ScoringControls,
  SummaryViewMode,
  TextComfortSize,
} from '../domain/types';

const IDB_SESSION_PDF_KEY = 'glh_active_pdf_bytes_v1';
const IDB_SESSION_REPORT_KEY = 'glh_active_parsed_report_v1';
const IDB_SESSION_HANDLE_KEY = 'glh_active_file_handle_v1';
const IDB_STARRED_PREFIX = 'glh_starred_v1_';
const IDB_GENOME_META_KEY = 'glh_active_raw_genome_meta_v1';
const IDB_GENOME_TSV_KEY = 'glh_active_raw_genome_tsv_v1';

const LS_PREFS_KEY = 'glh_ui_prefs_v2';
const LS_COACH_OVERRIDE_KEY = 'glh_coach_config_override_v1';

export interface StoredUiPreferences {
  textSize: TextComfortSize;
  controls: ScoringControls;
  viewMode: SummaryViewMode;
}

export interface StoredCoachOverrides {
  driveFolderUrl?: string;
  dropboxUrl?: string;
  coachLabel?: string;
}

export interface RestoredSession {
  pdfBytes: Uint8Array | null;
  report: ParsedReport;
  hasFileHandle: boolean;
}

export function loadUiPreferences(): StoredUiPreferences {
  const fallback: StoredUiPreferences = {
    textSize: 'large', // Default to generous, comfortable typography for older/non-technical users
    controls: { ...DEFAULT_SCORING_CONTROLS },
    viewMode: 'articles',
  };
  if (typeof localStorage === 'undefined') return fallback;

  try {
    const raw = localStorage.getItem(LS_PREFS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StoredUiPreferences>;
    return {
      textSize:
        parsed.textSize === 'standard' ||
        parsed.textSize === 'large' ||
        parsed.textSize === 'xlarge'
          ? parsed.textSize
          : fallback.textSize,
      viewMode: parsed.viewMode === 'topics' ? 'topics' : 'articles',
      controls: {
        ...DEFAULT_SCORING_CONTROLS,
        ...(parsed.controls ?? {}),
      },
    };
  } catch {
    return fallback;
  }
}

export function saveUiPreferences(prefs: StoredUiPreferences): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(LS_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore quota errors cleanly
  }
}

export function loadStoredCoachOverrides(): StoredCoachOverrides {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(LS_COACH_OVERRIDE_KEY);
    return raw ? (JSON.parse(raw) as StoredCoachOverrides) : {};
  } catch {
    return {};
  }
}

export function saveStoredCoachOverrides(overrides: StoredCoachOverrides): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(LS_COACH_OVERRIDE_KEY, JSON.stringify(overrides));
  } catch {
    // Ignore quota errors
  }
}

export async function saveActiveReportSession(
  pdfBytes: Uint8Array,
  report: ParsedReport,
  fileHandle?: FileSystemFileHandle | null
): Promise<void> {
  try {
    // Clone so detached buffers can never corrupt IndexedDB writes
    const copy = new Uint8Array(pdfBytes.byteLength);
    copy.set(pdfBytes);
    await Promise.all([
      set(IDB_SESSION_PDF_KEY, copy),
      set(IDB_SESSION_REPORT_KEY, report),
      fileHandle ? set(IDB_SESSION_HANDLE_KEY, fileHandle) : del(IDB_SESSION_HANDLE_KEY),
    ]);
  } catch {
    // IndexedDB may be disabled in strict incognito modes; fail gracefully
  }
}

export async function restoreActiveReportSession(): Promise<RestoredSession | null> {
  try {
    const [pdfBytes, report, handle] = await Promise.all([
      get<Uint8Array>(IDB_SESSION_PDF_KEY),
      get<ParsedReport>(IDB_SESSION_REPORT_KEY),
      get<FileSystemFileHandle>(IDB_SESSION_HANDLE_KEY),
    ]);
    if (!report) return null;
    return {
      pdfBytes: pdfBytes instanceof Uint8Array ? pdfBytes : null,
      report,
      hasFileHandle: Boolean(handle),
    };
  } catch {
    return null;
  }
}

/**
 * Re-reads PDF bytes from a stored FileSystemFileHandle if browser security requires
 * re-granting permission after a browser restart.
 */
export async function reloadPdfFromStoredHandle(): Promise<Uint8Array | null> {
  try {
    const handle = await get<
      FileSystemFileHandle & {
        queryPermission?: (opts: { mode: 'read' }) => Promise<PermissionState>;
        requestPermission?: (opts: { mode: 'read' }) => Promise<PermissionState>;
      }
    >(IDB_SESSION_HANDLE_KEY);
    if (!handle) return null;

    if (typeof handle.queryPermission === 'function') {
      let perm = await handle.queryPermission({ mode: 'read' });
      if (perm !== 'granted' && typeof handle.requestPermission === 'function') {
        perm = await handle.requestPermission({ mode: 'read' });
      }
      if (perm !== 'granted') return null;
    }

    const file = await handle.getFile();
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    await set(IDB_SESSION_PDF_KEY, bytes);
    return bytes;
  } catch {
    return null;
  }
}

export async function loadStarredIds(reportFingerprint: string): Promise<Set<string>> {
  try {
    const arr = await get<string[]>(`${IDB_STARRED_PREFIX}${reportFingerprint}`);
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

export async function saveStarredIds(
  reportFingerprint: string,
  starred: Set<string>
): Promise<void> {
  try {
    await set(`${IDB_STARRED_PREFIX}${reportFingerprint}`, Array.from(starred));
  } catch {
    // Ignore IDB errors
  }
}

export interface StoredRawGenomeMeta {
  fileName: string;
  fileByteLength: number;
  genomeFingerprint: string;
  platform: GenomePlatformKind;
  buildLabel?: string;
  genomeDateLabel?: string;
  totalVariantsScanned: number;
  calledVariantsScanned: number;
  clientLabel?: string;
  manualFlipRsIds?: string[];
}

export interface RestoredGenomeSession {
  genome: ParsedRawGenome;
  clientLabel: string;
  manualFlipRsIds: Set<string>;
}

export async function saveActiveGenomeSession(
  genome: ParsedRawGenome,
  options?: { clientLabel?: string; manualFlipRsIds?: ReadonlySet<string> }
): Promise<void> {
  try {
    const lines: string[] = [];
    genome.genotypesByRsId.forEach((geno, rsId) => {
      lines.push(`${rsId}\t${geno}`);
    });
    const meta: StoredRawGenomeMeta = {
      fileName: genome.fileName,
      fileByteLength: genome.fileByteLength,
      genomeFingerprint: genome.genomeFingerprint,
      platform: genome.platform,
      buildLabel: genome.buildLabel,
      genomeDateLabel: genome.genomeDateLabel,
      totalVariantsScanned: genome.totalVariantsScanned,
      calledVariantsScanned: genome.calledVariantsScanned,
      clientLabel: options?.clientLabel,
      manualFlipRsIds: options?.manualFlipRsIds ? Array.from(options.manualFlipRsIds) : [],
    };
    await Promise.all([
      set(IDB_GENOME_META_KEY, meta),
      set(IDB_GENOME_TSV_KEY, lines.join('\n')),
    ]);
  } catch {
    // Fail gracefully in private browsing / strict storage environments
  }
}

export async function restoreActiveGenomeSession(): Promise<RestoredGenomeSession | null> {
  try {
    const [meta, tsv] = await Promise.all([
      get<StoredRawGenomeMeta>(IDB_GENOME_META_KEY),
      get<string>(IDB_GENOME_TSV_KEY),
    ]);
    if (!meta || typeof tsv !== 'string' || !tsv) return null;

    const map = new Map<string, string>();
    const rows = tsv.split('\n');
    for (const row of rows) {
      const tabIdx = row.indexOf('\t');
      if (tabIdx > 0) {
        map.set(row.slice(0, tabIdx), row.slice(tabIdx + 1));
      }
    }
    if (map.size === 0) return null;

    return {
      genome: {
        fileName: meta.fileName,
        fileByteLength: meta.fileByteLength,
        genomeFingerprint: meta.genomeFingerprint,
        platform: meta.platform,
        buildLabel: meta.buildLabel,
        genomeDateLabel: meta.genomeDateLabel,
        totalVariantsScanned: meta.totalVariantsScanned,
        calledVariantsScanned: meta.calledVariantsScanned,
        genotypesByRsId: map,
      },
      clientLabel: meta.clientLabel ?? '',
      manualFlipRsIds: new Set(meta.manualFlipRsIds ?? []),
    };
  } catch {
    return null;
  }
}

export async function clearAllLocalSessionData(reportFingerprint?: string): Promise<void> {
  try {
    const tasks: Promise<void>[] = [
      del(IDB_SESSION_PDF_KEY),
      del(IDB_SESSION_REPORT_KEY),
      del(IDB_SESSION_HANDLE_KEY),
      del(IDB_GENOME_META_KEY),
      del(IDB_GENOME_TSV_KEY),
    ];
    if (reportFingerprint) {
      tasks.push(del(`${IDB_STARRED_PREFIX}${reportFingerprint}`));
    }
    await Promise.all(tasks);
  } catch {
    // Ignore IDB errors
  }
}

interface SavePickerWindow {
  showSaveFilePicker?: (options: {
    suggestedName: string;
    types: Array<{ description: string; accept: Record<string, string[]> }>;
  }) => Promise<{
    name: string;
    createWritable: () => Promise<{
      write: (data: Blob) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
}

export async function saveFileToLocalDisk(
  bytes: Uint8Array | string,
  suggestedFileName: string,
  mimeType: string
): Promise<{ saved: boolean; finalFileName: string }> {
  const blob =
    typeof bytes === 'string'
      ? new Blob([bytes], { type: mimeType })
      : new Blob([new Uint8Array(bytes)], { type: mimeType });

  const win = typeof window !== 'undefined' ? (window as unknown as SavePickerWindow) : null;
  const isPdf = mimeType === 'application/pdf';

  if (win && typeof win.showSaveFilePicker === 'function') {
    try {
      const handle = await win.showSaveFilePicker({
        suggestedName: suggestedFileName,
        types: [
          {
            description: isPdf ? 'PDF Document' : 'CSV Spreadsheet',
            accept: { [mimeType]: [isPdf ? '.pdf' : '.csv'] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return { saved: true, finalFileName: handle.name || suggestedFileName };
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        return { saved: false, finalFileName: suggestedFileName };
      }
      // Fall through to standard anchor download if showSaveFilePicker failed for non-abort reason
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = suggestedFileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return { saved: true, finalFileName: suggestedFileName };
}
