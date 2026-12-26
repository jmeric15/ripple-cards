// Reads entries out of a zip package (an Anki .apkg) one at a time, by name, slicing the File so
// nothing else is read. Stored and deflated entries only; zip64 archives; no encryption, no CRC
// check (a wrong length is refused as damaged, and inflating stops past it). anki.ts reads
// the collection through it.
import { ApkgRefusal } from './refusal';

// Zip records (PKWARE's APPNOTE.TXT): signatures, fixed lengths and the flags Ripple reads.
const END = 0x06054b50;
const ZIP64_LOCATOR = 0x07064b50;
const ZIP64_END = 0x06064b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const END_LENGTH = 22;
const MAX_COMMENT = 0xffff;
const LOCATOR_LENGTH = 20;
const ZIP64_END_LENGTH = 56;
const CENTRAL_LENGTH = 46;
const LOCAL_LENGTH = 30;
const ZIP64_EXTRA = 0x0001;
/** A 32-bit size or offset holding this is in the zip64 extra field instead. */
const IN_ZIP64 = 0xffffffff;
const FLAG_ENCRYPTED = 1;
const STORED = 0;
const DEFLATED = 8;

const NOT_A_ZIP = "This file isn't an Anki package: Ripple can't find the list of files inside it.";
const missing = (name: string) => `This package has no "${name}" inside.`;
const encrypted = (name: string) =>
  `"${name}" in this package is password-protected, so Ripple can't read it.`;
const otherCompression = (name: string, method: number) =>
  `"${name}" in this package uses compression Ripple can't read (method ${method}).`;
const damaged = (name?: string) =>
  name === undefined
    ? 'Part of this package is damaged.'
    : `Part of this package is damaged ("${name}").`;

/** The package as picked: only its size and slices are read. */
type PackageFile = Pick<Blob, 'size' | 'slice'>;

export interface Zip {
  names: ReadonlySet<string>;
  /**
   * One entry's bytes, read with Blob.slice. Throws ApkgRefusal for a missing name, an encrypted
   * entry, compression other than stored or deflate, or a damaged entry.
   */
  read(name: string): Promise<Uint8Array>;
  /** One entry's unpacked size as the directory lists it. Throws ApkgRefusal for a missing name. */
  sizeOf(name: string): number;
}

interface Entry {
  flags: number;
  method: number;
  compressedSize: number;
  size: number;
  offset: number;
}

interface Directory {
  count: number;
  size: number;
  offset: number;
}

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
const decoder = new TextDecoder();

/** `length` bytes from `start`, refused as damaged before reading when the file ends first. */
async function bytesAt(file: PackageFile, start: number, length: number, name?: string) {
  if (start + length > file.size) throw new ApkgRefusal(damaged(name));
  return new Uint8Array(await file.slice(start, start + length).arrayBuffer());
}

/** A zip64 u64 field as a number, refused past what a number holds exactly. */
function safe(value: bigint): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new ApkgRefusal(damaged());
  return Number(value);
}

/** The zip64 end record's counts, when a locator sits just before the end record at `endAt`. */
async function zip64Directory(file: PackageFile, endAt: number): Promise<Directory | undefined> {
  if (endAt < LOCATOR_LENGTH) return undefined;
  const locator = viewOf(await bytesAt(file, endAt - LOCATOR_LENGTH, LOCATOR_LENGTH));
  if (locator.getUint32(0, true) !== ZIP64_LOCATOR) return undefined;
  const at = safe(locator.getBigUint64(8, true));
  const record = viewOf(await bytesAt(file, at, ZIP64_END_LENGTH));
  if (record.getUint32(0, true) !== ZIP64_END) throw new ApkgRefusal(damaged());
  return {
    count: safe(record.getBigUint64(32, true)),
    size: safe(record.getBigUint64(40, true)),
    offset: safe(record.getBigUint64(48, true)),
  };
}

// Always checks for the zip64 locator, not only behind 0xFFFF sentinels: Python's writer keeps the
// real counts in the old end record.
async function findDirectory(file: PackageFile): Promise<Directory> {
  const tailAt = Math.max(0, file.size - END_LENGTH - MAX_COMMENT);
  const tail = await bytesAt(file, tailAt, file.size - tailAt);
  const view = viewOf(tail);
  for (let at = tail.length - END_LENGTH; at >= 0; at--) {
    if (view.getUint32(at, true) !== END) continue;
    // A comment can hold the signature: the real record's comment reaches the end of the file.
    if (at + END_LENGTH + view.getUint16(at + 20, true) !== tail.length) continue;
    const zip64 = await zip64Directory(file, tailAt + at);
    const old = { count: view.getUint16(at + 10, true), size: view.getUint32(at + 12, true) };
    return zip64 ?? { ...old, offset: view.getUint32(at + 16, true) };
  }
  throw new ApkgRefusal(NOT_A_ZIP);
}

