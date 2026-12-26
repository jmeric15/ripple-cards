import { describe, expect, it } from 'vitest';
import { ApkgRefusal } from './refusal';
import { END_RECORD_LENGTH, SIGNATURE, zipBytes, type TestEntry } from './testZip';
import { openZip } from './zip';

// Acceptance, 19.1a plan v2 Step 1 (zip reader). Sources: request.md:19 "M19 Anki .apkg import,
// all in the browser (nothing leaves the phone)"; milestone:N = .git/ripple-m17-20-plan.md line N:
// 317-320 "a zip index of our own that reads only the end record and central directory through
// File.slice(), then slices out just the entries needed …, so a deck of hundreds of MB of audio is
// never read whole; DecompressionStream('deflate-raw')"; 326-328 "the end record (and the zip64 end
// record …), the central directory, and one entry's bytes by name, through Blob.slice; stored and
// deflated entries; anything else refused with a message"; 333-337 "stored and deflated entries, a
// damaged file. The zip64 path is tested against a tiny made-up fixture from an independent
// writer". Zip format facts are plan Step 1's own. Refusals are pinned as ApkgRefusal only (no zip
// wording is set: index.md, Unsettled); each refused entry sits beside one that reads.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL) => Uint8Array<ArrayBuffer>;
};

const encode = (text: string) => new TextEncoder().encode(text);
const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const blobOf = (bytes: Uint8Array<ArrayBuffer>) => new Blob([bytes]);
const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
const open = (entries: TestEntry[], comment?: string) =>
  openZip(blobOf(zipBytes(entries, comment)));
/** Expects the call to fail with an ApkgRefusal, thrown or rejected, and no other error. */
const expectRefusal = (call: () => Promise<unknown>) =>
  expect(async () => call()).rejects.toThrow(ApkgRefusal);

const EVERY_BYTE = Uint8Array.from({ length: 256 }, (_, i) => i);
const RUSSIAN_LINES = 'кошка\tcat\nсобака\tdog\n'.repeat(40);

