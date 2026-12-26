import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { foldReverse, reverseOf } from '../cards/reverse';
import type { Schedule } from '../schedule/scheduler';
import { getDb } from '../storage/connection';
import type { StoredCard } from '../storage/db';
import { readBackup, restoreBackup } from './backupActions';
import v1 from './fixtures/v1-backup.json';
import fixture from './fixtures/v6-backup.json';
import { BACKUP_VERSION, parseBackup } from './format';

// M11 9.1b: backups go to version 6, whose cards may keep `reverse` (the back-to-front direction's
// progress, as 9.1a's foldReverse writes it); the field is checked in files of every version.
const NOW = Date.UTC(2026, 11, 24, 3);
const NEWER = 'This backup was made by a newer version of Ripple. Update the app and try again.';
const CARD = fixture.cards[0] as unknown as StoredCard;
const SCHEDULE = CARD.reverse?.schedule as Schedule;

type Loose = { version: number; cards: Record<string, unknown>[] };
/** The v1 fixture at `version`, with `reverse` set on its first card. */
const file = (version: number, reverse: unknown) => {
  const backup = structuredClone(v1) as unknown as Loose;
  backup.version = version;
  backup.cards[0].reverse = reverse;
  return backup;
};
const message = (backup: unknown) => {
  const result = parseBackup(JSON.stringify(backup));
  return result.ok ? 'ok' : result.message;
};

describe('backup version 6', () => {
  // M18 18.2: version 8 is current, so 9 is the first refused.
  it('BACKUP_VERSION is 8, and version 9 is refused as newer', () => {
    expect(BACKUP_VERSION).toBe(8);
    expect(message(file(9, undefined))).toBe(NEWER);
  });

  it.each([
    ['nothing', {}],
    ['a schedule only', { schedule: SCHEDULE }],
    ['a best level only', { best: 5 }],
    ['both', { schedule: SCHEDULE, best: 1 }],
  ])('accepts reverse with %s', (_, reverse) => {
    expect(message(file(6, reverse))).toBe('ok');
  });

  it.each([
    ['a list', [], 'cards[0].reverse: expected a record'],
    ['null', null, 'cards[0].reverse: expected a record'],
    ['text', 'x', 'cards[0].reverse: expected a record'],
    ['a schedule that is a list', { schedule: [] }, 'cards[0].reverse.schedule: expected a record'],
    [
      'a schedule with stability 0',
      { schedule: { ...SCHEDULE, stability: 0 } },
      'cards[0].reverse.schedule.stability: expected a number above 0',
    ],
    ['best 0', { best: 0 }, 'cards[0].reverse.best: expected a level from 1 to 5'],
    ['best 6', { best: 6 }, 'cards[0].reverse.best: expected a level from 1 to 5'],
    ['best 1.5', { best: 1.5 }, 'cards[0].reverse.best: expected a level from 1 to 5'],
    ['best "1"', { best: '1' }, 'cards[0].reverse.best: expected a level from 1 to 5'],
  ])('refuses reverse as %s', (_, reverse, expected) => {
    expect(message(file(6, reverse))).toBe(expected);
  });

  it('checks reverse in an older file too (no older file holds one)', () => {
    expect(message(file(5, { best: 9 }))).toBe(
      'cards[0].reverse.best: expected a level from 1 to 5',
    );
  });
});

describe('the pinned v6 fixture', () => {
  beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()));
  afterEach(async () => {
    const raw = unwrap(await getDb());
    const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
    forceCloseDatabase(raw as never);
    await closed;
    vi.unstubAllGlobals();
  });

  it('has the shape foldReverse writes for an answered reverse card', () => {
    const forward = { ...CARD };
    delete forward.reverse;
    const answered = { ...reverseOf(forward), schedule: SCHEDULE, best: 1 as const };
    expect(foldReverse(forward, answered)).toEqual(CARD);
  });

  it('parses to itself, restores, and reads back unchanged, rev: keys included', async () => {
    const result = parseBackup(JSON.stringify(fixture));
    expect(result).toEqual({ ok: true, backup: fixture });
    if (!result.ok) return;
    await restoreBackup(result.backup);
    const read = await readBackup(NOW);
    expect(read).toEqual({ ...fixture, version: 8, exportedAt: NOW, pictures: [] }); // M13 13.2, M18 18.2a: read back as v8
    expect(reverseOf(read.cards[0])).toMatchObject({ key: 'rev:front:hola', best: 1 });
    expect(parseBackup(JSON.stringify(read)).ok).toBe(true);
  });
});
