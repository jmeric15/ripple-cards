import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../storage/connection';
import { readBackup, restoreBackup } from './backupActions';
import v1 from './fixtures/v1-backup.json';
import v5 from './fixtures/v5-backup.json';
import v6 from './fixtures/v6-backup.json';
import v7 from './fixtures/v7-backup.json';
import { BACKUP_VERSION, parseBackup } from './format';

// Acceptance, M13 13.2 plan step 1 "Backup v7 with `known` and `picked`" (code review round 1
// renamed the outcome `alreadyKnown`: the README says "counts as known" for Good). Sources: request.md
// plan gate Q4 "one backup version (7) for the "knew it already" (Easy) grade and the wrong option
// picked"; milestone plan "Stored data and backups": "v1–v6 files restore; a v7 file on an older app
// says "made by a newer version""; plan.md Shapes (`picked` `{ side, text }`, its three messages,
// "Checked in files of every version") and Steps 1 (the fixture and backup-v7.test.ts list).
const NOW = Date.UTC(2026, 11, 24, 3);
const NEWER = 'This backup was made by a newer version of Ripple. Update the app and try again.';
const PICKED_RECORD = 'reviewLog[0].picked: expected a record';
const PICKED_SIDE = 'reviewLog[0].picked.side: expected a side (front, back)';
const PICKED_TEXT = 'reviewLog[0].picked.text: expected text';
const OLD_OUTCOMES = ['recognised', 'right', 'slow', 'typo', 'wrong'];

type Loose = {
  version: number;
  days: { answered: Record<string, unknown> }[];
  reviewLog: Record<string, unknown>[];
};
/** The v1 fixture at `version`, its first log entry changed by `edit`. */
const file = (version: number, edit: (backup: Loose) => void = () => undefined) => {
  const backup = structuredClone(v1) as unknown as Loose;
  backup.version = version;
  edit(backup);
  return backup;
};
const withPicked = (version: number, picked: unknown) =>
  file(version, (backup) => {
    backup.reviewLog[0].picked = picked;
  });
const message = (backup: unknown) => {
  const result = parseBackup(JSON.stringify(backup));
  return result.ok ? 'ok' : result.message;
};
/** The outcomes an "expected an outcome (…)" message lists, sorted; the order isn't settled. */
const listed = (text: string, path: string) => {
  const match = text.match(/^(.*): expected an outcome \((.*)\)$/);
  expect(match?.[1]).toBe(path);
  return match![2].split(', ').sort();
};

describe('backup version 7 (plan step 1)', () => {
  // plan.md Step 1 "`BACKUP_VERSION` 7"; plan gate Q4 "one backup version (7)"
  it('BACKUP_VERSION is 8, and a version 7 file is accepted', () => {
    expect(BACKUP_VERSION).toBe(8);
    expect(message(file(7))).toBe('ok');
  });

  // plan.md Step 1 "v7 accepted, v8 refused"; milestone plan "a v7 file on an older app says
  // "made by a newer version"" (the same message a v8 file now gets)
  it('refuses version 9 as made by a newer version', () => {
    expect(message(file(9))).toBe(NEWER);
  });

  // plan.md Shapes "`ReviewEntry.picked?: WrongPick` … `side` = the field of the stored (forward)
  // words that text comes from" ('front' for Pick the word or a back-to-front card, 'back' else)
  it.each([
    ['side back (a forward Multiple choice miss)', { side: 'back', text: 'goodbye' }],
    ['side front (a back-to-front miss)', { side: 'front', text: 'adiós / chao' }],
  ])('accepts picked with %s', (_, picked) => {
    expect(message(withPicked(7, picked))).toBe('ok');
  });

  // plan.md Shapes "a record (`reviewLog[i].picked: expected a record`) whose `side` is one of them
  // (`reviewLog[i].picked.side: expected a side (front, back)`) and whose `text` is text
  // (`reviewLog[i].picked.text: expected text`)"
  it.each([
    ['a list', [], PICKED_RECORD],
    ['null', null, PICKED_RECORD],
    ['text', 'goodbye', PICKED_RECORD],
    ["side 'middle'", { side: 'middle', text: 'goodbye' }, PICKED_SIDE],
    ['no side', { text: 'goodbye' }, PICKED_SIDE],
    ['no text', { side: 'back' }, PICKED_TEXT],
    ['text a number', { side: 'back', text: 5 }, PICKED_TEXT],
  ])('refuses picked as %s', (_, picked, expected) => {
    expect(message(withPicked(7, picked))).toBe(expected);
  });

  // plan.md Shapes "Checked in files of every version" (format.ts: "Fields a version added are
  // checked in files of every version, since no older file holds them")
  it('checks picked in a v6 file too', () => {
    expect(message(withPicked(6, { side: 'middle', text: 'goodbye' }))).toBe(PICKED_SIDE);
  });

  // plan.md Shapes "`Outcome` gains `'known'`" (now `alreadyKnown`); Step 1 "`known: Rating.Easy`
  // in `RATINGS` (here, so the fixture's `known` parses in this commit)"; Facts "a new key is
  // accepted everywhere outcomes are checked … used in `day.answered` … and log entries"
  it('accepts alreadyKnown in a log entry and in a day’s answered', () => {
    const logged = file(7, (backup) => {
      backup.reviewLog[0].outcome = 'alreadyKnown';
    });
    const answered = file(7, (backup) => {
      backup.days[0].answered['front:hola'] = 'alreadyKnown';
    });
    expect(message(logged)).toBe('ok');
    expect(message(answered)).toBe('ok');
  });

  // plan.md Facts "`OUTCOMES`/`isOutcome` are read from `RATINGS` … including `format.ts`
  // `OUTCOME_LIST`": the refusal names every outcome, known with the five before it
  it('lists alreadyKnown among the outcomes when an outcome is refused', () => {
    const logged = message(
      file(7, (backup) => {
        backup.reviewLog[0].outcome = 'meh';
      }),
    );
    const answered = message(
      file(7, (backup) => {
        backup.days[0].answered['front:hola'] = 'meh';
      }),
    );
    expect(listed(logged, 'reviewLog[0].outcome')).toEqual(
      ['alreadyKnown', ...OLD_OUTCOMES].sort(),
    );
    expect(listed(answered, 'days[0].answered["front:hola"]')).toEqual(
      ['alreadyKnown', ...OLD_OUTCOMES].sort(),
    );
  });
});

