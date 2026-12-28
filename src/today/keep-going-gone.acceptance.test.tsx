import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schedule } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { elements, props, shown, stylesheets } from './fixtures';
import * as rounds from './rounds';
import * as todayActions from './todayActions';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, LT2b plan step 1 "The Keep going card goes, with Learn N more words". request.md:20
// "Remove Keep going and its four extras: Learn N more words, …"; :34-35 "Remove the code, CSS,
// tokens and tests that only the removed sections use"; :159 this part takes "the Keep going card
// itself, Learn N more words". The removed names are plan step 1's.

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
// A complete day: its one review answered and ticked. n0–n2 are new words waiting (at base Keep
// going offers "Learn 3 more words"); OVERDUE was due before today began and isn't in the day, so
// it waits for a catch-up (at base the card shows, saying new words wait).
const R = card('r', sched(MAR(20, 9), 9));
const NEW = [card('n0'), card('n1'), card('n2')];
const OVERDUE = card('o', sched(MAR(8, 9), 4));
const DONE: DayRecord = {
  ...{ day: '2026-03-10', reviews: ['r'], newCards: [], answered: { r: 'right' } },
  ...{ games: { r: 'choice' }, complete: true },
};
const finished = (cards: StoredCard[]): TodayState => ({
  ...{ status: 'ready', day: DONE, cards, streak: 3 },
});
const CASES: [string, TodayState][] = [
  ['with new words waiting', finished([R, ...NEW])],
  ['while catching up', finished([R, OVERDUE, ...NEW])],
  // GUARD (passes at base): no offer, so no card even before LT2b.
  ['with no new word left', finished([R])],
];

beforeEach(() => {
  vi.stubEnv('TZ', 'UTC');
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('a finished day shows no Keep going card (request.md:20, :159)', () => {
  it.each(CASES)('%s: Day complete!, and no Keep going card, title or tile', (_name, state) => {
    const markup = renderToString(<TodayView {...props(state)} />);
    expect(shown(markup)).toContain('Day complete!'); // guard: the day is finished
    expect(elements(markup, 'keep-going')).toEqual([]);
    expect(shown(markup)).not.toMatch(/Keep going/i);
    expect(shown(markup)).not.toMatch(/Learn (\d+ )?more words?/i);
    expect(shown(markup)).not.toMatch(/Today stays done/);
  });
});

describe('the code only Keep going used goes (request.md:34-35, plan step 1)', () => {
  it.each(['LEARN_MORE_SIZE', 'keepGoingPick', 'keepGoingOpen'])(
    'rounds.ts no longer exports %s',
    (name) => {
      expect(rounds).not.toHaveProperty(name);
    },
  );
  it('todayActions.ts no longer exports addExtraRound', () => {
    expect(todayActions).not.toHaveProperty('addExtraRound');
  });
  it('no stylesheet rule names a keep-going class', () => {
    expect(stylesheets()).not.toMatch(/\.keep-going/);
  });
});
