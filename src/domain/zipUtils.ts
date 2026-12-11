/**
 * Zero-dependency ZIP & GZIP streaming utilities for client-side .docx, .zip, and .gz parsing.
 *
 * Compatibility note:
 * Older Safari (<16.4) and Node 18 (<20) support `DecompressionStream('gzip')` cleanly
 * even where `DecompressionStream('deflate-raw')` throws ERR_INVALID_ARG_VALUE.
 * Because every ZIP Central Directory entry already stores the exact IEEE CRC-32 and
 * uncompressed byte length (mod 2^32), wrapping a ZIP entry's raw DEFLATE stream in a
 * standard 10-byte RFC 1952 GZIP header + 8-byte CRC32/ISIZE trailer lets
 * `DecompressionStream('gzip')` stream-decompress any ZIP/DOCX entry natively in all
 * modern browsers and Node 18+ without external libraries.
 */

export interface ZipEntryInfo {
  name: string;
  compressionMethod: number; // 0 = Stored, 8 = Deflate
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

const ZIP_LOCAL_MAGIC = 0x04034b50;
const ZIP_CD_MAGIC = 0x02014b50;
const ZIP_EOCD_MAGIC = 0x06054b50;

export function isZipBytes(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05) &&
    (bytes[3] === 0x04 || bytes[3] === 0x06)
  );
}

export function isGzipBytes(bytes: Uint8Array): boolean {
  return bytes.byteLength >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

/**
 * Parses the ZIP Central Directory from the end of a Uint8Array.
 */
export function listZipEntries(bytes: Uint8Array): ZipEntryInfo[] {
  if (!isZipBytes(bytes) || bytes.byteLength < 22) {
    throw new Error('File is not a valid ZIP or DOCX archive.');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minEocdOffset = Math.max(0, bytes.byteLength - 65557);
  let eocdOffset = -1;

  for (let i = bytes.byteLength - 22; i >= minEocdOffset; i--) {
    if (view.getUint32(i, true) === ZIP_EOCD_MAGIC) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset < 0) {
    throw new Error('Corrupted ZIP archive: End of Central Directory record not found.');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);

  if (cdOffset === 0xffffffff || totalEntries === 0xffff) {
    throw new Error('ZIP64 archives larger than 4 GB are not supported in browser memory.');
  }

  const decoder = new TextDecoder('utf-8');
  const entries: ZipEntryInfo[] = [];

  for (let idx = 0; idx < totalEntries; idx++) {
    if (cdOffset + 46 > bytes.byteLength) {
      break;
    }
    const sig = view.getUint32(cdOffset, true);
    if (sig !== ZIP_CD_MAGIC) {
      throw new Error('Corrupted ZIP Central Directory header.');
    }

    const compressionMethod = view.getUint16(cdOffset + 10, true);
    const crc32 = view.getUint32(cdOffset + 16, true);
    const compressedSize = view.getUint32(cdOffset + 20, true);
    const uncompressedSize = view.getUint32(cdOffset + 24, true);
    const fileNameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);

    const nameBytes = bytes.subarray(cdOffset + 46, cdOffset + 46 + fileNameLen);
    const name = decoder.decode(nameBytes);

    entries.push({
      name,
      compressionMethod,
      crc32,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });

    cdOffset += 46 + fileNameLen + extraLen + commentLen;
  }

  return entries;
}

export function uint8ArrayToStream(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        if (chunk.byteLength > 0) {
          controller.enqueue(chunk);
        }
      }
      controller.close();
    },
  });
}

/**
 * Returns a decompressed byte ReadableStream for a specific ZIP entry.
 */
