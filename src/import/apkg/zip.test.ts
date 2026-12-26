import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApkgRefusal } from './refusal';
import { END_RECORD_LENGTH, zipBytes } from './testZip';
import { openZip } from './zip';

// 19.1a code review r1: sizes and offsets running past the file are refused before reading, and
// only as an ApkgRefusal (a RangeError from a DataView would be a bug); a browser without
// DecompressionStream is a bug to report, not a damaged package.
const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
const TWO_MB = 2 * 1024 * 1024;
const SLICED_LIMIT = 100 * 1024;
const CENTRAL_LENGTH = 46;

/** A Blob of `bytes` that counts how many bytes its slices hold. */
function counted(bytes: Uint8Array<ArrayBuffer>) {
  const blob = new Blob([bytes]);
  const file = {
    sliced: 0,
    size: blob.size,
    slice(start?: number, end?: number) {
      const part = blob.slice(start, end);
      file.sliced += part.size;
      return part;
    },
  };
  return file;
}

describe('sizes running past the end of the file are refused before reading', () => {
  it('refuses a directory size larger than the file without slicing the file', async () => {
    const bytes = zipBytes([{ name: 'audio.mp3', data: new Uint8Array(TWO_MB) }]);
    const end = bytes.length - END_RECORD_LENGTH;
    viewOf(bytes).setUint32(end + 12, 0xfffffff0, true);
    viewOf(bytes).setUint32(end + 16, 0, true);
    const file = counted(bytes);
    await expect(openZip(file)).rejects.toThrow(ApkgRefusal);
    expect(file.sliced).toBeLessThan(SLICED_LIMIT);
  });

  it('refuses an entry whose compressed size runs past the file without reading on', async () => {
    const bytes = zipBytes([
      { name: 'bad', data: 'x', compressedSize: 0xffffffef },
      { name: 'audio.mp3', data: new Uint8Array(TWO_MB) },
    ]);
    const file = counted(bytes);
    const zip = await openZip(file);
    file.sliced = 0;
    await expect(zip.read('bad')).rejects.toThrow(ApkgRefusal);
    expect(file.sliced).toBeLessThan(SLICED_LIMIT);
  });
});

describe('only ApkgRefusal, never a DataView RangeError', () => {
  it('refuses an entry whose local header would start in the last few bytes', async () => {
    const bytes = zipBytes([{ name: 'a', data: 'x' }], 'PK\u0003\u0004 tail');
    const end = bytes.length - END_RECORD_LENGTH - 'PK\u0003\u0004 tail'.length;
    const directory = viewOf(bytes).getUint32(end + 16, true);
    viewOf(bytes).setUint32(directory + 42, bytes.length - 9, true);
    const zip = await openZip(new Blob([bytes]));
    await expect(zip.read('a')).rejects.toThrow(ApkgRefusal);
  });

  it('refuses an end record counting more entries than the directory holds', async () => {
    const bytes = zipBytes([{ name: 'a', data: 'x' }]);
    viewOf(bytes).setUint16(bytes.length - END_RECORD_LENGTH + 10, 2, true);
    await expect(openZip(new Blob([bytes]))).rejects.toThrow(ApkgRefusal);
  });

  it('refuses a central entry cut short by the end of the directory', async () => {
    const bytes = zipBytes([{ name: 'a', data: 'x' }]);
    const end = bytes.length - END_RECORD_LENGTH;
    viewOf(bytes).setUint32(end + 12, CENTRAL_LENGTH, true);
    await expect(openZip(new Blob([bytes]))).rejects.toThrow(ApkgRefusal);
  });
});

describe('a browser without DecompressionStream', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('fails a deflated entry as a bug, not damage; stored ones still read', async () => {
    const zip = await openZip(
      new Blob([
        zipBytes([
          { name: 'collection.anki21', data: 'кошка\tcat\n'.repeat(20), deflate: true },
          { name: 'media', data: '{}' },
        ]),
      ]),
    );
    vi.stubGlobal('DecompressionStream', undefined);
    const failure = await zip.read('collection.anki21').catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(TypeError);
    expect(new TextDecoder().decode(await zip.read('media'))).toBe('{}');
  });
});

// 19.2 code review r1: inflating stops once output passes the entry's listed size (a zip bomb),
// instead of filling memory first and checking the length after
describe('an entry that inflates past its listed size', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('stops reading the inflated stream and refuses it as damaged', async () => {
    const zip = await openZip(new Blob([zipBytes([{ name: 'big', data: 'a', deflate: true }])]));
    let pulled = 0;
    const CHUNKS = 1000;
    // A stand-in inflater that would give 1,000 chunks of 64 KiB for any input
    class Endless {
      writable = new WritableStream();
      readable = new ReadableStream<Uint8Array>({
        pull(output) {
          pulled += 1;
          if (pulled > CHUNKS) output.close();
          else output.enqueue(new Uint8Array(64 * 1024));
        },
      });
    }
    vi.stubGlobal('DecompressionStream', Endless);
    await expect(zip.read('big')).rejects.toThrow(/damaged/);
    expect(pulled).toBeLessThan(10);
  });
});
