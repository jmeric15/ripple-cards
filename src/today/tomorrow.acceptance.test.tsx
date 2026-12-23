import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tomorrowCount } from '../schedule/queue';
import type { DayRecord, StoredCard } from '../storage/db';
import { deck, elements, keys, props, shown } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md Step 3. request.md:143-145 "Day complete: "Tomorrow: about N cards", N =
// reviews + new cards of `buildDailyQueue(cards, nextLocalMidnight(now), newPerDay)` — the queue
// tomorrow will actually build (forecast()[1] would leave out new and still-overdue cards)";
// request.md:151-152 design: a "Tomorrow" section, h2 "Tomorrow", line "About 12 cards".
beforeEach(() => vi.stubEnv('TZ', 'UTC'));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const at = (d: number, h = 0, m = 0, s = 0, ms = 0) => Date.UTC(2026, 0, d, h, m, s, ms);
const NOW = at(15, 12); // 2026-01-15 12:00 UTC: tomorrow is the 16th, "the day after" from the 17th
const sched = (key: string, due: number, archived = false): StoredCard => ({
  ...{ key, front: key, back: key, tags: [], archived, createdAt: 1 },
  schedule: { due, stability: 3, difficulty: 5, reps: 1, lapses: 0, lastReview: 1 },
});
const many = (n: number, due: number) => Array.from({ length: n }, (_, i) => sched(`r${i}`, due));

describe('tomorrowCount (Step 3)', () => {
  it.each([
    ['no cards', [], 10, 0],
    // request.md:144 reviews of tomorrow's queue
    ['a review due tomorrow noon', [sched('a', at(16, 12))], 10, 1],
    ['a review due one ms before the day after', [sched('a', at(16, 23, 59, 59, 999))], 10, 1],
    ['a review due exactly at the midnight after tomorrow', [sched('a', at(17))], 10, 0],
    // request.md:145 forecast()[1] "would leave out ... still-overdue cards": these count
    ['an overdue review', [sched('a', at(10, 8))], 10, 1],
    ['an archived review due tomorrow', [sched('a', at(16, 12), true)], 10, 0],
    // request.md:144-145 new cards count, as tomorrow's queue caps them at newPerDay
    ['3 new cards, 2 a day', deck(3), 2, 2],
    ['3 new cards, 0 a day', deck(3), 0, 0],
    ['3 new cards, 10 a day, plus a review', [...deck(3), sched('a', at(16, 9))], 10, 4],
    // buildDailyQueue's backlog: no new cards when reviews exceed 10 × newPerDay
    ['20 reviews and 3 new, 2 a day', [...many(20, at(16, 9)), ...deck(3)], 2, 22],
    ['21 reviews and 3 new, 2 a day (backlog)', [...many(21, at(16, 9)), ...deck(3)], 2, 21],
  ] as const)('%s', (_, cards, newPerDay, expected) => {
    expect(tomorrowCount([...cards], NOW, newPerDay)).toBe(expected);
  });
});

// new-words-today.acceptance's day, with schedules: k0–k2 due tomorrow, k3–k4 the day after,
// k5–k6 never answered (new). Tomorrow: 3 reviews + 2 new (default 10 a day) = 5.
const MAR = (d: number, h = 0) => Date.UTC(2026, 2, d, h);
const CARDS = deck(7).map((c, i) =>
  i < 5 ? { ...sched(c.key, MAR(i < 3 ? 11 : 12, 8)), back: c.back } : c,
);
const page = (answered: string[], cards = CARDS) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(MAR(10, 12));
  const day: DayRecord = {
    ...{ day: '2026-03-10', reviews: keys(3), newCards: ['k3', 'k4'], typing: [] },
    answered: Object.fromEntries(answered.map((k) => [k, 'right' as const])),
  };
  const state: TodayState = { status: 'ready', day, cards, streak: 0 };
  return renderToString(<TodayView {...props(state)} />);
};
const tomorrow = (markup: string) => elements(markup, 'today-tomorrow');

describe('the Tomorrow card on Today (Step 3)', () => {
  // request.md:143 "Day complete: ..."; 151 h2 "Tomorrow", line "About 12 cards"
  it('on Day complete: a section with h2 "Tomorrow" and "About 5 cards"', () => {
    const [card, ...rest] = tomorrow(page(keys(5)));
    expect(rest).toEqual([]);
    expect(card).toMatch(/^<section\b/);
    expect(card).toMatch(/<h2\b[^>]*>\s*Tomorrow\s*<\/h2>/);
    expect(shown(card)).toBe('Tomorrow About 5 cards');
  });

  // request.md:143 only on Day complete: k2–k4 unanswered
  it('before the day is complete: no Tomorrow card', () => {
    const markup = page(keys(2));
    expect(markup).not.toContain('Day complete!');
    expect(tomorrow(markup)).toEqual([]);
  });

  // request.md:151 design order: Tomorrow comes after the day's other cards (Keep going)
  it('comes after Keep going', () => {
    const markup = page(keys(5));
    expect(markup).toContain('keep-going');
    expect(markup.indexOf('today-tomorrow')).toBeGreaterThan(markup.lastIndexOf('keep-going'));
  });

  // request.md:158-159 Gate 1: 0 → "Nothing due tomorrow", 1 → "About 1 card". All 7 cards scheduled
  // (no new words): due the day after, except k0 due tomorrow in the second case.
  const dueOn = (tomorrowKeys: string[]) =>
    deck(7).map((c) => sched(c.key, MAR(tomorrowKeys.includes(c.key) ? 11 : 12, 8)));
  it.each([
    ['0 cards', dueOn([]), 'Tomorrow Nothing due tomorrow'],
    ['1 card', dueOn(['k0']), 'Tomorrow About 1 card'],
  ])('worded for %s', (_, cards, expected) => {
    expect(tomorrow(page(keys(5), cards)).map(shown)).toEqual([expected]);
  });
});
