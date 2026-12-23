import { describe, expect, it } from 'vitest';
import { parse } from '../design/testReading';
import type { StoredCard } from '../storage/db';
import { stylesheets } from './fixtures';
import type { TodayState } from './todayActions';
import { screenFor } from './TodayScreen';

// Acceptance, plan.md Design "Entry" + Step 1 (TodayScreen.tsx, app.css) with "Changes after plan
// review r1" (C1 sparkle fill, C2 cursor, C4 stems, C5 marker numbers, N1 onJourney optional).
// request.md roadmap 6.8 "Journey screen. From the path's stop"; standing rule: no new motion.
// Steps by hand: 50 cards best 4 → 150 steps → Stream reached, Brook next; no best → 0 steps.
const many = (n: number, best?: 4): StoredCard[] =>
  Array.from({ length: n }, (_, i) => ({
    ...{ key: `k${i}`, front: `k${i}`, back: `b${i}`, tags: [], archived: false, createdAt: 1 },
    ...(best ? { best } : {}),
  }));
const DAY = { day: '2026-03-10', reviews: ['k0'], newCards: [], answered: {} };
const state = (cards: StoredCard[], day = true): TodayState =>
  ({ status: 'ready', day: day ? DAY : undefined, cards, streak: 0 }) as TodayState;
const JOURNEY = { screen: 'journey' } as unknown as Parameters<typeof screenFor>[0];

describe('screenFor journey (plan Design "Mode gains {screen: journey}")', () => {
  it('opens Journey with the cards and day when ready, on a nothing-due day too', () => {
    const cards = many(50, 4);
    expect(screenFor(JOURNEY, state(cards))).toEqual({ name: 'journey', cards, day: DAY });
    const nothingDue = state(many(50, 4), false);
    expect(screenFor(JOURNEY, nothingDue)).toMatchObject({ name: 'journey', day: undefined });
  });

  it.each([
    ['still loading', undefined],
    ['an error', { status: 'error', message: 'boom' } as TodayState],
  ])('falls back to Today when %s', (_, s) => {
    expect(screenFor(JOURNEY, s)).toMatchObject({ name: 'today' });
  });
});

describe('Journey CSS (plan Step 1 app.css; r1 C1, C2, C4, C5)', () => {
  const rules = parse(stylesheets());
  const journey = rules.filter((r) => r.selectors.some((s) => s.includes('.journey-')));

  const SIZE = /font-size\s*:\s*var\(--text-lg\)[\s\S]*font-weight\s*:\s*800\b/;
  it.each([
    ['the bar fill is --color-sparkle', /\.journey-bar/, /background[\w-]*:[^;]*--color-sparkle\)/],
    ['unreached stems are dashed --color-border', /\.journey-/, /dashed[^;]*--color-border\)/],
    [
      'stems below reached stops are --color-success',
      /\.journey-[\w-]*reached/,
      /--color-success\)/,
    ],
    ['marker numbers are --text-lg, weight 800', /\.journey-/, SIZE],
  ])('%s', (_, selector, body) => {
    const ours = journey.filter((r) => r.selectors.some((s) => selector.test(s)));
    expect(ours.filter((r) => body.test(r.body))).not.toEqual([]);
  });

  it('no .journey-* rule animates or transitions (no new motion)', () => {
    expect(journey.length).toBeGreaterThan(1);
    expect(journey.filter((r) => /\b(transition|animation)[\w-]*\s*:/.test(r.body))).toEqual([]);
  });
});
