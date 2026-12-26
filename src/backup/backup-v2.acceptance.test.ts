import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../storage/connection';
import { readBackup } from './backupActions';
import fixture from './fixtures/v1-backup.json';
import { BACKUP_VERSION, parseBackup } from './format';

// Acceptance, plan.md step 3 and "After plan round 1" item 3: "BACKUP_VERSION → 2 (backups may now
// hold `recognised` and log `due`); v1 files still read (fixture test); an older app shows its
// 'newer version' message. Test: a v2 file reads; written backups say version 2." Step 3 tests:
// "backup accepts recognised + due, rejects a bad due; error message lists recognised".
const NOW = Date.UTC(2026, 11, 14, 3);
const NEWER = 'This backup was made by a newer version of Ripple. Update the app and try again.';

/** A version-2 backup: the fixture's records with a recognised answer and log entries with `due`. */
const v2 = () => {
  const backup = structuredClone(fixture) as unknown as Record<string, unknown> & {
    days: { answered: Record<string, string> }[];
    reviewLog: Record<string, unknown>[];
  };
  backup.version = 2;
  backup.days[0].answered['front:hola'] = 'recognised';
  backup.reviewLog[0] = { ...backup.reviewLog[0], outcome: 'recognised', due: 1797130800000 };
  backup.reviewLog[1] = { ...backup.reviewLog[1], due: 1797045000000 };
  return backup;
};
const refusal = (text: string) => {
  const result = parseBackup(text);
  expect(result.ok, 'refused').toBe(false);
  return (result as { message: string }).message;
};

describe('the backup format version (plan round 1 item 3)', () => {
  // M6 PR 6.3a: written backups are v3 (backup-v3.acceptance); v2 files still read (below).
  it('BACKUP_VERSION is 8', () => {
    expect(BACKUP_VERSION).toBe(8); // M9 7.2, M10 8.1a, M11 9.1b, M13 13.2, M18 18.2: the version moves on
  });

  // "an older app shows its newer version message": by the same rule, this app refuses version 9 (M18 18.2: 8 is current)
  it('version 9 is refused as newer', () => {
    expect(parseBackup(JSON.stringify({ ...v2(), version: 9 }))).toEqual({
      ok: false,
      message: NEWER,
    });
  });

  // "v1 files still read (fixture test)"
  it('the committed v1 fixture still reads, to itself', () => {
    expect(parseBackup(JSON.stringify(fixture))).toEqual({ ok: true, backup: fixture });
  });

  // "a v2 file reads"; step 3 "backup accepts recognised + due"
  it('a v2 file with recognised answers and log dues reads, to itself', () => {
    const backup = v2();
    expect(parseBackup(JSON.stringify(backup))).toEqual({ ok: true, backup });
  });
});

describe('a written backup says version 2 (plan round 1 item 3)', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory());
  });
  afterEach(async () => {
    const raw = unwrap(await getDb());
    const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
    forceCloseDatabase(raw as never);
    await closed;
    vi.unstubAllGlobals();
  });

  // M6 PR 6.3a: now version 3
  it('readBackup writes version 8', async () => {
    expect(await readBackup(NOW)).toMatchObject({ format: 'ripple-backup', version: 8 }); // M9 7.2, M10 8.1a, M11 9.1b, M13 13.2, M18 18.2
  });
});

describe('checking a log entry’s due (plan.md step 3)', () => {
  // step 3 "checkLogEntry checks `due` is a time when present"; request: rejected naming
  // `reviewLog[i].due`
  it.each([
    ['-1', -1],
    ['text', 'soon'],
    ['null', null],
    ['beyond a Date', 9e15],
  ])('rejects a due of %s, naming reviewLog[1].due', (_, due) => {
    const backup = v2();
    backup.reviewLog[1] = { ...backup.reviewLog[1], due };
    expect(refusal(JSON.stringify(backup))).toMatch(/^reviewLog\[1\]\.due: expected /);
  });

  // "when present": an entry without due (every v1 entry) is fine
  it('accepts an entry without due', () => {
    const backup = v2();
    delete backup.reviewLog[2].due;
    expect(parseBackup(JSON.stringify(backup)).ok).toBe(true);
  });
});

describe('the outcome error lists recognised (plan.md step 3; N2 "OUTCOME_LIST from RATINGS")', () => {
  it.each([
    [
      'a log entry',
      (b: ReturnType<typeof v2>) => (b.reviewLog[2].outcome = 'meh'),
      /^reviewLog\[2\]\.outcome: expected /,
    ],
    [
      'a day',
      (b: ReturnType<typeof v2>) => (b.days[0].answered['id:c2'] = 'meh'),
      /^days\[0\]\.answered\["id:c2"\]: expected /,
    ],
  ])('in %s', (_, spoil, path) => {
    const backup = v2();
    spoil(backup);
    const message = refusal(JSON.stringify(backup));
    expect(message).toMatch(path);
    expect(message).toMatch(/\brecognised\b/);
  });
});
