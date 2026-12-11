/**
 * Streaming Client-Side Raw Genome Data Parser
 * ============================================
 * Supports raw DNA downloads (100% locally in the browser) from:
 *   - 23andMe (.txt, .zip)
 *   - SelfDecode (.txt, .tsv, .csv, .vcf, .vcf.gz, .zip)
 *   - AncestryDNA (.txt, .zip)
 *   - Standard clinical/imputed VCF (.vcf, .vcf.gz)
 *
 * Never uses the filename to guess file format; inspects magic bytes, header
 * metadata, and column structure directly.
 */

import { GenomePlatformKind, ParsedRawGenome } from './lookupTypes';
import {
  decompressGzipStream,
  extractZipEntryStream,
  isGzipBytes,
  isZipBytes,
  listZipEntries,
  readLinesFromStream,
  uint8ArrayToStream,
} from './zipUtils';

export interface ParseRawGenomeOptions {
  fileName?: string;
  /**
   * Optional set of lowercase rsIDs of interest. Standard chip files (<1.2M SNPs) store
   * all rsIDs in memory so switching lookup docs is instant; very large imputed VCFs
   * (>1.2M SNPs) retain targetRsIds plus the first 1.2M rsIDs to bound browser RAM.
   */
  targetRsIds?: ReadonlySet<string>;
  onProgress?: (variantsScanned: number) => void;
}

const MAX_UNFILTERED_RSIDS = 1_200_000;

function isPdfMagic(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 5 &&
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d // -
  );
}

function computeGenomeFingerprint(
  fileByteLength: number,
  totalVariants: number,
  samplePairs: string[]
): string {
  const seed = `${fileByteLength}:${totalVariants}:${samplePairs.slice(0, 24).join('|')}`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `genome_${(hash >>> 0).toString(16)}`;
}

