import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../storage/connection';
import { openRippleDb, type RippleDb } from '../storage/db';
import { MAX_COLLECTION_BYTES } from './apkg/anki';
import { ApkgRefusal } from './apkg/refusal';
import { collectionEntry, dummyEntry, metaEntry, type TestCollection } from './apkg/testAnki';
import { zipBytes, type TestEntry } from './apkg/testZip';
import { readFile } from './importActions';
import { importInto, readCardFile, swapSides } from './runImport';

// Acceptance, 19.2 plan v3 Steps 1.3 (reading an .apkg) and 1.5 (the collection cap).
// request.md:19 "M19 Anki .apkg import, all in the browser"; milestone:N =
// .git/ripple-m17-20-plan.md line N; plan:N = the part plan v3. The two fixtures hold привет/hello
// (tags greet ru, a sound), кошка/"cat⇥with tab" and one cloze note, in Russian::Basics
// (anki.acceptance.test.ts R3_NOTES). Gate 1.N = request.md's Gate 1 item N (request.md:101-125).
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL) => Uint8Array<ArrayBuffer>;
};
const { zstdCompressSync, constants } = (await import('node:zlib' as string)) as {
  zstdCompressSync: (data: Uint8Array, options: object) => Uint8Array<ArrayBuffer>;
  constants: Record<string, number>;
};
const NOW = 1_800_000_000_000;
const DAY = 86_400_000;
const NOT_A_PACKAGE = "This file isn't an Anki deck package."; // anki.ts:24, plan:144
const R3 = [
  { front: 'привет', back: 'hello', tags: ['greet', 'ru'] },
  { front: 'кошка', back: 'cat\twith tab', tags: [] },
];
const fixture = (name: string) => readFileSync(new URL(`./apkg/fixtures/${name}`, import.meta.url));
const file = (bytes: Uint8Array<ArrayBuffer> | string, name = 'Russian.apkg') =>
  new File([bytes], name);
const words = (read: { cards: { front: string; back: string; tags: string[] }[] }) =>
  read.cards.map(({ front, back, tags }) => ({ front, back, tags }));

/** One note per `fields` entry (Basic, or Cloze when `mid` is 102), new cards in this order. */
const collection = (fields: string[][], deck = 'Russian', mid = 101): TestCollection => ({
  notetypes: [{ id: 101 }, { id: 102, cloze: true }],
  decks: [{ id: 201, name: deck }],
  notes: fields.map((note, i) => ({ id: i + 1, mid, fields: note })),
  cards: fields.map((_, i) => ({ id: 1001 + i, nid: i + 1, did: 201, due: i + 1 })),
});
/** Anki 26.11's default export (meta 3, zstd collection.anki21b), as bytes. */
const latest = (c: TestCollection) =>
  zipBytes([metaEntry(3), collectionEntry('collection.anki21b', c), dummyEntry()]);
/** "Support older Anki versions" ticked (meta 2, deflated collection.anki21), `entry` changed. */
const legacy = (c: TestCollection, entry: Partial<TestEntry> = {}) =>
  zipBytes([metaEntry(2), { ...collectionEntry('collection.anki21', c), ...entry }, dummyEntry()]);

/** A picked file that can only be sliced: reading it whole throws. */
function slicesOnly(bytes: Uint8Array<ArrayBuffer>, name: string): File {
  const blob = new Blob([bytes]);
  const whole = () => {
    throw new Error(`${name} was read whole`);
  };
  const slice = (start?: number, end?: number) => blob.slice(start, end);
  const methods = { arrayBuffer: whole, text: whole, stream: whole, bytes: whole };
  return { name, size: blob.size, type: '', slice, ...methods } as unknown as File;
}

let db: RippleDb;
beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  db = await openRippleDb();
});
afterEach(() => {
  db.close();
  vi.unstubAllGlobals();
});

