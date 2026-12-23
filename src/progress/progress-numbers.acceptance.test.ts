import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Outcome } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { wordsMet } from '../stats/stats';
import { bestStreak, keyDate, metByWeek, rightAnswers } from './history';

// Acceptance, plan Step 1 "Progress numbers". request.md:134 roadmap T2.1 "Words met with a growth
// line by week, right answers, mastered, best streak"; request.md:140-147 milestone step 2.1.
const rec = (day: string, answered: Record<string, Outcome> = {}, complete = false): DayRecord => ({
  ...{ day, reviews: ['a'], newCards: [], answered },
  ...(complete && { complete: true as const }),
});
const DAY = 86_400_000;
/** A card; `gapDays` sets due − lastReview (absent = never answered, Meet; 30 = Master). */
const card = (key: string, gapDays?: number): StoredCard => ({
  ...{ key, front: key, back: key, tags: [], archived: false, createdAt: 1 },
  ...(gapDays !== undefined && {
    schedule: {
      ...{ due: gapDays * DAY, lastReview: 0 },
      ...{ stability: 3, difficulty: 5, reps: 1, lapses: 0 },
    },
  }),
});

describe('rightAnswers (request.md:140-141 "outcome ≠ wrong")', () => {
  it('is 0 over no days', () => expect(rightAnswers([])).toBe(0));

  it('counts every first outcome but wrong, across days', () => {
    const days = [
      rec('2026-03-01', { a: 'right', b: 'wrong', c: 'typo' }),
      rec('2026-03-02', { a: 'recognised', d: 'slow', e: 'wrong' }),
    ];
    expect(rightAnswers(days)).toBe(4); // a, c; a, d
  });
});

describe('bestStreak (request.md:141-142 "records after today ignored as readStreak does")', () => {
  const CARDS = [card('a')];
  it('is 0 with no complete day', () => expect(bestStreak([], CARDS, '2026-03-07')).toBe(0));

  it('is the longest run, not the latest; unfinished today and later records add nothing', () => {
    const done = (day: string) => rec(day, { a: 'right' }, true);
    const days = [
      ...['2026-03-01', '2026-03-02', '2026-03-03'].map(done), // 3 days
      ...['2026-03-05', '2026-03-06'].map(done), // 03-04 missing, forgiven (M8 6.4b): run of 5
      rec('2026-03-07'), // today, unfinished
      ...['2026-03-08', '2026-03-09', '2026-03-10', '2026-03-11'].map(done), // clock set back: 4
    ];
    expect(bestStreak(days, CARDS, '2026-03-07')).toBe(5);
  });
});

// request.md:147 "metByWeek(days, today) (first day a key appears in answered)"; request.md:155
// Q5 the line is words met; request.md:156 Q-E it shows once there are 2 full weeks.
describe('metByWeek', () => {
  const days = [
    rec('2026-03-01', { a: 'right', b: 'right' }), // week 1 (1–7 March); 03-02 has no record
    rec('2026-03-03', { a: 'right', c: 'wrong' }), // a again; c met though missed
    rec('2026-03-09', { a: 'right', d: 'wrong' }), // week 2 (8–14): only d is new
    rec('2026-03-15', { e: 'typo', f: 'right' }), // week 3 (15–21)
    rec('2026-03-22'), // today: week 4's first day
  ];

  it('is empty while only one full week exists', () => {
    expect(metByWeek(days.slice(0, 3), '2026-03-11')).toEqual([]);
  });

  it('counts each word once, in the week it was first answered, by date not record', () => {
    expect(metByWeek(days, '2026-03-22').slice(0, 3)).toEqual([3, 4, 6]);
  });
});

describe('keyDate', () => {
  afterEach(() => vi.unstubAllEnvs());
  // request.md:160 kicker "SINCE YOU STARTED · 3 OCT": a start of 3 October reads 3 Oct anywhere.
  it('formats a day key as its own date, even west of UTC', () => {
    vi.stubEnv('TZ', 'America/Los_Angeles');
    expect(keyDate('2026-10-03', { day: 'numeric', month: 'short' })).toBe('3 Oct');
  });
});

// request.md:155 Q5 "words met": a word is met once answered, so a Meet (never answered) card isn't.
describe('wordsMet', () => {
  it('counts answered cards, not Meet', () => {
    expect(wordsMet([card('m'), card('r', 1), card('x', 30)])).toBe(2);
  });
});
