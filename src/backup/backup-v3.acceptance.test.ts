import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stepsOf } from '../schedule/stage';
import { getDb } from '../storage/connection';
import type { StoredCard } from '../storage/db';
import { readBackup, restoreBackup } from './backupActions';
import fixture from './fixtures/v1-backup.json';
import { BACKUP_VERSION, parseBackup, type Backup } from './format';

// Acceptance, plan.md step 5 ("Backup v3", format.ts). request.md:77–78 "Backup v3 adds both
// fields as optional integers in range (format.ts keeps unknown fields but a new field raises the
// version); v1/v2 backups still restore. Documented exception to 'never goes back': restoring an
// older backup." Step 5: checkCard "best absent or integer 1–5 (`cards[i].best: expected a level
// from 1 to 5`)"; checkDay "stepsAtStart absent or safe integer ≥ 0 (`days[i].stepsAtStart:
// expected a whole number, 0 or more`)"; "checked in files of any version". Tests: "version 3; v3
// file round-trips through restore and readBackup; refuses best 0, 6, 2.5, "3", stepsAtStart −1,
// 1.5, "x", 1e20 … with exact messages; a v2 file with best 99 refused; version 4 refused with the
// newer-version message (M9 7.2: now version 5, as 4 is current); v1 fixture and a v2 file still restore (lazy)".
const NOW = Date.UTC(2026, 11, 22, 3);
const NEWER = 'This backup was made by a newer version of Ripple. Update the app and try again.';
const BAD_BEST = 'cards[1].best: expected a level from 1 to 5';
const BAD_STEPS = 'days[1].stepsAtStart: expected a whole number, 0 or more';

type Loose = Record<string, unknown> & {
  version: number;
  cards: Record<string, unknown>[];
  days: Record<string, unknown>[];
  reviewLog: Record<string, unknown>[];
};
const fromFixture = (version: number) => {
  const backup = structuredClone(fixture) as unknown as Loose;
  backup.version = version;
  return backup;
};
/** A v3 file: hola best 3, c2 best 1 (missed), gato none; the two days 0 and 2 steps at start. */
const v3 = () => {
  const backup = fromFixture(3);
  backup.cards[1].best = 3;
  backup.cards[2].best = 1;
  backup.days[0].stepsAtStart = 0;
  backup.days[1].stepsAtStart = 2;
  return backup;
};
/** A v2 file as the M3–M6.2 app wrote it: a recognised answer and a log due. */
const v2 = () => {
  const backup = fromFixture(2);
  (backup.days[0].answered as Record<string, string>)['front:hola'] = 'recognised';
  backup.reviewLog[0] = { ...backup.reviewLog[0], outcome: 'recognised', due: 1797130800000 };
  return backup;
};
const refusal = (backup: unknown) => parseBackup(JSON.stringify(backup));
const parsed = (backup: unknown): Backup => {
  const result = parseBackup(JSON.stringify(backup));
  if (!result.ok) throw new Error(result.message);
  return result.backup;
};
// The fixture's steps by hand, every card lazy: gato new (0), hola a 4-day gap
// (1797303600000 − 1796958000000 ms: Build, 2), c2 new (0) → 2.
const FIXTURE_STEPS = 2;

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

