// Test helper (19.1a plan Step 1): a tiny zip writer, so tests build packages in memory. Only what
// the zip tests need: stored and deflated entries, an archive comment, a data descriptor, a local
// extra field, any method number, the encrypted flag, and recorded sizes that lie.
const { crc32, deflateRawSync } = (await import('node:zlib' as string)) as {
  crc32: (data: Uint8Array) => number;
  deflateRawSync: (data: Uint8Array) => Uint8Array<ArrayBuffer>;
};

/** Record signatures (APPNOTE.TXT), also used by tests that look inside a zip. */
export const SIGNATURE = {
  local: 0x04034b50,
  dataDescriptor: 0x08074b50,
  central: 0x02014b50,
  end: 0x06054b50,
  zip64End: 0x06064b50,
  zip64Locator: 0x07064b50,
};
/** Length of the end-of-central-directory record with no archive comment. */
export const END_RECORD_LENGTH = 22;

const STORED = 0;
const DEFLATED = 8;
const VERSION = 20;
const FLAG_ENCRYPTED = 1 << 0;
const FLAG_DATA_DESCRIPTOR = 1 << 3;

export interface TestEntry {
  name: string;
  data: Uint8Array | string;
  /** Deflate the data (method 8); otherwise it's stored (method 0). */
  deflate?: boolean;
  /** The method number written in both headers; the data is then written as given. */
  method?: number;
  /** Sets flag bit 0, as a password-protected entry has. */
  encrypted?: boolean;
  /** Sets flag bit 3: zero CRC and sizes in the local header, a data descriptor after the data. */
  dataDescriptor?: boolean;
  /** An extra field in the local header only (the central one stays empty). */
  localExtra?: Uint8Array;
  /** The uncompressed size recorded in both headers in place of the real one. */
  size?: number;
  /** The compressed size recorded in both headers in place of the real one. */
  compressedSize?: number;
}

const encoder = new TextEncoder();

function concat(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** Little-endian fields, each [width in bytes, value]. */
function fields(...values: [2 | 4, number][]): Uint8Array {
  const out = new Uint8Array(values.reduce((total, [width]) => total + width, 0));
  const view = new DataView(out.buffer);
  let at = 0;
  for (const [width, value] of values) {
    if (width === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += width;
  }
  return out;
}

/** The bytes of a zip holding `entries` in order, then `comment` as the archive comment. */
export function zipBytes(entries: TestEntry[], comment = ''): Uint8Array<ArrayBuffer> {
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    const raw = typeof entry.data === 'string' ? encoder.encode(entry.data) : entry.data;
    const body = entry.deflate ? deflateRawSync(raw) : raw;
    const method = entry.method ?? (entry.deflate ? DEFLATED : STORED);
    const flags =
      (entry.encrypted ? FLAG_ENCRYPTED : 0) | (entry.dataDescriptor ? FLAG_DATA_DESCRIPTOR : 0);
    const crc = crc32(raw);
    const compressedSize = entry.compressedSize ?? body.length;
    const size = entry.size ?? raw.length;
    const name = encoder.encode(entry.name);
    const localExtra = entry.localExtra ?? new Uint8Array();
    const inLocal = entry.dataDescriptor ? [0, 0, 0] : [crc, compressedSize, size];
    const local = concat([
      fields([4, SIGNATURE.local], [2, VERSION], [2, flags], [2, method], [2, 0], [2, 0]),
      fields([4, inLocal[0]], [4, inLocal[1]], [4, inLocal[2]]),
      fields([2, name.length], [2, localExtra.length]),
      name,
      localExtra,
      body,
      entry.dataDescriptor
        ? fields([4, SIGNATURE.dataDescriptor], [4, crc], [4, compressedSize], [4, size])
        : new Uint8Array(),
    ]);
    centrals.push(
      concat([
        fields([4, SIGNATURE.central], [2, VERSION], [2, VERSION], [2, flags], [2, method]),
        fields([2, 0], [2, 0], [4, crc], [4, compressedSize], [4, size]),
        fields([2, name.length], [2, 0], [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]),
        name,
      ]),
    );
    locals.push(local);
    offset += local.length;
  }
  const directory = concat(centrals);
  const note = encoder.encode(comment);
  const end = fields(
    [4, SIGNATURE.end],
    [2, 0],
    [2, 0],
    [2, entries.length],
    [2, entries.length],
    [4, directory.length],
    [4, offset],
    [2, note.length],
  );
  return concat([...locals, directory, end, note]);
}