/** The u64 values of a zip64 extra field among an entry's extra fields. */
function zip64Values(extra: Uint8Array): number[] {
  const view = viewOf(extra);
  for (let at = 0; at + 4 <= extra.length; at += 4 + view.getUint16(at + 2, true)) {
    if (view.getUint16(at, true) !== ZIP64_EXTRA) continue;
    const length = Math.min(view.getUint16(at + 2, true), extra.length - at - 4);
    return Array.from({ length: Math.floor(length / 8) }, (_, i) =>
      safe(view.getBigUint64(at + 4 + i * 8, true)),
    );
  }
  return [];
}

async function readDirectory(file: PackageFile, directory: Directory): Promise<Map<string, Entry>> {
  const bytes = await bytesAt(file, directory.offset, directory.size);
  const view = viewOf(bytes);
  const entries = new Map<string, Entry>();
  let at = 0;
  for (let i = 0; i < directory.count; i++) {
    if (at + CENTRAL_LENGTH > bytes.length || view.getUint32(at, true) !== CENTRAL) {
      throw new ApkgRefusal(damaged());
    }
    const nameAt = at + CENTRAL_LENGTH;
    const extraAt = nameAt + view.getUint16(at + 28, true);
    const next = extraAt + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    if (next > bytes.length) throw new ApkgRefusal(damaged());
    const name = decoder.decode(bytes.subarray(nameAt, extraAt));
    const zip64 = zip64Values(bytes.subarray(extraAt, extraAt + view.getUint16(at + 30, true)));
    // Each field holding IN_ZIP64 takes the next zip64 value, in this order.
    const field = (offset: number) => {
      const value = view.getUint32(at + offset, true);
      if (value !== IN_ZIP64) return value;
      const wide = zip64.shift();
      if (wide === undefined) throw new ApkgRefusal(damaged(name));
      return wide;
    };
    const size = field(24);
    const compressedSize = field(20);
    const offset = field(42);
    const flags = view.getUint16(at + 8, true);
    entries.set(name, {
      flags,
      method: view.getUint16(at + 10, true),
      size,
      compressedSize,
      offset,
    });
    at = next;
  }
  return entries;
}

async function inflate(body: Uint8Array<ArrayBuffer>, entry: Entry, name: string) {
  // Made outside the try: a browser without it is a bug to report, not a damaged package.
  const inflater = new DecompressionStream('deflate-raw');
  let length = 0;
  // Stops an entry that inflates past its listed size before it fills memory (a zip bomb)
  const limit = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, output) {
      length += chunk.length;
      if (length > entry.size) throw new ApkgRefusal(damaged(name));
      output.enqueue(chunk);
    },
  });
  try {
    const stream = new Blob([body]).stream().pipeThrough(inflater).pipeThrough(limit);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    throw new ApkgRefusal(damaged(name)); // the stream fails only on bytes that aren't deflate
  }
}

/**
 * An index of a zip package from its end record and central directory only, so reading one entry
 * never reads the rest (a deck can hold hundreds of MB of audio). Throws ApkgRefusal for a file
 * that isn't a zip or is damaged.
 */
export async function openZip(file: PackageFile): Promise<Zip> {
  const entries = await readDirectory(file, await findDirectory(file));
  const entryOf = (name: string) => {
    const entry = entries.get(name);
    if (!entry) throw new ApkgRefusal(missing(name));
    return entry;
  };
  return {
    names: new Set(entries.keys()),
    sizeOf: (name) => entryOf(name).size,
    async read(name) {
      const entry = entryOf(name);
      if (entry.flags & FLAG_ENCRYPTED) throw new ApkgRefusal(encrypted(name));
      if (entry.method !== STORED && entry.method !== DEFLATED) {
        throw new ApkgRefusal(otherCompression(name, entry.method));
      }
      // The local header's own name and extra lengths can differ from the central directory's.
      const local = viewOf(await bytesAt(file, entry.offset, LOCAL_LENGTH, name));
      if (local.getUint32(0, true) !== LOCAL) throw new ApkgRefusal(damaged(name));
      const dataAt =
        entry.offset + LOCAL_LENGTH + local.getUint16(26, true) + local.getUint16(28, true);
      // Sizes come from the central directory: a data descriptor leaves the local ones zero.
      const body = await bytesAt(file, dataAt, entry.compressedSize, name);
      const bytes = entry.method === STORED ? body : await inflate(body, entry, name);
      if (bytes.length !== entry.size) throw new ApkgRefusal(damaged(name));
      return bytes;
    },
  };
}
