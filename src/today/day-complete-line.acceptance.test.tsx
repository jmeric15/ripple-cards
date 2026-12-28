import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { deck, elements, keys, props, shown } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, LT1 plan.md step 1 "Day complete's line". request.md (prompt) "Tomorrow's count
// becomes one line under "Day complete!" ("5 new words met today · about 24 cards tomorrow", as on
// the Done board)"; request.md Done board: "Day complete! / 5 new words met today · about 24 cards
// tomorrow"; request.md "Remove from Today: … the Tomorrow card".
// Nothing met, or nothing due tomorrow, is Unsettled U1: not tested here.
beforeEach(() => vi.stubEnv('TZ', 'UTC'));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const MAR = (d: number, h = 0) => Date.UTC(2026, 2, d, h);
const sched = (key: string, due: number): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  schedule: { due, stability: 3, difficulty: 5, reps: 1, lapses: 0, lastReview: 1 },
});
// tomorrow.acceptance's day: k0–k2 reviews due tomorrow, k3–k4 new today (due the day after once
// met), k5–k6 never met. Worked by hand: tomorrow = 3 reviews + 2 new words = 5 cards; met today 2.
const CARDS = deck(7).map((c, i) => (i < 5 ? sched(c.key, MAR(i < 3 ? 11 : 12, 8)) : c));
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
const hero = (markup: string) => {
  const found = elements(markup, 'today-hero');
  expect(found).toHaveLength(1);
  return found[0];
};

describe('the line under Day complete (LT1 step 1)', () => {
  // Done board: one line, "N new words met today · about M cards tomorrow"
  it('reads "2 new words met today · about 5 cards tomorrow" under "Day complete!"', () => {
    expect(shown(hero(page(keys(5))))).toBe(
      'Day complete! 2 new words met today · about 5 cards tomorrow',
    );
  });

  // Done board: the met count and tomorrow's count are one line, not two
  it('is a single paragraph', () => {
    expect(hero(page(keys(5))).match(/<p\b/g)).toHaveLength(1);
  });

  // The Done board's wording with one card due (the old Tomorrow card's singular, "About 1 card").
  // All seven cards scheduled: k0 due tomorrow, the rest the day after; k3, k4 still met today.
  it('says "about 1 card tomorrow" for one card', () => {
    const cards = deck(7).map((c) => sched(c.key, MAR(c.key === 'k0' ? 11 : 12, 8)));
    expect(shown(hero(page(keys(5), cards)))).toBe(
      'Day complete! 2 new words met today · about 1 card tomorrow',
    );
  });

  // prompt: "Remove from Today: … the Tomorrow card"
  it('replaces the Tomorrow card: no card or heading named Tomorrow', () => {
    const markup = page(keys(5));
    expect(elements(markup, 'today-tomorrow')).toEqual([]);
    expect(markup).not.toMatch(/<h2\b[^>]*>\s*Tomorrow\s*<\/h2>/);
  });

  // Only on Day complete, as the Done board: before it, no tomorrow line anywhere.
  it('is not shown before the day is complete', () => {
    const markup = page(keys(2));
    expect(markup).not.toContain('Day complete!');
    expect(shown(markup)).not.toMatch(/cards? tomorrow/i);
  });
});
