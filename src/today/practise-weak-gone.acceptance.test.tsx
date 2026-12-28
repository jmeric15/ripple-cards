import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schedule } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { elements, props, shown } from './fixtures';
import * as rounds from './rounds';
import * as session from './session';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, LT2a plan step 2 "Practise weak words goes". request.md:20-22 "Remove Keep going and
// its four extras: … Practise weak words … Each level row's Practise stays, with all the code it
// shares (aheadRoundAt, weakCards' order, the practice round)"; :34-35 "Remove the code … that only
// the removed sections use"; :159 Learn N more words stays until LT2b.

const DAY_MS = 86_400_000;
const NOW = Date.UTC(2026, 2, 10, 12);
const MAR = (d: number, h: number) => Date.UTC(2026, 2, d, h);
const sched = (due: number, days: number, lapses = 0): Schedule => ({
  ...{ due, lastReview: due - days * DAY_MS, stability: days, difficulty: 5, reps: 3, lapses },
});
const card = (key: string, schedule?: Schedule): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  ...(schedule && { schedule }),
});
// A complete day with reviewed words (one slipping, w0) and one new word waiting: at base Keep going
// offers Learn 1 more word and Practise 3 weak words.
const R = card('r', sched(MAR(20, 9), 9));
const WEAK = [card('w0', sched(MAR(25, 9), 1, 3)), card('w1', sched(MAR(26, 9), 2))];
const NEW = card('n00');
const DONE: DayRecord = {
  ...{ day: '2026-03-10', reviews: ['r'], newCards: [], answered: { r: 'right' } },
  ...{ games: { r: 'choice' }, complete: true },
};
const state: TodayState = { status: 'ready', day: DONE, cards: [R, ...WEAK, NEW], streak: 3 };
const tileNames = (markup: string) =>
  elements(markup, 'keep-going__tile').map((tile) =>
    elements(tile, 'keep-going__tile-name').map(shown).join(' '),
  );

beforeEach(() => {
  vi.stubEnv('TZ', 'UTC');
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('Practise weak words leaves Today (request.md:20-21)', () => {
  it('a complete day with reviewed and slipping words offers no Practise weak words tile', () => {
    const markup = renderToString(<TodayView {...props(state)} />);
    // LT2b: Learn went too, so no tile at all.
    expect(tileNames(markup)).toEqual([]);
    expect(tileNames(markup).filter((name) => /weak words?/i.test(name))).toEqual([]);
    expect(shown(markup)).not.toMatch(/Practise \d+ weak words?/);
  });
});

describe('the code only Practise weak words used goes (request.md:34-35)', () => {
  it('rounds.ts no longer exports practiceAt', () => {
    expect(rounds).not.toHaveProperty('practiceAt');
  });
  it.each(['practiceStages', 'practiceSession'])('session.ts no longer exports %s', (name) => {
    expect(session).not.toHaveProperty(name);
  });
  // :22 "weakCards' order, the practice round" stay; slippingWords stays for Stats (:24-25).
  it.each(['weakCards', 'PRACTICE_SIZE', 'slippingWords', 'levelPracticeAt'])(
    'rounds.ts still exports %s',
    (name) => {
      expect(rounds).toHaveProperty(name);
    },
  );
  // :22 "weakCards' order": slipping words first, then the least stable.
  it('weakCards still orders the slipping word first, then the least stable', () => {
    expect(rounds.weakCards([R, ...WEAK], 10).map((c) => c.key)).toEqual(['w0', 'w1', 'r']);
  });
});
