import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { BACKUP_REMINDER_DAYS, backupDue, readLastBackupAt, recordBackup } from './lastBackup';

// Sources: plan.md "Where last backup lives" (lines 27–34), step 1 (37–40), step 4 (81–88);
// plan item 12 (request.md:67–68) "A reminder appears if there's been no backup in 14 days".
const KEY = 'ripple.lastBackupAt'; // plan.md:28
const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 13, 3);
// plan.md:38: a Map-backed fake, as there's no localStorage under Vitest.
const fakeStore = (entries: Record<string, string> = {}) => {
  const map = new Map(Object.entries(entries));
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
};
// plan.md:39–40: private mode or a full quota makes storage throw.
const throwingStore = {
  getItem: (): string | null => {
    throw new Error('SecurityError');
  },
  setItem: () => {
    throw new Error('QuotaExceededError');
  },
};

describe('last backup time', () => {
  // plan.md:39 "never → undefined"; plan.md:30–31 a missing value reads as "never"
  it('reads undefined when no backup was ever recorded', () => {
    expect(readLastBackupAt(fakeStore() as never)).toBeUndefined();
  });

  // plan.md:30–31, 39 "garbage / negative / non-finite → undefined"
  it.each(['abc', '12abc', '-1', 'NaN', 'Infinity', '-Infinity'])(
    'reads %j as undefined',
    (raw) => {
      expect(readLastBackupAt(fakeStore({ [KEY]: raw }) as never)).toBeUndefined();
    },
  );

  // plan.md:28–29, 39 "record then read → the value", under ripple.lastBackupAt
  it('reads back the time it recorded, stored under ripple.lastBackupAt', () => {
    const store = fakeStore();
    recordBackup(NOW, store as never);
    expect(readLastBackupAt(store as never)).toBe(NOW);
    expect(Number(store.map.get(KEY))).toBe(NOW);
  });

  // plan.md:39–40 "a throwing storage → read undefined, record doesn't throw"
  it('survives a storage that throws', () => {
    expect(readLastBackupAt(throwingStore as never)).toBeUndefined();
    expect(() => recordBackup(NOW, throwingStore as never)).not.toThrow();
  });

  // Code round 1: with site data blocked, merely reading `localStorage` throws SecurityError.
  it('survives a localStorage that throws on access', () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get: () => {
        throw new DOMException('blocked', 'SecurityError');
      },
    });
    try {
      expect(readLastBackupAt()).toBeUndefined();
      expect(() => recordBackup(NOW)).not.toThrow();
    } finally {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  });
});

describe('backupDue', () => {
  const card = (createdAt: number, archived = false): StoredCard => ({
    ...{ key: `k${createdAt}`, front: 'f', back: 'b', tags: [] },
    ...{ archived, createdAt },
  });
  const deck = (ageDays: number) => [card(NOW - DAY), card(NOW - ageDays * DAY)];

  // plan.md:85
  it('waits 14 days', () => expect(BACKUP_REMINDER_DAYS).toBe(14));

  // plan.md:82–87; "the oldest card" decides, so each deck also holds a 1-day-old card
  it.each([
    ['never backed up, oldest card 13 days old', undefined, deck(13), false],
    ['never backed up, oldest card 14 days old', undefined, deck(14), true],
    ['backed up 13 days 23 hours ago', NOW - 14 * DAY + HOUR, deck(30), false],
    ['backed up exactly 14 × 24 h ago', NOW - 14 * DAY, deck(30), true],
    ['no active cards', undefined, [card(NOW - 30 * DAY, true)], false],
    ['no cards at all', NOW - 30 * DAY, [], false],
    ['a last backup in the future (clock moved)', NOW + HOUR, deck(30), false],
  ])('%s → %s', (_, last, cards, want) => {
    expect(backupDue(last, cards, NOW)).toBe(want);
  });
});
