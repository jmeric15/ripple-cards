import { describe, expect, it } from 'vitest';
import type { StoredCard, StoredPicture } from '../storage/db';
import { readBackupFile } from './backupActions';
import v7 from './fixtures/v7-backup.json';
import { backupFile, chooseSave, MAX_BACKUP_BYTES, type Backup, type SaveChoice } from './format';

// Acceptance, 18.2b plan v2 Step 2 (chooseSave); lands with Step 2. Sources, cited as:
// - request.md:N: 18 "keeping backups a sensible size"; 103-104 "Save without pictures is offered
//   when a backup is over 50 MB"; 106 "it writes the first real picturesLeftOut files".
// - milestone:N = .git/ripple-m17-20-plan.md line N: 233-236 rule 1 "One size limit for saving and
//   restoring … Over the limit, it doesn't save a file restore would refuse: it says so and offers
//   'Save without pictures' (words, progress and history kept; restoring that file leaves no
//   pictures"; 242 "`MAX_BACKUP_BYTES` (50 MB today"; 274-278 a file saved without pictures
//   "carries `picturesLeftOut: <count>`".
// - plan:N = plan.md (v2) line N: 95-121 Step 2.
// Files reach the limit by padding one card's notes with ASCII "x" (one byte each, never escaped),
// sized with backupFile(…).size, so no test reads backupBytes (plan:111-112). Each 50 MB backup
// is built once; long texts are compared as booleans, so a failure never diffs 50 MB.
const NOW = Date.UTC(2026, 11, 26, 3);
const MAX = 50_000_000; // milestone:242 "50 MB today"
const V7 = v7 as unknown as Backup;
const KOT: StoredCard = {
  ...{ key: 'front:кот', front: 'кот', back: 'cat', tags: [], archived: false },
  createdAt: 1,
};
const BYTES = [
  [0xff, 0xd8, 1],
  [0xff, 0xd8, 2, 3],
  [0xff, 0xd8, 4, 5, 6],
];
// One picture for each card of the v7 fixture, plus КОТ: all usable, so restore keeps them.
const PICTURES: StoredPicture[] = ['front:hola', 'id:c2', 'front:кот'].map((cardKey, i) => ({
  cardKey,
  bytes: new Uint8Array(BYTES[i]).buffer,
}));
const RECORDS: Backup = { ...V7, version: 8, cards: [...V7.cards, KOT] };
const holding = (pictures: StoredPicture[]): Backup => ({ ...RECORDS, pictures });
const fileSize = (backup: Backup) => backupFile(backup, NOW).size;
/** A file saved without its pictures, as 18.2a froze it: no entries, and their count. */
const savedWithout = (backup: Backup): Backup => ({
  ...backup,
  pictures: [],
  picturesLeftOut: backup.pictures?.length,
});
/** `backup` with its first card's notes padded with "x" so that `sizeOf` gives exactly `bytes`. */
function padded(backup: Backup, bytes: number, sizeOf = fileSize): Backup {
  const [first, ...rest] = backup.cards;
  const withNotes = (notes: string): Backup => ({
    ...backup,
    cards: [{ ...first, notes }, ...rest],
  });
  return withNotes('x'.repeat(bytes - sizeOf(withNotes(''))));
}
/** `choice`, which must be of `kind`. */
function ofKind<K extends SaveChoice['kind']>(choice: SaveChoice, kind: K) {
  expect(choice.kind).toBe(kind);
  return choice as Extract<SaveChoice, { kind: K }>;
}
/** readBackupFile's backup for `file`, which must be accepted. */
async function restorable(file: File) {
  const read = await readBackupFile(file);
  if (!read.ok) throw new Error(`refused: ${read.message}`);
  return read;
}
const DAY_FILE = /^ripple-backup-\d{4}-\d{2}-\d{2}\.ripple\.json$/;
const keptBytes = (backup: Backup) =>
  (backup.pictures ?? []).map((p) => [p.cardKey, [...new Uint8Array(p.bytes)]]);

