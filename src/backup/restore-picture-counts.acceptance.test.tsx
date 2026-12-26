import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../storage/connection';
import type { DayRecord, StoredCard, StoredPicture } from '../storage/db';
import { restoreBackup } from './backupActions';
import v1 from './fixtures/v1-backup.json';
import v7 from './fixtures/v7-backup.json';
import v8 from './fixtures/v8-backup.json';
import { parseBackup, TOO_BIG, type Backup, type ParsedBackup } from './format';
import {
  checkedState,
  countsOf,
  RestoreSection,
  restoredState,
  type BackupCounts,
  type RestoreState,
} from './RestoreSection';

// Acceptance, 18.2b plan v2 Step 4 (Restore shows pictures; the screen keeps counts only); lands
// with Step 4. Sources, cited as:
// - request.md:N: 18 "back up a picture per card"; 104 "the Restore screen gives picture counts".
// - milestone:N = .git/ripple-m17-20-plan.md line N: 235-236 "restoring that file leaves no
//   pictures, and the screen says so"; 276-278 a file saved without pictures "carries
//   `picturesLeftOut: <count>`, so restore can say 'This backup was saved without its 312
//   pictures'".
// - plan:N = plan.md (v2) line N: 169-205 Step 4; 257-261 the Chrome checks' exact lines.
// Dates show in Asia/Tokyo, as in the other Backup tests: the v1 fixture and EXPORTED fall on 13
// Dec 2026 there, the v7 and v8 fixtures on 14 Dec 2026.
const EXPORTED = Date.UTC(2026, 11, 13, 3);
const WARNING = 'Restoring replaces them; save a backup first if you might want them.';
const card = (i: number): StoredCard => ({
  ...{ key: `id:${i}`, id: `${i}`, front: `w${i}`, back: 'b', tags: [], archived: false },
  createdAt: 1,
});
const day = (i: number): DayRecord => ({ day: `d${i}`, reviews: [], newCards: [], answered: {} });
const picture = (i: number): StoredPicture => ({ cardKey: `id:${i}`, bytes: new ArrayBuffer(1) });
const list = <T,>(length: number, make: (i: number) => T) =>
  Array.from({ length }, (_, i) => make(i));
/** A backup of `cards` cards, `days` days and `pictures` pictures (no field when undefined). */
const backupOf = (
  cards: number,
  days: number,
  pictures: number | undefined,
  extra: Partial<Backup> = {},
): Backup => ({
  ...{ format: 'ripple-backup', version: 8, exportedAt: EXPORTED, reviewLog: [] },
  ...{ cards: list(cards, card), days: list(days, day) },
  ...(pictures === undefined ? {} : { pictures: list(pictures, picture) }),
  ...extra,
});
const PHONE: BackupCounts = { cards: 2, days: 0, pictures: 0 };
const render = (restore: RestoreState, snapshot: BackupCounts | undefined = PHONE) =>
  renderToString(
    <RestoreSection
      {...{ installed: true, snapshot, restore }}
      {...{ onPickBackup: () => {}, onReplace: () => {}, onCancelRestore: () => {} }}
    />,
  );
const decode = (s: string) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
const shown = (markup: string) => decode(markup.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' '));
/** The text of each <p>, in order. */
const lines = (markup: string) =>
  [...markup.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)].map(([, inner]) => shown(inner).trim());
/** parseBackup of `file` (a JSON value), which must be accepted. */
const parsed = (file: unknown) => {
  const result = parseBackup(JSON.stringify(file));
  if (!result.ok) throw new Error(`refused: ${result.message}`);
  return result;
};
/** `state`, which must be a confirm state. */
function confirmOf(state: RestoreState) {
  expect(state.status).toBe('confirm');
  return state as Extract<RestoreState, { status: 'confirm' }>;
}
// The v8 fixture with its second picture keyed to a card the file doesn't hold (plan:259-261).
const ONE_UNUSABLE = {
  ...v8,
  pictures: [v8.pictures[0], { ...v8.pictures[1], cardKey: 'front:perro' }],
};
const DROPPED_1 = "1 picture in this backup can't be used and will be left out.";

beforeEach(() => {
  vi.stubEnv('TZ', 'Asia/Tokyo');
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Asia/Tokyo');
});
afterEach(() => vi.unstubAllEnvs());

describe('countsOf (plan step 4)', () => {
  // plan:171-172 "`BackupCounts = { cards; days; pictures }` (numbers) and `countsOf(backup)`";
  // plan:202-203 "`countsOf` on a v7 backup (no `pictures`), which gives 0"
  it.each<[string, Backup, BackupCounts]>([
    [
      'the v7 fixture (no pictures field)',
      v7 as unknown as Backup,
      { cards: 2, days: 3, pictures: 0 },
    ],
    ['the v1 fixture', v1 as unknown as Backup, { cards: 3, days: 2, pictures: 0 }],
    ['the parsed v8 fixture', parsed(v8).backup, { cards: 2, days: 3, pictures: 2 }],
    ['12 cards, 30 days, 35 pictures', backupOf(12, 30, 35), { cards: 12, days: 30, pictures: 35 }],
    ['an empty backup', backupOf(0, 0, 0), { cards: 0, days: 0, pictures: 0 }],
  ])('counts %s', (_, backup, counts) => {
    expect(countsOf(backup)).toEqual(counts);
  });
});

