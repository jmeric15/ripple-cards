import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schedule } from '../schedule/scheduler';
import { dayKeys, type DayRecord, type StoredCard } from '../storage/db';
import { props, shown } from './fixtures';
import * as rounds from './rounds';
import type { TodayState } from './todayActions';
import { screenFor, TodayView } from './TodayScreen';

// Acceptance, LT2b plan step 2 "Extra rounds stop showing". request.md:20-21 "Remove Keep going …
// and the extra rounds' rows"; :22-24 "Day records' extraRounds stay readable … an extra round
// already in today's record stops showing, its answers still counted"; :159 the same for this
// part. The removed names are plan step 2's; "More new words" is the extra row's name at base
// (rounds.ts KIND_NAMES.extra).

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
const CARDS = [R, card('e0'), card('e1'), card('n0')];
// A record stored before Keep going went: its one review, and an extra round of e0, e1.
const record = (answered: string[], complete: boolean): DayRecord => ({
  ...{ day: '2026-03-10', reviews: ['r'], newCards: [], extraRounds: [['e0', 'e1']] },
  answered: Object.fromEntries(answered.map((key) => [key, 'right' as const])),
  ...{ games: { r: 'choice' }, ...(complete && { complete: true }) },
});
const ready = (day: DayRecord): TodayState => ({ status: 'ready', day, cards: CARDS, streak: 3 });
const CASES: [string, TodayState][] = [
  ['a finished day, the extra round not started', ready(record(['r'], true))],
  ['a finished day, the extra round part-way', ready(record(['r', 'e0'], true))],
  ['a day in progress', ready(record([], false))],
];
type Mode = Parameters<typeof screenFor>[0];

beforeEach(() => {
  vi.stubEnv('TZ', 'UTC');
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("an old extra round in today's record shows no row (request.md:20-24)", () => {
  it.each(CASES)('%s: no More new words row', (_name, state) => {
    const markup = renderToString(<TodayView {...props(state)} />);
    expect(shown(markup)).not.toMatch(/More new words/i);
  });

  it("can't be opened: the old extra screen falls back to Today", () => {
    const [, state] = CASES[0];
    const old = { screen: 'extra', index: 0 } as unknown as Mode;
    expect(screenFor(old, state).name).toBe('today');
  });
});

describe('the code only the extra rounds used goes (request.md:34-35, plan step 2)', () => {
  it.each(['keepGoingRounds', 'extraRoundAt', 'openExtraRound'])(
    'rounds.ts no longer exports %s',
    (name) => {
      expect(rounds).not.toHaveProperty(name);
    },
  );
  it('KIND_NAMES has no extra round name; New words stays', () => {
    expect(rounds.KIND_NAMES).not.toHaveProperty('extra');
    expect(rounds.KIND_NAMES.new).toBe('New words');
  });
});

// GUARD (passes at base): request.md:23-24 "its answers still counted"; plan step 2 "dayKeys and
// newWordKeys still read it". recordAnswer accepting such a card is in no-extra-writes.
describe("an old extra round's answers still count (guard)", () => {
  const both = record(['r', 'e0', 'e1'], true);
  it("dayKeys still holds the extra round's words", () => {
    expect(dayKeys(both)).toEqual(['r', 'e0', 'e1']);
  });
  it('its answered words count as new words met today', () => {
    expect(rounds.newWordsAnswered(both)).toBe(2);
    const markup = renderToString(<TodayView {...props(ready(both))} />);
    expect(shown(markup)).toContain('Day complete!');
    expect(shown(markup)).toContain('2 new words met today');
  });
});
