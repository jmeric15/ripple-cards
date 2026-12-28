import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schedule } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { elements, props, shown } from './fixtures';
import { keysOf, today, words } from './levelFixtures';
import * as rounds from './rounds';
import * as todayActions from './todayActions';
import type { TodayState } from './todayActions';
import { screenFor, TodayView } from './TodayScreen';

// Acceptance, LT2a plan step 1 "Review ahead goes". request.md:20-22 "Remove Keep going and its
// four extras: Learn N more words, Review ahead, … Each level row's Practise stays, with all the
// code it shares (aheadRoundAt, weakCards' order, the practice round)"; :34-35 "Remove the code …
// that only the removed sections use"; :159 this part takes the three practice extras, Learn N more
// words and the card stay until LT2b.

const DAY_MS = 86_400_000;
const NOW = Date.UTC(2026, 2, 10, 12);
const MAR = (d: number, h: number) => Date.UTC(2026, 2, d, h);
const sched = (due: number, days: number): Schedule => ({
  ...{ due, lastReview: due - days * DAY_MS, stability: days, difficulty: 5, reps: 3, lapses: 0 },
});
const card = (key: string, schedule?: Schedule): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  ...(schedule && { schedule }),
});
// A complete day: its one review answered. At base Keep going offers Review 1 card ahead (a00, due
// tomorrow), Learn 1 more word (n00) and Practise 2 weak words (r, a00).
const R = card('r', sched(MAR(20, 9), 9));
const AHEAD = card('a00', sched(MAR(11, 9), 2));
const NEW = card('n00');
const DONE: DayRecord = {
  ...{ day: '2026-03-10', reviews: ['r'], newCards: [], answered: { r: 'right' } },
  ...{ games: { r: 'choice' }, complete: true },
};
const state: TodayState = { status: 'ready', day: DONE, cards: [R, AHEAD, NEW], streak: 3 };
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

describe('Review ahead leaves Today (request.md:20-21)', () => {
  it('a complete day with a card due tomorrow offers no Review ahead tile, and still Learn 1 more word', () => {
    const markup = renderToString(<TodayView {...props(state)} />);
    expect(tileNames(markup)).toContain('Learn 1 more word'); // :159 Learn stays until LT2b
    expect(tileNames(markup).filter((name) => /ahead/i.test(name))).toEqual([]);
    expect(shown(markup)).not.toMatch(/Review \d+ cards? ahead/);
  });
});

describe('the code only Review ahead used goes (request.md:34-35)', () => {
  it.each(['aheadCards', 'isAhead', 'AHEAD_SIZE'])('rounds.ts no longer exports %s', (name) => {
    expect(rounds).not.toHaveProperty(name);
  });
  it('todayActions.ts no longer exports recordAheadAnswer', () => {
    expect(todayActions).not.toHaveProperty('recordAheadAnswer');
  });
  // :22 "Each level row's Practise stays, with all the code it shares (aheadRoundAt, …)"
  it.each(['aheadRoundAt', 'aheadRound', 'levelPracticeAt'])(
    'rounds.ts still exports %s',
    (name) => {
      expect(rounds).toHaveProperty(name);
    },
  );
});

// Guard (passes at base): request.md:21-22 "Each level row's Practise stays".
describe("a level row's Practise still opens its level's practice (guard)", () => {
  it("screenFor({ screen: 'levelPractice', level: 'recall' }) plays Recall's words, titled Recall practice", () => {
    const ready = today({}, [...words('recall', 3, 'c'), ...words('master', 2, 'm')]);
    const opened = screenFor({ screen: 'levelPractice', level: 'recall' }, ready) as {
      name: string;
      practice?: { title?: string; round: { cards: StoredCard[] } };
    };
    expect(opened.name).toBe('levelPractice');
    expect(opened.practice?.title).toBe('Recall practice');
    expect(keysOf(opened.practice?.round.cards ?? [])).toEqual(['c0', 'c1', 'c2']);
  });
});
