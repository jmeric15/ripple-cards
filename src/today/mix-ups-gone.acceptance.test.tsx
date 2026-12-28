import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schedule } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { elements, props, shown } from './fixtures';
import * as rounds from './rounds';
import * as todayActions from './todayActions';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, LT2a plan step 3 "Words you mix up goes". request.md:20-21 "Remove Keep going and its
// four extras: Learn N more words, Review ahead, Practise weak words and Words you mix up"; :34-35
// "Remove the code, CSS, tokens and tests that only the removed sections use"; :24-25 "The answer
// log stays: Stats' slipping words reads it"; :159 this part takes the three practice extras, Learn
// N more words and the card stay until LT2b.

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
const R = card('r', sched(MAR(20, 9), 9));
const AHEAD = card('a00', sched(MAR(11, 9), 2));
const NEW = card('n00');
const DONE: DayRecord = {
  ...{ day: '2026-03-10', reviews: ['r'], newCards: [], answered: { r: 'right' } },
  ...{ games: { r: 'choice' }, complete: true },
};
const state: TodayState = { status: 'ready', day: DONE, cards: [R, AHEAD, NEW], streak: 3 };
// At base, a pair the user mixes up (TodayView's `mixUps`) adds Keep going's Words you mix up tile;
// passed untyped so this file still compiles once the prop is gone.
const withPair: Record<string, unknown> = { mixUps: [{ words: [AHEAD, R], picks: 2 }] };
const tileNames = (markup: string) =>
  elements(markup, 'keep-going__tile').map((tile) =>
    elements(tile, 'keep-going__tile-name').map(shown).join(' '),
  );
const { existsSync, readFileSync } = (await import('node:fs' as string)) as {
  existsSync: (path: URL) => boolean;
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

beforeEach(() => {
  vi.stubEnv('TZ', 'UTC');
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('Words you mix up leaves Today (request.md:20-21)', () => {
  it('a complete day with a mixed-up pair offers no Words you mix up tile', () => {
    const markup = renderToString(<TodayView {...props(state)} {...withPair} />);
    expect(tileNames(markup).filter((name) => /mix up/i.test(name))).toEqual([]);
    expect(shown(markup)).not.toContain('Words you mix up');
  });

  // With all three practice extras gone, Keep going's one tile is Learn N more words (:159).
  it('no Keep going tile on that day', () => {
    const markup = renderToString(<TodayView {...props(state)} {...withPair} />);
    // LT2b: Learn went too, so no tile at all.
    expect(tileNames(markup)).toEqual([]);
  });
});

describe('the code only Words you mix up used goes (request.md:34-35)', () => {
  it.each(['mixUpRound', 'mixUpsAt', 'mixUpStages', 'stageSeconds'])(
    'rounds.ts no longer exports %s',
    (name) => {
      expect(rounds).not.toHaveProperty(name);
    },
  );
  it('todayActions.ts no longer exports readMixUps', () => {
    expect(todayActions).not.toHaveProperty('readMixUps');
  });
  it('src/today/mixUps.ts is gone', () => {
    expect(existsSync(new URL('./mixUps.ts', import.meta.url))).toBe(false);
  });
  it('the two-arrows icon is gone', () => {
    expect(read('../design/Icon.tsx')).not.toContain('two-arrows');
  });
  // :24-25 "The answer log stays: Stats' slipping words reads it."
  it('rounds.ts still exports slippingWords', () => {
    expect(rounds).toHaveProperty('slippingWords');
  });
});
