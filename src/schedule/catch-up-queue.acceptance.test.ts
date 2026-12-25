import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { tomorrowCount } from './goal';
import { buildDailyQueue, CATCH_UP_PER_DAY, heldBack } from './queue';

// Acceptance, plan.md Step 1 (the queue caps overdue cards). request.md:75 Gate 1 Q2 "At most 50
// cards due before today join a day, most overdue first; cards falling due today always stay; the
// rest roll forward. No new words while any are held back (queue, raised setting, Keep going)."
// Zone pinned to UTC, so NOW's day starts at 2026-01-15 00:00 UTC.
const NOW = Date.UTC(2026, 0, 15, 12);
const DAY_START = Date.UTC(2026, 0, 15);
const OLD = Date.UTC(2025, 0, 1);
beforeEach(() => {
  vi.stubEnv('TZ', 'UTC');
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('UTC');
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const fresh = (key: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: key, back: key, tags: [], archived: false, createdAt: OLD },
  ...extra,
});
const review = (key: string, due: number, extra: Partial<StoredCard> = {}): StoredCard =>
  fresh(key, {
    schedule: { due, stability: 3, difficulty: 5, reps: 1, lapses: 0, lastReview: OLD },
    ...extra,
  });
const pad = (i: number) => String(i).padStart(3, '0');
// n overdue cards, o000 the most overdue (one minute apart, all before DAY_START).
const overdue = (n: number) =>
  Array.from({ length: n }, (_, i) => review(`o${pad(i)}`, OLD + i * 60_000));
const dueToday = (n: number) =>
  Array.from({ length: n }, (_, i) => review(`t${pad(i)}`, DAY_START + 3_600_000 + i));
const news = (n: number) => Array.from({ length: n }, (_, i) => fresh(`n${pad(i)}`));
const firstKeys = (n: number, prefix = 'o') =>
  Array.from({ length: n }, (_, i) => `${prefix}${pad(i)}`);

describe('buildDailyQueue caps overdue cards (plan Step 1)', () => {
  // request.md:75 "At most 50 cards due before today join a day"
  it('CATCH_UP_PER_DAY is 50', () => {
    expect(CATCH_UP_PER_DAY).toBe(50);
  });

  // request.md:75 "At most 50 ... most overdue first"
  it.each([
    [49, 49],
    [50, 50],
    [51, 50],
    [500, 50],
  ])('%i overdue cards: the %i most overdue join the day', (count, kept) => {
    expect(buildDailyQueue(overdue(count), NOW, 10).reviews).toEqual(firstKeys(kept));
  });

  // request.md:75 "cards falling due today always stay"; plan Step 1 "order kept: most overdue first"
  it('every card due today stays, after the 50 most overdue', () => {
    const cards = [...dueToday(5), ...overdue(60)];
    expect(buildDailyQueue(cards, NOW, 10).reviews).toEqual([
      ...firstKeys(50),
      ...firstKeys(5, 't'),
    ]);
  });

  // plan Step 1 "a card due exactly at the day's start is due today, not overdue"
  it("a card due exactly at the day's start is due today, so it stays beyond the 50", () => {
    const cards = [...overdue(50), review('start', DAY_START)];
    expect(buildDailyQueue(cards, NOW, 10).reviews).toEqual([...firstKeys(50), 'start']);
  });

  it("a card due 1 ms before the day's start is overdue, so the 51st most overdue waits", () => {
    const cards = [...overdue(50), review('late', DAY_START - 1)];
    expect(buildDailyQueue(cards, NOW, 10).reviews).toEqual(firstKeys(50));
  });

  // request.md:75 "No new words while any are held back (queue, ...)"
  it('no new words while one overdue card is held back (51 overdue)', () => {
    expect(buildDailyQueue([...overdue(51), ...news(3)], NOW, 10).newCards).toEqual([]);
  });

  it('no new words while held back, even at 50 new per day', () => {
    expect(buildDailyQueue([...overdue(500), ...news(3)], NOW, 50).newCards).toEqual([]);
  });

  // request.md:75 held back means more than 50; at exactly 50 none is held back.
  it('new words come as usual with exactly 50 overdue', () => {
    const cards = [...overdue(50), ...news(3)];
    expect(buildDailyQueue(cards, NOW, 10).newCards).toEqual(['n000', 'n001', 'n002']);
  });

  // 15.5a: the 10 × backlog rule is gone (the daily goal puts reviews first instead).
  it('no backlog rule: 21 reviews due today at 2 new per day still get 2 new words', () => {
    expect(buildDailyQueue([...dueToday(21), ...news(3)], NOW, 2).newCards).toEqual([
      'n000',
      'n001',
    ]);
  });

  // request.md:75 "the rest roll forward": tomorrow takes the next 50, plus what falls due then.
  // 15.8 pass-only (plan v2 Step 2, plan.md:45-48: `pace` is required on tomorrowCount): `{}`, the
  // defaults
  it('tomorrowCount after a capped day: the next 50 overdue plus those due tomorrow, no new', () => {
    const tomorrow = DAY_START + 86_400_000 + 3_600_000;
    const cards = [
      ...overdue(70),
      ...[review('d1', tomorrow), review('d2', tomorrow), review('d3', tomorrow)],
      ...news(2),
    ];
    expect(tomorrowCount(cards, NOW, { minutes: 15 }, {})).toBe(53);
  });
});

describe('heldBack (plan Step 1)', () => {
  // request.md:75 "held back": cards due before today that didn't join the day.
  it('counts active cards due before the day that the day did not take', () => {
    const cards = [...overdue(60), ...dueToday(3), ...news(2)];
    expect(heldBack(cards, DAY_START, new Set(firstKeys(50)))).toBe(10);
  });

  it('ignores archived cards', () => {
    const cards = [...overdue(50), review('gone', OLD, { archived: true })];
    expect(heldBack(cards, DAY_START, new Set(firstKeys(50)))).toBe(0);
  });

  it("ignores a card due exactly at the day's start", () => {
    expect(heldBack([review('start', DAY_START)], DAY_START, new Set())).toBe(0);
  });

  it('ignores cards the day took, answered or not', () => {
    expect(heldBack(overdue(2), DAY_START, new Set(['o000', 'o001']))).toBe(0);
  });
});