describe('a backup within the limit is saved whole (plan step 2)', () => {
  // plan:103 "the whole file, if backupBytes(backup) ≤ MAX_BACKUP_BYTES"; plan:97 `whole` carries
  // the file and `pictures`; plan:115 "the `whole` choice carries `pictures` = the backup's picture
  // count"; the file is backupFile's (plan:65-66 "its output is unchanged")
  it.each([
    [3, PICTURES],
    [0, []],
  ])('with %i pictures: the file is backupFile’s, named for the day', async (count, pictures) => {
    const backup = padded(holding(pictures), 10_000);
    const choice = ofKind(chooseSave(backup, NOW), 'whole');
    expect(choice.pictures).toBe(count);
    expect(choice.file.size).toBe(10_000);
    expect(await choice.file.text()).toBe(await backupFile(backup, NOW).text());
    expect([DAY_FILE.test(choice.file.name), choice.file.type]).toEqual([true, 'application/json']);
  });

  // plan:113 "whole file exactly at MAX → `whole`, and `readBackupFile(choice.file)` is ok";
  // plan:115 "2 in the MAX test"; milestone:233 "One size limit for saving and restoring"; A4
  // plan:27-28 exactly 50 MB restores
  it('exactly at the limit (50,000,000 bytes) with 2 pictures, and restore accepts it', async () => {
    expect(MAX_BACKUP_BYTES).toBe(MAX);
    const backup = padded(holding(PICTURES.slice(0, 2)), MAX);
    const choice = ofKind(chooseSave(backup, NOW), 'whole');
    expect([choice.pictures, choice.file.size]).toEqual([2, MAX]);
    const read = await restorable(choice.file);
    expect('droppedPictures' in read).toBe(false);
    expect(keptBytes(read.backup)).toEqual([
      ['front:hola', BYTES[0]],
      ['id:c2', BYTES[1]],
    ]);
  });
});

describe('over the limit with pictures, the file is saved without them (plan step 2)', () => {
  // plan:104 "otherwise the file for withoutPictures(backup), if that fits"; plan:114-116 "whole
  // at MAX+1 with 3 pictures → `withoutPictures`, with `pictures === 3` and `wholeBytes === MAX +
  // 1` … Its file parses with `pictures: []` and `picturesLeftOut: 3`, and the text ends
  // `"pictures":[],"picturesLeftOut":3}`"; milestone:235 "words, progress and history kept"
  it('one byte over (50,000,001) with 3 pictures: pictures 3, wholeBytes 50,000,001', async () => {
    const backup = padded(holding(PICTURES), MAX + 1);
    const choice = ofKind(chooseSave(backup, NOW), 'withoutPictures');
    expect([choice.pictures, choice.wholeBytes]).toEqual([3, MAX + 1]);
    expect(choice.file.size).toBeLessThanOrEqual(MAX);
    expect([DAY_FILE.test(choice.file.name), choice.file.type]).toEqual([true, 'application/json']);
    const text = await choice.file.text();
    expect(text.slice(-40)).toMatch(/"pictures":\[\],"picturesLeftOut":3\}$/);

    const { backup: read } = await restorable(choice.file);
    expect([read.pictures, read.picturesLeftOut]).toEqual([[], 3]);
    expect(JSON.stringify(read.cards) === JSON.stringify(backup.cards)).toBe(true);
    expect([read.days, read.reviewLog]).toEqual([backup.days, backup.reviewLog]);
  });

  // plan:117 "without pictures exactly at MAX → `withoutPictures`, and `readBackupFile` accepts
  // it". wholeBytes by hand: the three entries {"cardKey":"front:hola","data":"/9gB"} 38,
  // {"cardKey":"id:c2","data":"/9gCAw=="} 37, {"cardKey":"front:кот","data":"/9gEBQY="} 44, and 2
  // commas = 121 bytes more; the tail "]}" 2 instead of ],"picturesLeftOut":3} 22 = 20 fewer:
  // MAX + 101
  it('without pictures exactly at the limit: that file, which restore accepts', async () => {
    const backup = padded(holding(PICTURES), MAX, (b) => fileSize(savedWithout(b)));
    const choice = ofKind(chooseSave(backup, NOW), 'withoutPictures');
    expect([choice.pictures, choice.wholeBytes, choice.file.size]).toEqual([3, MAX + 101, MAX]);
    const { backup: read } = await restorable(choice.file);
    expect([read.pictures, read.picturesLeftOut]).toEqual([[], 3]);
  });
});

describe('too big even without pictures (plan step 2)', () => {
  // plan:105 "otherwise `tooBig`, carrying the without-pictures size (the smallest file there could
  // be)"; plan:119 "without pictures at MAX+1 → `tooBig` with `bytes` = MAX+1"; milestone:234 "it
  // doesn't save a file restore would refuse"
  it('without pictures one byte over (50,000,001): tooBig with that size, and no file', () => {
    const backup = padded(holding(PICTURES), MAX + 1, (b) => fileSize(savedWithout(b)));
    expect(chooseSave(backup, NOW)).toEqual({ kind: 'tooBig', bytes: MAX + 1 });
  });

  // plan:107-108 "With 0 pictures, the without-pictures size equals the whole size, so a file over
  // the limit with no pictures gives `tooBig`"; plan:120 "no pictures and over → `tooBig`"
  it('no pictures and one byte over: tooBig with the whole size', () => {
    const backup = padded(holding([]), MAX + 1);
    expect(chooseSave(backup, NOW)).toEqual({ kind: 'tooBig', bytes: MAX + 1 });
  });
});
