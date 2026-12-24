import { describe, expect, it } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { heroRound, quickKeys, quickRound, todayRounds } from './rounds';

// M12 10.2 "I have 5 minutes" (milestone plan v2): the most valuable cards left today that fit 300
// seconds — reviews by due, most overdue first, then new words in queue order — played as one
// round staged as a day's round is.
const T = Date.UTC(2026, 2, 10, 12);
const HOUR = 3_600_000;
const card = (key: string, dueHoursAgo?: number): StoredCard => ({
  ...{ key, front: `f ${key}`, back: `b ${key}`, tags: [], archived: false, createdAt: 1 },
  ...(dueHoursAgo === undefined
    ? {}
    : {
        schedule: {
          ...{ due: T - dueHoursAgo * HOUR, lastReview: T - 48 * HOUR, stability: 2 },
          ...{ difficulty: 5, reps: 2, lapses: 0 },
        },
      }),
});
const keys = (n: number, prefix: string) =>
  Array.from({ length: n }, (_, i) => `${prefix}${String(i).padStart(2, '0')}`);
const day = (reviews: string[], newCards: string[] = [], extra: Partial<DayRecord> = {}) => ({
  ...{ day: '2026-03-10', reviews, newCards, answered: {} },
  ...extra,
});

describe('quickKeys', () => {
  it('takes the most overdue reviews first, while 8-second reviews fit 300 seconds', () => {
    const reviews = keys(40, 'r');
    // r00 is due soonest-ago, r39 longest ago: the pick runs from r39 down.
    const cards = reviews.map((key, i) => card(key, i));
    const picked = quickKeys(day(reviews), cards);
    expect(picked).toHaveLength(37); // 37 × 8 = 296
    expect(picked.slice(0, 3)).toEqual(['r39', 'r38', 'r37']);
  });

  it('takes reviews before new words, new words in queue order at 20 seconds each', () => {
    const cards = [card('r1', 1), card('n2'), card('n1')];
    expect(quickKeys(day(['r1'], ['n2', 'n1']), cards)).toEqual(['r1', 'n2', 'n1']);
    const many = keys(20, 'n');
    expect(
      quickKeys(
        day([], many),
        many.map((k) => card(k)),
      ),
    ).toEqual(many.slice(0, 15));
  });

  it('skips cards answered today, and takes back-to-front cards as the day does', () => {
    const cards = [card('a', 5), card('rev:a', 9), card('b', 3)];
    const answered = { a: 'right' as const };
    expect(quickKeys(day(['a', 'rev:a', 'b'], [], { answered }), cards)).toEqual(['rev:a', 'b']);
  });

  it('has nothing to pick on a finished day', () => {
    const answered = { a: 'right' as const };
    expect(quickKeys(day(['a'], [], { answered }), [card('a', 1)])).toEqual([]);
  });
});

describe('quickRound', () => {
  const cards = [
    ...keys(4, 'c').map((k) => card(k, 1)),
    ...keys(2, 't').map((k) => card(k, 2)),
    ...keys(4, 'n').map((k) => card(k)),
  ];
  const games = { t00: 'typing', t01: 'typing' } as const;
  const today = day([...keys(4, 'c'), ...keys(2, 't')], keys(4, 'n'), { games });

  it("stages the picked cards in a day round's order: reviews by game, then new words", () => {
    const round = quickRound(today, cards, ['t00', 'c01', 'n00', 'n01', 'n02', 'n03']);
    expect(round.stages.map((s) => [s.game, s.intro ?? false, s.cards.map((c) => c.key)])).toEqual([
      ['choice', false, ['c01']],
      ['typing', false, ['t00']],
      ['matching', true, ['n00', 'n01', 'n02', 'n03']],
    ]);
  });

  it('introduces fewer than four new words as multiple choice', () => {
    const round = quickRound(today, cards, ['n01', 'n02']);
    expect(round.stages.map((s) => [s.game, s.intro])).toEqual([['choice', true]]);
  });

  it("leaves its answers in today's own rounds, spread across them, which then continue", () => {
    // 30 overdue reviews make three rounds of 10, dealt one at a time; the most overdue (r29 …)
    // land in different rounds.
    const reviews = keys(30, 'r');
    const all = reviews.map((key, i) => card(key, i));
    const pick = quickKeys(day(reviews), all).slice(0, 3);
    expect(pick).toEqual(['r29', 'r28', 'r27']);
    const after = {
      ...day(reviews),
      answered: Object.fromEntries(pick.map((k) => [k, 'right' as const])),
    };
    const rounds = todayRounds(after, all);
    expect(rounds.map((r) => r.done)).toEqual([1, 1, 1]);
    expect(heroRound(rounds)).toEqual({ index: 0, action: 'Continue' });
  });
});