describe('reading an .apkg (plan Step 1.3)', () => {
  // milestone:353-358, 361-362 "`::` is shown as ` · `"; plan Checks:141-143; Gate 1.11 sounds
  // counts notes; Gate 1.14 the cloze note isn't a skipped row
  it.each(['anki-latest.apkg', 'anki-legacy.apkg'])('reads %s as two words', async (name) => {
    const read = await readCardFile(db, file(fixture(name)));
    expect(words(read)).toEqual(R3);
    expect(read.suggested).toBe('Russian · Basics');
    expect(read.anki).toMatchObject({ swapped: false, cloze: 1, sounds: 1 });
    expect(read.skipped).toEqual([]);
  });

  // milestone:316-320, 485 (A13) "the rest of the file is never read whole"; plan Checks:138-139
  it('reads a package by slices only', async () => {
    const read = await readCardFile(db, slicesOnly(fixture('anki-latest.apkg'), 'Russian.apkg'));
    expect(words(read)).toEqual(R3);
  });

  // plan:57-61 a zip by its first bytes, whatever its name
  it.each(['Russian.apkg.zip', 'Russian'])('reads a package named %j', async (name) => {
    expect(words(await readCardFile(db, file(fixture('anki-legacy.apkg'), name)))).toEqual(R3);
  });

  // plan:59 anything else takes the text path as now, even a CSV starting "PK"
  it('reads a text file as text', async () => {
    const read = await readCardFile(db, file('PK,park\nhola,hello\n', 'cards.csv'));
    expect(read.cards.map((card) => card.front)).toEqual(['PK', 'hola']);
    expect(read.anki).toBeUndefined();
  });

  // plan:60-62 a damaged .apkg gets the zip reader's refusal, an .xlsx isn't read as text
  const xlsx = zipBytes([{ name: 'xl/workbook.xml', data: '<workbook/>' }]);
  it.each([
    ['an .apkg that is not a zip', file('hola,hello\n', 'deck.apkg'), ApkgRefusal],
    ['an .xlsx', file(xlsx, 'words.xlsx'), NOT_A_PACKAGE],
    ['an empty zip', file(zipBytes([]), 'empty.zip'), NOT_A_PACKAGE],
  ])('refuses %s', async (_, picked, refusal) => {
    await expect(readCardFile(db, picked)).rejects.toThrow(refusal);
  });

  // milestone:362 "::" as " · "; a 40-character cut (deck.ts DECK_NAME_MAX) ending in " ·" drops
  // it (plan:66-67); this parent is 38 characters
  it('cuts a long deck name to 40 characters without a dangling " ·"', async () => {
    const deck = 'Everyday Russian for beginners, part 1::Verbs';
    const read = await readCardFile(db, file(latest(collection([['кот', 'cat']], deck))));
    expect(read.suggested).toBe('Everyday Russian for beginners, part 1');
  });

  // Gate 1.3, 1.12 (request.md:104-105, 119-120) decks sharing no `::` prefix: the file's name
  it("suggests the file's name for notes in decks that share nothing", async () => {
    const decks = ['Russian', 'Spanish'];
    const mixed: TestCollection = {
      ...collection(decks.map((_, i) => [`слово${i}`, 'word'])),
      decks: decks.map((name, i) => ({ id: 201 + i, name })),
      cards: decks.map((_, i) => ({ id: 1001 + i, nid: i + 1, did: 201 + i, due: i + 1 })),
    };
    const read = await readCardFile(db, file(latest(mixed), 'Mixed words.apkg'));
    expect(read.cards.map((card) => card.front)).toEqual(['слово0', 'слово1']);
    expect(read.suggested).toBe('Mixed words');
  });

  // milestone:359-360 Swap front and back; plan:69-70 without reading again
  it('swaps front and back, and back again', async () => {
    const read = await readCardFile(db, file(fixture('anki-latest.apkg')));
    const swapped = await swapSides(read);
    expect(swapped.cards.map(({ front, back }) => [front, back])).toEqual([
      ['hello', 'привет'],
      ['cat\twith tab', 'кошка'],
    ]);
    expect(swapped.anki?.swapped).toBe(true);
    expect((await swapSides(swapped)).cards).toEqual(read.cards);
  });

  // Gate 1.13 (request.md:121-122) Swap keeps the suggestion, though the swapped fronts are all in
  // another deck
  it('keeps the suggested deck after a swap', async () => {
    const read = await readCardFile(db, file(fixture('anki-latest.apkg')));
    await importInto(db, await swapSides(read), 'English', NOW);
    const again = await readCardFile(db, file(fixture('anki-latest.apkg')));
    expect((await swapSides(again)).suggested).toBe('Russian · Basics');
  });

  // milestone:486 (A14) repeated fronts keep the last; after a swap the backs are the fronts
  it('finds the repeats again after a swap', async () => {
    const sameBack = [
      ['кот', 'cat'],
      ['кошка', 'cat'],
    ];
    const read = await readCardFile(db, file(latest(collection(sameBack))));
    expect(read.duplicates).toEqual([]);
    const swapped = await swapSides(read);
    expect(swapped.cards.map(({ front, back }) => [front, back])).toEqual([['cat', 'кошка']]);
    expect(swapped.duplicates).toEqual([{ front: 'cat', lines: [1, 2] }]);
  });

  // plan Goal "through the same deck step, merge and report a CSV uses"; milestone:363; plan
  // Checks:143 "re-import → 0 added, 2 unchanged"
  it('imports through the same merge and says what was left out', async () => {
    const read = await readCardFile(db, file(fixture('anki-latest.apkg')));
    const first = await importInto(db, read, read.suggested, NOW);
    expect(first.summary).toMatchObject({ added: 2, updated: 0, unchanged: 0 });
    expect(first.anki).toEqual({ cloze: 1, sounds: 1 });
    const again = await readCardFile(db, file(fixture('anki-legacy.apkg')));
    const second = await importInto(db, again, again.suggested, NOW + DAY);
    expect(second.summary).toMatchObject({ added: 0, updated: 0, unchanged: 2 });
  });
});

