import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StoredCard, StoredPicture } from '../storage/db';
import v7 from './fixtures/v7-backup.json';
import { backupBytes, backupFile, parseBackup, type Backup } from './format';

// Acceptance, 18.2b plan v2 Step 1 (Sizing, and the parse fold-ins); lands with Step 1.
// Sources, cited as:
// - request.md:N: 18 "back up a picture per card, keeping backups a sensible size"; 103 "Save shows
//   the backup's size"; 104-105 "the fold-ins from 18.2a's code review go in".
// - milestone:N = .git/ripple-m17-20-plan.md line N: 233-234 "The Backup screen works out the
//   file's size before saving"; 239 "one function that sizes the file as written (base64
//   included)".
// - plan:N = plan.md (v2) line N.
// Every expected size is File.size of the file backupFile builds (plan:81 "File.size is the
// independent count", A1 plan:18-21) or a literal counted by hand, never the code's own sum.
const NOW = Date.UTC(2026, 11, 26, 3);
const V7 = v7 as unknown as Backup;
const NOT_A_LIST = 'pictures: expected a list';
const NOT_A_COUNT = 'picturesLeftOut: expected a whole number, 0 or more';

/** A picture of `length` bytes cycling through byte values, so its base64 holds + and /. */
const picture = (cardKey: string, length: number): StoredPicture => ({
  cardKey,
  bytes: Uint8Array.from({ length }, (_, i) => (i * 131 + 7) % 256).buffer,
});
/** The v7 fixture's records as a version 8 backup holding `pictures`, then `extra`. */
const holding = (pictures: StoredPicture[], extra: Partial<Backup> = {}): Backup => ({
  ...V7,
  version: 8,
  pictures,
  ...extra,
});
const fileSize = (backup: Backup) => backupFile(backup, NOW).size;
/** The smallest records a backup has, for the worked examples. */
const MINIMAL: Backup = {
  format: 'ripple-backup',
  version: 8,
  exportedAt: 0,
  cards: [],
  days: [],
  reviewLog: [],
};
const bytes = (cardKey: string, values: number[]): StoredPicture => ({
  cardKey,
  bytes: new Uint8Array(values).buffer,
});

describe('backupBytes is the size of the file backupFile writes (plan step 1)', () => {
  // plan:71-72 backupBytes = head + Σ pictureBytes + max(0, n − 1) commas + tail; plan:81-86 the
  // cases "no pictures (no comma); one picture; three pictures; picturesLeftOut: 312"; plan:63
  // the tail carries picturesLeftOut only "when n > 0"; plan:61-66 one frame for the file and its
  // size, and backupFile writes "pictures":[] for a backup without the field
  it.each<[string, Backup]>([
    ['no pictures', holding([])],
    ['the pictures field absent (a backup read from a v7 file)', V7],
    ['one picture', holding([picture('front:hola', 775)])],
    [
      'three pictures',
      holding([picture('front:hola', 775), picture('id:c2', 40_000), picture('front:кот', 2)]),
    ],
    ['picturesLeftOut 312', holding([], { picturesLeftOut: 312 })],
    ['picturesLeftOut 0, which is not written', holding([], { picturesLeftOut: 0 })],
    ['a picture and picturesLeftOut both', holding([picture('id:c2', 10)], { picturesLeftOut: 5 })],
    [
      'a hundred pictures of 0 to 99 bytes',
      holding(Array.from({ length: 100 }, (_, i) => picture(`id:${i}`, i))),
    ],
  ])('with %s', (_, backup) => {
    expect(backupBytes(backup)).toBe(fileSize(backup));
  });

  // plan:87-88 "picture keys and card text with Cyrillic, `"`, `\`, a control character (U+0001)
  // and a lone surrogate"; A1 plan:18-21 JSON.stringify escapes the lone surrogate
  it('with Cyrillic, ", \\, U+0001 and a lone surrogate in card text and picture keys', async () => {
    const odd = ['кот', 'say "hi"', 'a\\b', 'bell\u0001', 'half \ud800 pair'];
    const cards: StoredCard[] = odd.map((id) => ({
      ...{ key: `id:${id}`, id, front: id, back: `${id} ключ`, notes: `${id}\u0001` },
      ...{ tags: [id], archived: false, createdAt: 1 },
    }));
    const backup: Backup = {
      ...holding(cards.map((card, i) => picture(card.key, i + 1))),
      cards: [...V7.cards, ...cards],
    };
    const file = backupFile(backup, NOW);
    // Precondition: the file holds multi-byte text, so a count of characters would be wrong.
    expect(file.size).toBeGreaterThan((await file.text()).length);
    expect(backupBytes(backup)).toBe(file.size);
  });

  // plan:89 "picture byte lengths 0 mod 3, 1 mod 3 and 2 mod 3, and 0 bytes"; plan:68-69 each
  // entry's data is 4·⌈n/3⌉ characters; 400,000 is the largest picture a backup carries
  it.each([0, 1, 2, 3, 4, 5, 6, 8190, 8191, 8192, 400_000])(
    'with one picture of %i bytes',
    (length) => {
      const backup = holding([picture('front:hola', length)]);
      expect(backupBytes(backup)).toBe(fileSize(backup));
    },
  );
});