describe('the confirm card names the pictures (plan step 4)', () => {
  // plan:176 "Backup from 13 Dec 2026: 12 cards, 30 days of history, 35 pictures."; plan:173-174
  // "appends ", 37 pictures" only when pictures > 0, so older backups' lines are unchanged";
  // plan:261 "…, 1 picture."
  it("the file's line names its pictures, only when it has some", () => {
    const fileLine = (pictures: number | undefined) =>
      lines(render({ status: 'confirm', backup: backupOf(12, 30, pictures) })).filter((l) =>
        l.startsWith('Backup from'),
      );
    const head = 'Backup from 13 Dec 2026: 12 cards, 30 days of history';
    expect([35, 1, 0, undefined].map(fileLine)).toEqual([
      [`${head}, 35 pictures.`],
      [`${head}, 1 picture.`],
      [`${head}.`],
      [`${head}.`],
    ]);
  });

  // plan:179 "'This device has …' in the same form"; plan:171 snapshot is `BackupCounts`
  it.each([
    [5, 'This device has 2 cards, 0 days of history, 5 pictures.'],
    [1, 'This device has 2 cards, 0 days of history, 1 picture.'],
    [0, 'This device has 2 cards, 0 days of history.'],
  ])("the device's line with %i pictures", (pictures, line) => {
    const page = render({ status: 'confirm', backup: backupOf(3, 2, 0) }, { ...PHONE, pictures });
    expect(lines(page)).toContain(line);
  });

  // plan:180-181 "When `droppedPictures` > 0: "2 pictures in this backup can't be used and will be
  // left out." ("1 picture …" for one)"; none at 0 or absent
  it('says how many pictures will be left out as unusable, only when some are', () => {
    const dropped = (droppedPictures: number | undefined) =>
      lines(render({ status: 'confirm', backup: backupOf(3, 2, 1), droppedPictures })).filter((l) =>
        l.includes("can't be used"),
      );
    expect([2, 1, 0, undefined].map(dropped)).toEqual([
      ["2 pictures in this backup can't be used and will be left out."],
      [DROPPED_1],
      [],
      [],
    ]);
  });

  // plan:192-193 "When `backup.picturesLeftOut` > 0: "This backup was saved without its 312
  // pictures, so restoring leaves none.""; plan:255 "its 1,300 pictures"; milestone:276-278; none
  // at 0 or absent
  it('says a backup was saved without its pictures, only when it was', () => {
    const leftOut = (picturesLeftOut: number | undefined) =>
      lines(render({ status: 'confirm', backup: backupOf(3, 2, 0, { picturesLeftOut }) })).filter(
        (l) => l.startsWith('This backup was saved without'),
      );
    const line = (n: string) => `This backup was saved without its ${n}, so restoring leaves none.`;
    expect([312, 1300, 1, 0, undefined].map(leftOut)).toEqual([
      [line('312 pictures')],
      [line('1,300 pictures')],
      [line('1 picture')],
      [],
      [],
    ]);
  });

  // plan:194-195 "Order: the file's line, the dropped line, the left-out line, then the device's
  // line, the warning and the buttons"
  it("orders the file's line, dropped, left out, the device's line, the warning, the buttons", () => {
    const backup = backupOf(12, 30, 35, { picturesLeftOut: 312 });
    const page = render(
      { status: 'confirm', backup, droppedPictures: 2 },
      { ...PHONE, pictures: 5 },
    );
    const text = shown(page);
    const at = [
      'Backup from 13 Dec 2026: 12 cards, 30 days of history, 35 pictures.',
      "2 pictures in this backup can't be used and will be left out.",
      'This backup was saved without its 312 pictures, so restoring leaves none.',
      'This device has 2 cards, 0 days of history, 5 pictures.',
      WARNING,
      'Replace everything',
      'Cancel',
    ].map((line) => text.indexOf(line));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  // plan:181-182 "`RestoreState` `confirm`/`restoring` carry `droppedPictures?` … and `replace()`
  // spreads the state into `restoring`": the lines stay while restoring
  it('keeps the picture lines while restoring', () => {
    const backup = backupOf(12, 30, 35);
    const page = shown(render({ status: 'restoring', backup, droppedPictures: 1 }));
    for (const line of [
      'Backup from 13 Dec 2026: 12 cards, 30 days of history, 35 pictures.',
      DROPPED_1,
      'Restoring…',
    ]) {
      expect(page).toContain(line);
    }
  });
});

describe('the done line names the pictures restored (plan step 4)', () => {
  // plan:196-198 "`restored` becomes `{ status; cards; pictures }`: "Restored 12 cards and 35
  // pictures" … "Restored 12 cards" with 0 pictures, as today"; plan:261 "Restored 2 cards and 1
  // picture"
  it.each([
    [12, 35, 'Restored 12 cards and 35 pictures'],
    [12, 0, 'Restored 12 cards'],
    [2, 1, 'Restored 2 cards and 1 picture'],
    [1, 1, 'Restored 1 card and 1 picture'],
  ])('%i cards and %i pictures: "%s"', (cards, pictures, line) => {
    expect(lines(render({ status: 'restored', cards, pictures }))).toEqual([line]);
  });
});

describe('checkedState and restoredState (plan step 4)', () => {
  // plan:185-191 "`checkedState(parsed)`: ok → `confirm` with `backup` and `droppedPictures` (when
  // present) … `restoredState(backup)` → `restored` with `cards` and `pictures` counts … a parsed
  // v8 fixture with one unusable picture gives `droppedPictures: 1` and the kept count"; plan:177-
  // 178 the count is "the pictures restore will write"; plan:259-261 the lines on screen
  it('a v8 file with one unusable picture: dropped 1, and 1 picture counted and restored', () => {
    const result = parsed(ONE_UNUSABLE);
    const state = confirmOf(checkedState(result));
    expect(state.droppedPictures).toBe(1);
    expect(countsOf(state.backup)).toEqual({ cards: 2, days: 3, pictures: 1 });
    const page = lines(render(state));
    expect(page).toContain('Backup from 14 Dec 2026: 2 cards, 3 days of history, 1 picture.');
    expect(page).toContain(DROPPED_1);

    const done = restoredState(state.backup);
    expect(done).toEqual({ status: 'restored', cards: 2, pictures: 1 });
    expect(lines(render(done))).toEqual(['Restored 2 cards and 1 picture']);
  });

  // plan:186 "droppedPictures (when present)"; plan:257-258 "…, 2 pictures." and "Restored 2 cards
  // and 2 pictures"
  it('the v8 fixture: confirm without dropped pictures, 2 pictures counted and restored', () => {
    const result = parsed(v8);
    const state = confirmOf(checkedState(result));
    expect(state).toEqual({ status: 'confirm', backup: result.backup });
    expect(state.droppedPictures).toBeUndefined();
    expect(lines(render(state))).toContain(
      'Backup from 14 Dec 2026: 2 cards, 3 days of history, 2 pictures.',
    );
    const done = restoredState(state.backup);
    expect(done).toEqual({ status: 'restored', cards: 2, pictures: 2 });
    expect(lines(render(done))).toEqual(['Restored 2 cards and 2 pictures']);
  });

  // plan:192-193 the left-out line; A6 plan:31-33 "a file saved without pictures restores with
  // none"; plan:255-256 "then "Restored 40 cards""; milestone:235-236 "the screen says so"
  it('a file saved without its pictures: confirm says so, and done names only the cards', () => {
    const state = confirmOf(
      checkedState(parsed({ ...v7, version: 8, pictures: [], picturesLeftOut: 312 })),
    );
    const page = lines(render(state));
    expect(page).toContain('Backup from 14 Dec 2026: 2 cards, 3 days of history.');
    expect(page).toContain(
      'This backup was saved without its 312 pictures, so restoring leaves none.',
    );
    const done = restoredState(state.backup);
    expect(done).toEqual({ status: 'restored', cards: 2, pictures: 0 });
    expect(lines(render(done))).toEqual(['Restored 2 cards']);
  });

  // plan:187 "not ok → `invalid` with the message"
  it.each<[string, ParsedBackup, string]>([
    ['text that is not JSON', parseBackup('{'), "This isn't a Ripple backup (not JSON)."],
    ['a file too big to read', { ok: false, message: TOO_BIG }, TOO_BIG],
  ])('%s gives invalid with its message', (_, result, message) => {
    expect(checkedState(result)).toEqual({ status: 'invalid', message });
  });

  // plan:197-198 restored counts every card the backup holds (archived too, as "Restored N cards"
  // did), and 0 pictures for a v1 backup
  it('restoredState of the v1 fixture: 3 cards (one archived), 0 pictures', () => {
    expect(restoredState(parsed(v1).backup)).toEqual({ status: 'restored', cards: 3, pictures: 0 });
  });
});

describe('the done counts are what restore wrote (plan step 4)', () => {
  const closeShared = async () => {
    const raw = unwrap(await getDb());
    const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
    forceCloseDatabase(raw as never);
    await closed;
  };
  beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()));
  afterEach(async () => {
    await closeShared();
    vi.unstubAllGlobals();
  });

  // plan:197 "the pictures written, the same 35 as the confirm line": restoring the file with one
  // unusable picture stores 2 cards and 1 picture, the done line's counts
  it('restoring the file with one unusable picture stores the 2 cards and 1 picture it counts', async () => {
    const { backup } = parsed(ONE_UNUSABLE);
    await restoreBackup(backup);
    const db = await getDb();
    expect([await db.count('cards'), await db.count('pictures')]).toEqual([2, 1]);
    expect(restoredState(backup)).toEqual({ status: 'restored', cards: 2, pictures: 1 });
  });
});