describe('backup version 3 (plan step 5)', () => {
  it('BACKUP_VERSION is 8', () => {
    expect(BACKUP_VERSION).toBe(8); // M9 7.2, M10 8.1a, M11 9.1b, M13 13.2, M18 18.2: the version moves on
  });

  it('readBackup writes version 8', async () => {
    expect(await readBackup(NOW)).toMatchObject({ format: 'ripple-backup', version: 8 }); // M9 7.2, M10 8.1a, M11 9.1b, M13 13.2, M18 18.2
  });

  it('a v3 file reads, to itself', () => {
    const backup = v3();
    expect(parseBackup(JSON.stringify(backup))).toEqual({ ok: true, backup });
  });

  it('a v3 file round-trips through restore and readBackup, best and stepsAtStart included', async () => {
    const backup = v3();
    await restoreBackup(parsed(backup));
    const read = await readBackup(NOW);
    // M9 7.2, M10 8.1a, M11 9.1b, M13 13.2: read back as the current version (7), every record unchanged.
    expect(read).toEqual({ ...backup, version: 8, exportedAt: NOW, pictures: [] });
    expect(parseBackup(JSON.stringify(read))).toEqual({ ok: true, backup: read });
  });

  // 3 + 1 stored, gato lazy new → (3 − 1) + (1 − 1) + 0
  it('the restored cards count their stored best: 2 steps', async () => {
    await restoreBackup(parsed(v3()));
    expect(stepsOf((await readBackup(NOW)).cards)).toBe(2);
  });

  it('version 9 is refused as newer (M18 18.2: 8 is current)', () => {
    expect(refusal({ ...v3(), version: 9 })).toEqual({ ok: false, message: NEWER });
  });
});

describe('checking best and stepsAtStart (plan step 5)', () => {
  it.each([
    ['0', 0],
    ['6', 6],
    ['2.5', 2.5],
    ['"3"', '3'],
  ])('refuses best %s with the exact message', (_, best) => {
    const backup = v3();
    backup.cards[1].best = best;
    expect(refusal(backup)).toEqual({ ok: false, message: BAD_BEST });
  });

  it.each([
    ['-1', -1],
    ['1.5', 1.5],
    ['"x"', 'x'],
    ['1e20 (not a safe integer)', 1e20],
  ])('refuses stepsAtStart %s with the exact message', (_, steps) => {
    const backup = v3();
    backup.days[1].stepsAtStart = steps;
    expect(refusal(backup)).toEqual({ ok: false, message: BAD_STEPS });
  });

  // edges that must pass: 1 and 5 for best, 0 and the largest safe integer for stepsAtStart
  it('accepts best 1 and 5, stepsAtStart 0 and 2^53 − 1', () => {
    const backup = v3();
    backup.cards[1].best = 5;
    backup.cards[2].best = 1;
    backup.days[0].stepsAtStart = 0;
    backup.days[1].stepsAtStart = Number.MAX_SAFE_INTEGER;
    expect(parseBackup(JSON.stringify(backup))).toEqual({ ok: true, backup });
  });

  // "checked in files of any version"
  it('a v2 file with best 99 is refused', () => {
    const backup = v2();
    backup.cards[1].best = 99;
    expect(refusal(backup)).toEqual({ ok: false, message: BAD_BEST });
  });

  it('a v1 file with stepsAtStart −1 is refused', () => {
    const backup = fromFixture(1);
    backup.days[1].stepsAtStart = -1;
    expect(refusal(backup)).toEqual({ ok: false, message: BAD_STEPS });
  });
});

describe('older backups still restore, read lazily (plan step 5; request.md:78)', () => {
  it('the committed v1 fixture still reads, to itself', () => {
    expect(parseBackup(JSON.stringify(fixture))).toEqual({ ok: true, backup: fixture });
  });

  it.each([
    ['the v1 fixture', () => fromFixture(1)],
    ['a v2 file', v2],
  ])('%s restores with no best, so steps read lazily: 2', async (_, file) => {
    const backup = file();
    await restoreBackup(parsed(backup));
    const read = await readBackup(NOW);
    expect(read.cards).toEqual(backup.cards);
    expect(read.days).toEqual(backup.days);
    expect(read.cards.some((card) => 'best' in card)).toBe(false);
    expect(stepsOf(read.cards)).toBe(FIXTURE_STEPS);
  });

  // The documented exception: restoring an older backup puts best levels back to what they were.
  it('restoring a v1 file over a card with best 5 leaves no best on it', async () => {
    const db = await getDb();
    await db.put('cards', { ...(fixture.cards[1] as StoredCard), best: 5 } as StoredCard);
    await restoreBackup(parsed(fromFixture(1)));
    const hola = (await readBackup(NOW)).cards.find((card) => card.key === 'front:hola');
    expect(hola).toBeDefined();
    expect(hola).not.toHaveProperty('best');
  });
});