describe('openZip and read: stored and deflated entries (milestone:326-328, 333-334)', () => {
  it('reads a stored and a deflated entry back exactly, and names lists every entry', async () => {
    const zip = await open([
      { name: 'stored.bin', data: EVERY_BYTE },
      { name: 'deflated.txt', data: RUSSIAN_LINES, deflate: true },
    ]);
    expect(zip.names).toEqual(new Set(['stored.bin', 'deflated.txt']));
    expect(await zip.read('stored.bin')).toEqual(EVERY_BYTE);
    expect(decode(await zip.read('deflated.txt'))).toBe(RUSSIAN_LINES);
  });

  // An archive of 0 entries is a zip: only the end record
  it('opens an archive with no entries, with no names', async () => {
    expect((await open([])).names).toEqual(new Set());
  });

  // plan Step 1 read(): a data descriptor (flag bit 3) leaves the local sizes zero
  it('reads an entry written with a data descriptor, and the entry after it', async () => {
    const zip = await open([
      { name: 'streamed.txt', data: RUSSIAN_LINES, deflate: true, dataDescriptor: true },
      { name: 'after.txt', data: 'after' },
    ]);
    expect(decode(await zip.read('streamed.txt'))).toBe(RUSSIAN_LINES);
    expect(decode(await zip.read('after.txt'))).toBe('after');
  });

  // plan Step 1 read(): the local header's own name and extra lengths, which can differ from the
  // central directory's
  it('reads an entry whose local header has an extra field the central one lacks', async () => {
    const localExtra = Uint8Array.from([0xfe, 0xca, 8, 0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const zip = await open([{ name: 'extra.txt', data: 'after an extra field', localExtra }]);
    expect(decode(await zip.read('extra.txt'))).toBe('after an extra field');
  });

  // plan Step 1.1: the end record is the last one whose comment length reaches the end of the
  // file; an archive comment can hold its signature (Python's own zipfile trips on this one)
  it('finds the end record behind an archive comment holding its signature', async () => {
    const comment = 'made by a test PK\u0005\u0006 then a fake end record that must be skipped';
    const zip = await open([{ name: 'a.txt', data: 'a' }], comment);
    expect(zip.names).toEqual(new Set(['a.txt']));
    expect(decode(await zip.read('a.txt'))).toBe('a');
  });
});

describe('read slices only what it needs (milestone:317-319)', () => {
  const FIVE_MB = 5 * 1024 * 1024;
  const SLICED_LIMIT = 100 * 1024;

  it('opens a package with a 5 MB entry and reads a small one, slicing under 100 KB', async () => {
    const blob = blobOf(
      zipBytes([
        { name: 'audio.mp3', data: new Uint8Array(FIVE_MB) },
        { name: 'collection.anki21', data: RUSSIAN_LINES, deflate: true },
      ]),
    );
    let sliced = 0;
    const zip = await openZip({
      size: blob.size,
      slice: (start?: number, end?: number, type?: string) => {
        const part = blob.slice(start, end, type);
        sliced += part.size;
        return part;
      },
    });
    expect(decode(await zip.read('collection.anki21'))).toBe(RUSSIAN_LINES);
    expect(sliced).toBeGreaterThan(0);
    expect(sliced).toBeLessThan(SLICED_LIMIT);
  });
});

describe('zip64 fixture from an independent writer (milestone:326-327, 335-337)', () => {
  // src/import/apkg/fixtures/zip64.zip, written by scripts/make-zip64-fixture.py (plan Step 1)
  // with Python's zipfile, ZIP_FILECOUNT_LIMIT = 2 and ZIP64_LIMIT = 10: these three entries in
  // this order, one.txt stored with the file comment "a file comment", two.txt deflated, three.txt
  // stored, and no archive comment; then the old end record's two counts patched to 0xFFFF and its
  // directory size and offset to 0xFFFFFFFF. Made-up text, no card data.
  const ZIP64_TEXT: Record<string, string> = {
    'one.txt': 'one: stored, with a file comment\n',
    'two.txt': 'two: deflated two two two two two two two two two\n',
    'three.txt': 'three\n',
  };
  // Sizes over 10 bytes go in the zip64 extra field, as do offsets past 10 (one.txt is at 0)
  const ZIP64_CENTRAL = [
    { name: 'one.txt', method: 0, sizesInExtra: true, offsetInExtra: false },
    { name: 'two.txt', method: 8, sizesInExtra: true, offsetInExtra: true },
    { name: 'three.txt', method: 0, sizesInExtra: false, offsetInExtra: true },
  ];
  const ALL_ONES_16 = 0xffff;
  const ALL_ONES_32 = 0xffffffff;
  const CENTRAL_HEADER_LENGTH = 46;
  const LOCATOR_LENGTH = 20;
  const fixture = () => readFileSync(new URL('./fixtures/zip64.zip', import.meta.url));
  const zip64EndAt = (view: DataView) =>
    Number(view.getBigUint64(view.byteLength - END_RECORD_LENGTH - LOCATOR_LENGTH + 8, true));

  /** The central directory entries, found by their signature (the fixture's text can't hold it). */
  const centralEntries = (bytes: Uint8Array) => {
    const view = viewOf(bytes);
    const entries = [];
    for (let at = 0; at + CENTRAL_HEADER_LENGTH <= bytes.length; at++) {
      if (view.getUint32(at, true) !== SIGNATURE.central) continue;
      const nameEnd = at + CENTRAL_HEADER_LENGTH + view.getUint16(at + 28, true);
      const commentAt = nameEnd + view.getUint16(at + 30, true);
      entries.push({
        name: decode(bytes.subarray(at + CENTRAL_HEADER_LENGTH, nameEnd)),
        method: view.getUint16(at + 10, true),
        sizesInExtra: [20, 24].every((field) => view.getUint32(at + field, true) === ALL_ONES_32),
        offsetInExtra: view.getUint32(at + 42, true) === ALL_ONES_32,
        comment: decode(bytes.subarray(commentAt, commentAt + view.getUint16(at + 32, true))),
      });
    }
    return entries;
  };

  // Guards on the fixture itself, so the read test below can pass only through the zip64 path
  it('has an old end record of sentinels only, a zip64 locator and a zip64 end record', () => {
    const view = viewOf(fixture());
    const end = view.byteLength - END_RECORD_LENGTH;
    expect(view.getUint32(end, true)).toBe(SIGNATURE.end);
    expect([8, 10].map((field) => view.getUint16(end + field, true))).toEqual([
      ALL_ONES_16,
      ALL_ONES_16,
    ]);
    expect([12, 16].map((field) => view.getUint32(end + field, true))).toEqual([
      ALL_ONES_32,
      ALL_ONES_32,
    ]);
    expect(view.getUint32(end - LOCATOR_LENGTH, true)).toBe(SIGNATURE.zip64Locator);
    expect(view.getUint32(zip64EndAt(view), true)).toBe(SIGNATURE.zip64End);
  });

  // plan Step 1: zip64 extra fields in all three shapes (sizes only, sizes and offset, offset
  // only), one entry deflated, one with a per-entry file comment
  it('has the three zip64 extra shapes, a deflated entry and a file comment', () => {
    const comments = ['a file comment', '', ''];
    expect(centralEntries(fixture())).toEqual(
      ZIP64_CENTRAL.map((entry, i) => ({ ...entry, comment: comments[i] })),
    );
  });

  it('lists the three names and reads each entry exactly', async () => {
    const zip = await openZip(blobOf(fixture()));
    expect(zip.names).toEqual(new Set(Object.keys(ZIP64_TEXT)));
    for (const [name, text] of Object.entries(ZIP64_TEXT)) {
      expect(decode(await zip.read(name))).toBe(text);
    }
  });

  // plan Step 1.2: zip64 fields are u64, refused as damaged past Number.MAX_SAFE_INTEGER
  it('refuses a zip64 directory offset past Number.MAX_SAFE_INTEGER', async () => {
    const bytes = fixture().slice();
    const view = viewOf(bytes);
    view.setBigUint64(zip64EndAt(view) + 48, 2n ** 53n, true);
    await expectRefusal(() => openZip(blobOf(bytes)));
  });
});

describe('refusals, each an ApkgRefusal (milestone:328, 333-334)', () => {
  it.each([
    ['an empty file', new Uint8Array()],
    ['text that isn’t a zip', encode('front,back\nкошка,cat\n')],
  ])('refuses %s as not a zip', async (_, bytes) => {
    await expectRefusal(() => openZip(blobOf(bytes)));
  });

  it('refuses a directory offset past the end of the file', async () => {
    const bytes = zipBytes([{ name: 'a.txt', data: 'a' }]);
    viewOf(bytes).setUint32(bytes.length - END_RECORD_LENGTH + 16, bytes.length + 100, true);
    await expectRefusal(() => openZip(blobOf(bytes)));
  });

  it('refuses a name the package doesn’t hold', async () => {
    const zip = await open([{ name: 'collection.anki2', data: 'x' }]);
    expect(decode(await zip.read('collection.anki2'))).toBe('x');
    await expectRefusal(() => zip.read('collection.anki21b'));
  });

  const words = encode('кошка\tcat\n'.repeat(20));
  it.each([
    ['method 12 (bzip2)', { method: 12 }],
    ['the encrypted flag', { encrypted: true }],
    ['corrupt deflate bytes', { method: 8, data: Uint8Array.from([0xff, 0xff, 0xff, 0xff]) }],
    ['an inflated length one over its recorded size', { deflate: true, size: words.length - 1 }],
    ['an inflated length one under its recorded size', { deflate: true, size: words.length + 1 }],
    ['a stored length unlike its recorded size', { size: words.length + 1 }],
    ['recorded sizes running past the end of the file', { size: 1e6, compressedSize: 1e6 }],
  ])('refuses an entry with %s, and reads its neighbour', async (_, fault) => {
    const zip = await open([
      { name: 'bad', data: words, ...fault },
      { name: 'good.txt', data: words, deflate: true },
    ]);
    expect(await zip.read('good.txt')).toEqual(words);
    await expectRefusal(() => zip.read('bad'));
  });
});