describe('worked examples, counted by hand (plan step 1)', () => {
  // The frame every example shares, counted by hand (plan:62 head):
  //   {"format":"ripple-backup",   26
  //   "version":8,                 12   38
  //   "exportedAt":0,              15   53
  //   "cards":[],                  11   64
  //   "days":[],                   10   74
  //   "reviewLog":[],              15   89
  //   "pictures":[                 12  101
  const HEAD =
    '{"format":"ripple-backup","version":8,"exportedAt":0,"cards":[],"days":[],"reviewLog":[],"pictures":[';

  // plan:91 "one worked example as a literal: a minimal backup whose file is counted by hand"
  it.each<[string, Backup, string, number]>([
    // 101 + "]}" 2 = 103
    ['no pictures', { ...MINIMAL, pictures: [] }, `${HEAD}]}`, 103],
    // 101 + {"cardKey":"кот","data":"AQID"} (1+9+1+8+1+6+1+6+1 = 34: кот is 3 letters of 2 bytes
    // each) + "]}" 2 = 137, though the text is 134 characters long
    [
      'one 3-byte picture keyed кот',
      { ...MINIMAL, pictures: [bytes('кот', [1, 2, 3])] },
      `${HEAD}{"cardKey":"кот","data":"AQID"}]}`,
      137,
    ],
    // 101 + {"cardKey":"a","data":"AQ=="} 29 + "," 1 + {"cardKey":"b","data":"AQI="} 29 + 2 = 162
    [
      'pictures of 1 and 2 bytes',
      { ...MINIMAL, pictures: [bytes('a', [1]), bytes('b', [1, 2])] },
      `${HEAD}{"cardKey":"a","data":"AQ=="},{"cardKey":"b","data":"AQI="}]}`,
      162,
    ],
    // 101 + "]" 1 + ,"picturesLeftOut":312} (1+17+1+3+1 = 23) = 125
    [
      'no pictures and 312 left out',
      { ...MINIMAL, pictures: [], picturesLeftOut: 312 },
      `${HEAD}],"picturesLeftOut":312}`,
      125,
    ],
  ])('%s: the file and backupBytes are both the hand count', async (_, backup, text, size) => {
    const file = backupFile(backup, NOW);
    expect(await file.text()).toBe(text);
    expect([backupBytes(backup), file.size]).toEqual([size, size]);
  });
});

describe('backupBytes never builds base64 (plan step 1)', () => {
  afterEach(() => vi.restoreAllMocks());

  // plan:72 "It never builds base64": sizing a phone's pictures mustn't hold a second copy of
  // them. The browser's one encoder is btoa (format.ts: one call per picture in backupFile).
  it('sizes three pictures without encoding any; backupFile encodes each once', () => {
    const backup = holding([picture('front:hola', 30), picture('id:c2', 31), picture('id:x', 32)]);
    const encode = vi.spyOn(globalThis, 'btoa');
    const size = backupBytes(backup);
    expect(encode).not.toHaveBeenCalled();
    expect(fileSize(backup)).toBe(size);
    expect(encode).toHaveBeenCalledTimes(3); // the spy sees backupFile's calls, so it works
  });
});

describe('the first bad field is named in file order (plan step 1, c1-1)', () => {
  // plan:74-77 "checkBackup checks `pictures` before `picturesLeftOut`, in file order … `{…,
  // pictures: 5, picturesLeftOut: -1}` must give `pictures: expected a list`"; a valid list with a
  // bad count still names the count (format.ts:95-96 "naming the first bad field")
  it('names pictures when both fields are bad, and picturesLeftOut when only it is', () => {
    const file = (extra: Record<string, unknown>) =>
      JSON.stringify({ ...v7, version: 8, ...extra });
    expect(parseBackup(file({ pictures: 5, picturesLeftOut: -1 }))).toEqual({
      ok: false,
      message: NOT_A_LIST,
    });
    expect(parseBackup(file({ pictures: {}, picturesLeftOut: '3' }))).toEqual({
      ok: false,
      message: NOT_A_LIST,
    });
    expect(parseBackup(file({ pictures: [], picturesLeftOut: -1 }))).toEqual({
      ok: false,
      message: NOT_A_COUNT,
    });
  });
});