function normalizeRawGenotypeToken(raw: string): string {
  const cleaned = raw.replace(/["'\s]/g, '').toUpperCase();
  if (
    !cleaned ||
    cleaned === '--' ||
    cleaned === '-' ||
    cleaned === '00' ||
    cleaned === '0' ||
    cleaned === 'NN' ||
    cleaned === 'N' ||
    cleaned === '..' ||
    cleaned === '.' ||
    cleaned === './.' ||
    cleaned === '.|.' ||
    cleaned === 'NC'
  ) {
    return '--';
  }

  // Handle slash/pipe separated bases like "A/G" or "I/D" in CSV exports
  if (cleaned.length === 3 && (cleaned[1] === '/' || cleaned[1] === '|')) {
    const a = cleaned[0];
    const b = cleaned[2];
    if (a === '0' || b === '0' || a === '-' || b === '-' || a === '.') return '--';
    if (/^[ACGTID]$/.test(a) && /^[ACGTID]$/.test(b)) {
      return `${a}${b}`;
    }
  }

  if (/^[ACGTID]{1,2}$/.test(cleaned)) {
    return cleaned;
  }

  return '--';
}

function decodeVcfGenotype(
  refRaw: string,
  altRaw: string,
  formatCol: string,
  sampleCol: string
): string {
  if (!sampleCol || sampleCol === '.' || sampleCol.startsWith('./.') || sampleCol.startsWith('.|.')) {
    return '--';
  }

  let gtSubfield = sampleCol;
  if (formatCol === 'GT' || formatCol.startsWith('GT:')) {
    const colonIdx = sampleCol.indexOf(':');
    gtSubfield = colonIdx >= 0 ? sampleCol.slice(0, colonIdx) : sampleCol;
  } else {
    const formatParts = formatCol.split(':');
    const gtIdx = formatParts.indexOf('GT');
    if (gtIdx < 0) return '--';
    const sampleParts = sampleCol.split(':');
    gtSubfield = sampleParts[gtIdx] ?? '';
  }

  if (!gtSubfield || gtSubfield.includes('.')) {
    return '--';
  }

  const cleanRef = refRaw.trim().toUpperCase();
  const altList = altRaw
    .trim()
    .toUpperCase()
    .split(',')
    .filter((a) => a && a !== '.');
  const alleles = [cleanRef, ...altList];

  const isSimpleSnp = alleles.every((a) => a.length === 1 && /^[ACGT]$/.test(a));
  const minAlleleLen = isSimpleSnp ? 1 : Math.min(...alleles.map((a) => a.length));

  const indices = gtSubfield.split(/[\/|]/);
  if (indices.length < 1 || indices.length > 2) {
    return '--';
  }

  const outChars: string[] = [];
  for (const idxStr of indices) {
    const idx = parseInt(idxStr, 10);
    if (Number.isNaN(idx) || idx < 0 || idx >= alleles.length) {
      return '--';
    }
    const seq = alleles[idx];
    if (isSimpleSnp) {
      outChars.push(seq);
    } else {
      // Indel normalization: longer allele = Insertion/Dup ('I'), shortest allele = Deletion/Ref ('D')
      outChars.push(seq.length > minAlleleLen ? 'I' : 'D');
    }
  }

  return outChars.join('');
}

function splitTabularLine(line: string): string[] {
  if (line.indexOf('\t') >= 0) {
    return line.split('\t').map((c) => c.trim());
  }
  if (line.indexOf(',') >= 0) {
    return line.split(',').map((c) => c.replace(/^["']|["']$/g, '').trim());
  }
  return line.trim().split(/\s+/);
}

function extractGenomeDateFromComment(line: string): string | undefined {
  // Pattern 1 (23andMe / SelfDecode PLINK): "at: Sun Nov  8 06:10:15 2020"
  const m1 = line.match(/at:\s+\w+\s+([A-Za-z]+\s+\d+\s+\d+:\d+:\d+\s+\d{4})/i);
  if (m1) return m1[1].replace(/\s+/g, ' ').trim();

  // Pattern 2: ISO YYYY-MM-DD
  const m2 = line.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (m2) return m2[1];

  // Pattern 3: MM/DD/YYYY
  const m3 = line.match(/\b(\d{1,2}\/\d{1,2}\/\d{4})\b/);
  if (m3) return m3[1];

  return undefined;
}

async function openGenomeByteStream(
  input: File | Uint8Array
): Promise<{ stream: ReadableStream<Uint8Array>; byteLength: number }> {
  if (input instanceof Uint8Array) {
    if (isPdfMagic(input)) {
      throw new Error(
        'That file is a PDF document. Please select your raw DNA data file from 23andMe, SelfDecode, or AncestryDNA (.txt, .csv, .vcf, or .zip).'
      );
    }

    if (isZipBytes(input)) {
      const entries = listZipEntries(input);
      if (entries.some((e) => e.name === 'word/document.xml')) {
        throw new Error(
          'That file is a Word (.docx) document rather than a raw genome data file. Please select your 23andMe or SelfDecode raw DNA data file (.txt, .csv, .vcf, or .zip).'
        );
      }

      const candidates = entries.filter(
        (e) =>
          !e.name.endsWith('/') &&
          !e.name.startsWith('__MACOSX/') &&
          !e.name.split('/').some((seg) => seg.startsWith('.')) &&
          !/readme|license|manifest/i.test(e.name)
      );

      if (candidates.length === 0) {
        throw new Error('No raw genome data file was found inside that .zip archive.');
      }

      // Prefer genetic extensions (.vcf, .vcf.gz, .txt, .tsv, .csv), tie-breaking by largest uncompressed size
      candidates.sort((a, b) => {
        const score = (name: string) =>
          /\.(vcf|vcf\.gz|txt|txt\.gz|tsv|csv)$/i.test(name) ? 1 : 0;
        const diff = score(b.name) - score(a.name);
        return diff !== 0 ? diff : b.uncompressedSize - a.uncompressedSize;
      });

      const chosen = candidates[0];
      const entryStream = extractZipEntryStream(input, chosen);
      if (/\.gz$/i.test(chosen.name)) {
        return {
          stream: decompressGzipStream(entryStream),
          byteLength: input.byteLength,
        };
      }
      return { stream: entryStream, byteLength: input.byteLength };
    }

    if (isGzipBytes(input)) {
      return {
        stream: decompressGzipStream(uint8ArrayToStream([input])),
        byteLength: input.byteLength,
      };
    }

    return {
      stream: uint8ArrayToStream([input]),
      byteLength: input.byteLength,
    };
  }

  // Input is a browser File: inspect only the first 8 bytes before deciding whether to stream or unzip!
  const headerBuf = await input.slice(0, 8).arrayBuffer();
  const headerBytes = new Uint8Array(headerBuf);

  if (isPdfMagic(headerBytes)) {
    throw new Error(
      'That file is a PDF document. Please select your raw DNA data file from 23andMe, SelfDecode, or AncestryDNA (.txt, .csv, .vcf, or .zip).'
    );
  }

  if (isZipBytes(headerBytes)) {
    // ZIP Central Directory lives at the end of the file; load archive buffer & stream-decompress entry
    const fullBytes = new Uint8Array(await input.arrayBuffer());
    return openGenomeByteStream(fullBytes);
  }

  const fileStream = input.stream() as ReadableStream<Uint8Array>;
  if (isGzipBytes(headerBytes)) {
    return {
      stream: decompressGzipStream(fileStream),
      byteLength: input.size,
    };
  }

  return {
    stream: fileStream,
    byteLength: input.size,
  };
}

/**
 * Parses a raw genome file (File or Uint8Array) locally and returns a fast rsID -> genotype lookup map.
 */
export async function parseRawGenomeFile(
  input: File | Uint8Array,
  options: ParseRawGenomeOptions = {}
): Promise<ParsedRawGenome> {
  const fileName =
    options.fileName || (typeof File !== 'undefined' && input instanceof File ? input.name : 'genome-raw.txt');

  const { stream, byteLength } = await openGenomeByteStream(input);

  let detectedPlatform: GenomePlatformKind | null = null;
  let buildLabel: string | undefined;
  let genomeDateLabel: string | undefined;
  let isVcfMode = false;
  let has5ColSplitAlleles = false;

  let totalVariantsScanned = 0;
  let calledVariantsScanned = 0;
  const genotypesByRsId = new Map<string, string>();
  const exactRsIdsSeen = new Set<string>();
  const fingerprintSamples: string[] = [];

  for await (const rawLine of readLinesFromStream(stream)) {
    if (!rawLine) continue;
    const firstChar = rawLine.charCodeAt(0);

    // Comment or VCF header line ('#')
    if (firstChar === 35) {
      const lower = rawLine.toLowerCase();
      if (!genomeDateLabel) {
        genomeDateLabel = extractGenomeDateFromComment(rawLine);
      }

      if (lower.startsWith('##fileformat=vcf')) {
        isVcfMode = true;
        if (!detectedPlatform) detectedPlatform = 'VCF';
      } else if (lower.startsWith('#chrom\tpos\tid')) {
        isVcfMode = true;
        if (!detectedPlatform) detectedPlatform = 'VCF';
      } else {
        if (lower.includes('selfdecode') || lower.includes('generated by plink')) {
          detectedPlatform = 'SelfDecode';
        } else if (lower.includes('23andme') && !detectedPlatform) {
          detectedPlatform = '23andMe';
        } else if (lower.includes('ancestrydna') && !detectedPlatform) {
          detectedPlatform = 'AncestryDNA';
        }

        if (lower.includes('allele1') && lower.includes('allele2')) {
          has5ColSplitAlleles = true;
          if (!detectedPlatform) detectedPlatform = 'AncestryDNA';
        }

        if (!buildLabel) {
          if (/grch38|hg38|build\s*38/i.test(rawLine)) {
            buildLabel = 'GRCh38 (Build 38)';
          } else if (/grch37|hg19|build\s*37/i.test(rawLine)) {
            buildLabel = 'GRCh37 (Build 37)';
          }
        }
      }
      continue;
    }

    if (isVcfMode) {
      // Fast scan of first 3 tab columns in VCF: CHROM \t POS \t ID
      const t1 = rawLine.indexOf('\t');
      if (t1 < 0) continue;
      const t2 = rawLine.indexOf('\t', t1 + 1);
      if (t2 < 0) continue;
      const t3 = rawLine.indexOf('\t', t2 + 1);
      if (t3 < 0) continue;

      totalVariantsScanned++;
      if (options.onProgress && totalVariantsScanned % 50000 === 0) {
        options.onProgress(totalVariantsScanned);
      }

      const idField = rawLine.slice(t2 + 1, t3);
      if (idField === '.' || (idField.indexOf('rs') < 0 && idField.indexOf('RS') < 0)) {
        continue;
      }

      const cols = rawLine.split('\t');
      if (cols.length < 10) continue;

      const genotype = decodeVcfGenotype(cols[3], cols[4], cols[8], cols[9]);
      if (genotype !== '--') {
        calledVariantsScanned++;
      }

      const idParts = idField.split(';');
      for (const part of idParts) {
        const cleanId = part.trim().toLowerCase();
        if (/^rs\d+$/.test(cleanId)) {
          const shouldStore =
            genotypesByRsId.size < MAX_UNFILTERED_RSIDS ||
            (options.targetRsIds ? options.targetRsIds.has(cleanId) : false);
          if (shouldStore) {
            const existing = genotypesByRsId.get(cleanId);
            if (!existing || existing === '--') {
              genotypesByRsId.set(cleanId, genotype);
            }
          }
          if (fingerprintSamples.length < 24 && genotype !== '--') {
            fingerprintSamples.push(`${cleanId}=${genotype}`);
          }
        }
      }
      continue;
    }

    // Tabular mode (23andMe / SelfDecode / AncestryDNA TSV or CSV)
    const cols = splitTabularLine(rawLine);
    if (cols.length < 2) continue;

    const col0 = cols[0].trim();
    const col0Lower = col0.toLowerCase();

    // Header row detection (e.g. "rsid\tchromosome\tposition\tallele1\tallele2")
    if (col0Lower === 'rsid' || col0Lower === 'snp' || col0Lower === 'id' || col0Lower === 'markername') {
      const joinedHeader = cols.join(' ').toLowerCase();
      if (joinedHeader.includes('allele1') && joinedHeader.includes('allele2')) {
        has5ColSplitAlleles = true;
        if (!detectedPlatform) detectedPlatform = 'AncestryDNA';
      }
      continue;
    }

    // Count valid variant rows (exact rs\d+, Illumina GSA/dup prefixes like GSA-rs4680, or internal probes i\d+)
    const isExactRsId = /^rs\d+$/.test(col0Lower);
    const embeddedRsMatches = isExactRsId
      ? [col0Lower]
      : Array.from(col0Lower.matchAll(/(?:^|[^a-z0-9])(rs\d+)(?=$|[^a-z0-9])/g), (m) => m[1]);
    const isInternalProbe = /^(i|vg|kgp|exm|gsa-|ilmn)\S*$/i.test(col0Lower);

    if (!isExactRsId && embeddedRsMatches.length === 0 && !isInternalProbe) {
      continue;
    }

    totalVariantsScanned++;
    if (options.onProgress && totalVariantsScanned % 50000 === 0) {
      options.onProgress(totalVariantsScanned);
    }

    let rawGenoStr = '';
    if (cols.length >= 5 && (has5ColSplitAlleles || (cols[3].length <= 1 && cols[4].length <= 1))) {
      has5ColSplitAlleles = true;
      rawGenoStr = `${cols[3].trim()}${cols[4].trim()}`;
    } else if (cols.length >= 4) {
      rawGenoStr = cols[3].trim();
    } else if (cols.length === 2) {
      rawGenoStr = cols[1].trim();
    } else {
      continue;
    }

    const genotype = normalizeRawGenotypeToken(rawGenoStr);
    if (genotype !== '--') {
      calledVariantsScanned++;
    }

    if (embeddedRsMatches.length > 0) {
      for (const rsToken of embeddedRsMatches) {
        const shouldStore =
          genotypesByRsId.size < MAX_UNFILTERED_RSIDS ||
          (options.targetRsIds ? options.targetRsIds.has(rsToken) : false);
        if (!shouldStore) continue;

        if (isExactRsId) {
          exactRsIdsSeen.add(rsToken);
          const existing = genotypesByRsId.get(rsToken);
          if (!existing || existing === '--' || genotype !== '--') {
            genotypesByRsId.set(rsToken, genotype);
          }
        } else if (!exactRsIdsSeen.has(rsToken)) {
          // Fallback for Illumina/SelfDecode probe IDs like "GSA-rs4680" when exact "rs4680" wasn't seen yet
          const existing = genotypesByRsId.get(rsToken);
          if (!existing || existing === '--') {
            genotypesByRsId.set(rsToken, genotype);
          }
        }

        if (fingerprintSamples.length < 24 && genotype !== '--') {
          fingerprintSamples.push(`${rsToken}=${genotype}`);
        }
      }
    }
  }

  if (totalVariantsScanned === 0 || genotypesByRsId.size === 0) {
    throw new Error(
      'No genetic rsID genotypes were found in that file. Please select a valid 23andMe, SelfDecode, AncestryDNA, or VCF raw genome data file.'
    );
  }

  const finalPlatform: GenomePlatformKind =
    detectedPlatform ??
    (isVcfMode ? 'VCF' : has5ColSplitAlleles ? 'AncestryDNA' : '23andMe');

  if (options.onProgress) {
    options.onProgress(totalVariantsScanned);
  }

  return {
    fileName,
    fileByteLength: byteLength,
    genomeFingerprint: computeGenomeFingerprint(
      byteLength,
      totalVariantsScanned,
      fingerprintSamples
    ),
    platform: finalPlatform,
    buildLabel,
    genomeDateLabel,
    totalVariantsScanned,
    calledVariantsScanned,
    genotypesByRsId,
  };
}