describe('the pinned v7 fixture (plan step 1)', () => {
  // plan.md Step 1 "New `src/backup/fixtures/v7-backup.json` (the v6 fixture at version 7; log
  // entries: a forward Multiple choice miss with `picked` side `back`, a back-to-front miss on
  // `rev:front:hola` with `picked` side `front` and a " / "-joined text, and a `known` answer, also
  // in that day's `answered`)" (`known` is now `alreadyKnown`). Guard: passes on base (it reads only the JSON).
  it('is the v6 fixture at version 7 plus a day with the three answers', () => {
    expect(v7.version).toBe(7);
    expect(v7.cards).toEqual(v6.cards);
    expect(v7.days.slice(0, v6.days.length)).toEqual(v6.days);
    expect(v7.reviewLog.slice(0, v6.reviewLog.length)).toEqual(v6.reviewLog);
    const added = v7.reviewLog.slice(v6.reviewLog.length);
    expect(added).toEqual([
      expect.objectContaining({
        cardKey: 'front:hola',
        outcome: 'wrong',
        picked: { side: 'back', text: 'goodbye' },
      }),
      expect.objectContaining({
        cardKey: 'rev:front:hola',
        outcome: 'wrong',
        picked: { side: 'front', text: 'adiós / chao' },
      }),
      expect.objectContaining({ cardKey: 'id:c2', outcome: 'alreadyKnown' }),
    ]);
    const day = v7.days.find((d) => d.day === added[2].day);
    expect(day?.answered).toMatchObject({ 'id:c2': 'alreadyKnown' });
  });
});

describe('restoring backups of every version (plan step 1)', () => {
  beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()));
  afterEach(async () => {
    const raw = unwrap(await getDb());
    const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
    forceCloseDatabase(raw as never);
    await closed;
    vi.unstubAllGlobals();
  });

  // plan.md Step 1 "the fixture parses to itself, restores and reads back unchanged" (picked and
  // known included); readBackup writes BACKUP_VERSION, now 8, with its pictures (none) (M18 18.2)
  it('the v7 fixture parses to itself, restores, and reads back unchanged', async () => {
    const result = parseBackup(JSON.stringify(v7));
    expect(result).toEqual({ ok: true, backup: v7 });
    if (!result.ok) return;
    await restoreBackup(result.backup);
    const read = await readBackup(NOW);
    expect(read).toEqual({ ...v7, version: 8, exportedAt: NOW, pictures: [] });
    expect(read.version).toBe(8);
    expect(parseBackup(JSON.stringify(read)).ok).toBe(true);
  });

  // plan.md Step 1 "v1, v5 and v6 fixtures still restore and read back as v7"; milestone plan
  // "v1–v6 files restore"
  it.each([
    ['v1', v1],
    ['v5', v5],
    ['v6', v6],
  ])('the %s fixture restores and reads back as version 8', async (_, fixture) => {
    const result = parseBackup(JSON.stringify(fixture));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    await restoreBackup(result.backup);
    expect(await readBackup(NOW)).toEqual({
      ...fixture,
      version: 8,
      exportedAt: NOW,
      pictures: [],
    });
  });
});