describe('an Anki deck with no words to import (plan Step 1.3, resultOf)', () => {
  afterEach(async () => {
    const raw = unwrap(await getDb());
    const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
    forceCloseDatabase(raw as never);
    await closed;
  });

  // milestone:363 the report still counts the cloze notes (plan:71-73)
  it('goes to the report with the cloze count', async () => {
    const notes = [
      ['{{c1::Москва}}', ''],
      ['{{c1::кот}}', ''],
    ];
    expect(await readFile(file(latest(collection(notes, 'Russian', 102))))).toMatchObject({
      status: 'done',
      result: { summary: null, anki: { cloze: 2, sounds: 0 } },
    });
  });

  // Gate 1.5 (request.md:107-108) a browser without DecompressionStream('deflate-raw') (iOS
  // before 16.4) gets the generic message with its own words, not "damaged"
  it('reports a browser that cannot inflate with the generic message', async () => {
    vi.stubGlobal('DecompressionStream', undefined);
    expect(await readFile(file(legacy(collection([['кот', 'cat']]))))).toEqual({
      status: 'error',
      message: expect.stringMatching(/^Couldn't import the file: .*DecompressionStream/),
    });
  });
});

// milestone:485 (A13) "no file-size cap unless that fails": it failed (plan:80-83), so one cap
describe('the collection cap (plan Step 1.5)', () => {
  const WORD = collection([['кот', 'cat']]);
  const TOO_BIG = /too big/i;
  const DAMAGED = /damaged/; // zip.ts:31-34

  // Gate 1.4 (request.md:106) 50 MiB unpacked: 50 × 1,048,576 bytes
  it('is 50 MiB', () => {
    expect(MAX_COLLECTION_BYTES).toBe(52_428_800);
  });

  it('refuses a collection listed over the cap before unpacking it', async () => {
    const pkg = legacy(WORD, { size: MAX_COLLECTION_BYTES + 1 });
    await expect(readCardFile(db, file(pkg))).rejects.toThrow(TOO_BIG);
  });

  // At the cap it is read, and this one, listed bigger than it is, is then damaged
  it('unpacks a collection listed at exactly the cap', async () => {
    const pkg = legacy(WORD, { size: MAX_COLLECTION_BYTES });
    await expect(readCardFile(db, file(pkg))).rejects.toThrow(DAMAGED);
  });

  it('refuses a deflated collection that unpacks past its listed size as damaged', async () => {
    await expect(readCardFile(db, file(legacy(WORD, { size: 100 })))).rejects.toThrow(DAMAGED);
  });

  // plan:88-89 Anki's zstd frames name no size, so only counting the output can tell
  it('refuses a zstd collection that unpacks past the cap', async () => {
    const zeros = new Uint8Array(MAX_COLLECTION_BYTES + 1);
    const frame = zstdCompressSync(zeros, { params: { [constants.ZSTD_c_contentSizeFlag]: 0 } });
    const pkg = zipBytes([metaEntry(3), { name: 'collection.anki21b', data: frame }]);
    await expect(readCardFile(db, file(pkg))).rejects.toThrow(TOO_BIG);
  });
});