export function extractZipEntryStream(
  zipBytes: Uint8Array,
  entry: ZipEntryInfo
): ReadableStream<Uint8Array> {
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  const localOff = entry.localHeaderOffset;

  if (localOff + 30 > zipBytes.byteLength || view.getUint32(localOff, true) !== ZIP_LOCAL_MAGIC) {
    throw new Error(`Invalid local file header in archive for "${entry.name}".`);
  }

  const localNameLen = view.getUint16(localOff + 26, true);
  const localExtraLen = view.getUint16(localOff + 28, true);
  const dataStart = localOff + 30 + localNameLen + localExtraLen;
  const dataEnd = dataStart + entry.compressedSize;

  if (dataEnd > zipBytes.byteLength) {
    throw new Error(`Truncated ZIP entry data for "${entry.name}".`);
  }

  const payload = zipBytes.subarray(dataStart, dataEnd);

  if (entry.compressionMethod === 0) {
    return uint8ArrayToStream([payload]);
  }

  if (entry.compressionMethod === 8) {
    // Wrap raw DEFLATE stream in RFC 1952 GZIP header (10 bytes) + CRC32/ISIZE trailer (8 bytes)
    const header = new Uint8Array([0x1f, 0x8b, 0x08, 0x00, 0, 0, 0, 0, 0, 0x03]);
    const trailer = new Uint8Array(8);
    const trailerView = new DataView(trailer.buffer);
    trailerView.setUint32(0, entry.crc32 >>> 0, true);
    trailerView.setUint32(4, entry.uncompressedSize >>> 0, true);

    return decompressGzipStream(uint8ArrayToStream([header, payload, trailer]));
  }

  throw new Error(
    `Unsupported ZIP compression method (${entry.compressionMethod}) for "${entry.name}".`
  );
}

/**
 * Extracts a single UTF-8 text file from a ZIP or DOCX archive.
 */
export async function extractZipEntryText(
  zipBytes: Uint8Array,
  matcher: string | ((entryName: string) => boolean)
): Promise<{ entry: ZipEntryInfo; text: string }> {
  const entries = listZipEntries(zipBytes);
  const target =
    typeof matcher === 'string'
      ? entries.find((e) => e.name === matcher)
      : entries.find((e) => !e.name.endsWith('/') && matcher(e.name));

  if (!target) {
    const targetDesc = typeof matcher === 'string' ? matcher : 'matching file';
    throw new Error(`Archive does not contain expected entry (${targetDesc}).`);
  }

  const stream = extractZipEntryStream(zipBytes, target);
  const text = await new Response(stream).text();
  return { entry: target, text };
}

/**
 * Pipes a GZIP-compressed byte stream through DecompressionStream('gzip').
 */
export function decompressGzipStream(
  compressedStream: ReadableStream<Uint8Array>
): ReadableStream<Uint8Array> {
  const ds = new DecompressionStream('gzip') as unknown as ReadableWritablePair<
    Uint8Array,
    Uint8Array
  >;
  return compressedStream.pipeThrough(ds);
}

/**
 * Yields lines one-by-one from any UTF-8 byte stream with bounded constant memory.
 */
export async function* readLinesFromStream(
  byteStream: ReadableStream<Uint8Array>,
  onProgressBytes?: (uncompressedBytesRead: number) => void
): AsyncGenerator<string, void, unknown> {
  const reader = byteStream.getReader();
  const decoder = new TextDecoder('utf-8');
  let carry = '';
  let totalBytes = 0;
  let lastReportedBytes = 0;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      totalBytes += value.byteLength;
      if (onProgressBytes && totalBytes - lastReportedBytes >= 524288) {
        lastReportedBytes = totalBytes;
        onProgressBytes(totalBytes);
      }

      const chunkText = decoder.decode(value, { stream: true });
      const combined = carry + chunkText;
      let lineStart = 0;

      for (let i = 0; i < combined.length; i++) {
        const ch = combined.charCodeAt(i);
        if (ch === 10) {
          // '\n' (strip optional preceding '\r')
          const end = i > lineStart && combined.charCodeAt(i - 1) === 13 ? i - 1 : i;
          yield combined.slice(lineStart, end);
          lineStart = i + 1;
        }
      }

      carry = combined.slice(lineStart);
    }

    const tail = carry + decoder.decode();
    if (tail.length > 0) {
      const cleanTail = tail.endsWith('\r') ? tail.slice(0, -1) : tail;
      if (cleanTail.length > 0) {
        yield cleanTail;
      }
    }
    if (onProgressBytes) {
      onProgressBytes(totalBytes);
    }
  } finally {
    reader.releaseLock();
  }
}
