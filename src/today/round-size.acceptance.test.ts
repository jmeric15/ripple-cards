import { describe, expect, it } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import type { TodayState } from './todayActions';
import {
  cutRounds,
  newRoundCount,
  roundAt,
  roundsComplete,
  ROUND_SIZE_DEFAULT,
  ROUND_SIZE_MAX,
  ROUND_SIZE_MIN,
  todayRounds,
  type TodayRound,
} from './rounds';

// Acceptance, plan step 1 (plan.md:13-19) with "After plan round 1" B1/N2/N3 (plan.md:32-37) and
// "After plan round 2" N1 (plan.md:41). request.md:3 "A round size setting (for example 5, 8 or
// 12), with every due card staying in the day".
const keys = (n: number, prefix = 'k') => Array.from({ length: n }, (_, i) => `${prefix}${i}`);
const deck = (list: string[], archived = false): StoredCard[] =>
  list.map((key) => ({ key, front: key, back: `back ${key}`, tags: [], archived, createdAt: 1 }));
const day = (reviews: string[], newCards: string[] = [], answered: string[] = []): DayRecord => ({
  ...{ day: '2026-03-10', reviews, newCards, typing: [] },
  answered: Object.fromEntries(answered.map((k) => [k, 'right' as const])),
});
const sizes = (rounds: { length: number }[]) => rounds.map((r) => r.length);
const cardKeys = (round: TodayRound) => round.cards.map((c) => c.key);
const SIZES = [5, 6, 7, 8, 9, 10, 11, 12]; // plan.md:19 "sizes 5–12"; plan.md:37 "sizes 5–12"

describe('round size bounds (plan.md:13)', () => {
  // plan.md:13 "ROUND_SIZE_MIN 5 / ROUND_SIZE_DEFAULT 8 / ROUND_SIZE_MAX 12"
  it('are 5, 8 and 12', () => {
    expect([ROUND_SIZE_MIN, ROUND_SIZE_DEFAULT, ROUND_SIZE_MAX]).toEqual([5, 8, 12]);
  });
});

describe('cutRounds(items, size) (plan.md:14, 18)', () => {
  // plan.md:18 "13 reviews at 5 → 5,4,4; at 12 → 7,6"; 13 at 8 → 7,6 (fewest rounds of ≤ 8, within
  // one, larger first, plan.md:14); 0 → no rounds, 12 at 12 → one round
  it.each([
    [13, 5, [5, 4, 4]],
    [13, 12, [7, 6]],
    [13, 8, [7, 6]],
    [5, 5, [5]],
    [6, 5, [3, 3]],
    [12, 12, [12]],
    [1, 5, [1]],
    [0, 5, []],
  ])('%i items at size %i → %j', (n, size, want) => {
    expect(sizes(cutRounds(keys(n), size))).toEqual(want);
  });

  // plan.md:14 "fewest rounds of ≤ size, sizes within one, larger first"; order kept
  it.each(SIZES)('size %i: n = 0..40 keeps the invariants', (size) => {
    for (let n = 0; n <= 40; n++) {
      const items = keys(n);
      const got = sizes(cutRounds(items, size));
      expect(got.length).toBe(Math.ceil(n / size));
      expect(cutRounds(items, size).flat()).toEqual(items);
      expect(got.filter((s) => s < 1 || s > size)).toEqual([]);
      expect(got.filter((s, i) => i > 0 && s > got[i - 1])).toEqual([]);
      expect(got.filter((s) => got[0] - s > 1)).toEqual([]);
    }
  });
});

describe('newRoundCount(n, size) (plan.md:15)', () => {
  // plan.md:15 = max(1, min(ceil(n/size), floor(n/MATCH_MIN))), worked by hand with MATCH_MIN 4
  it.each([
    [6, 5, 1],
    [9, 5, 2],
    [3, 5, 1],
    [1, 12, 1],
    [8, 5, 2],
    [7, 5, 1],
    [30, 5, 6],
    [30, 12, 3],
  ])('%i new words at size %i → %i rounds', (n, size, count) => {
    expect(newRoundCount(n, size)).toBe(count);
  });
});

describe('todayRounds(day, cards, size) (plan.md:16, 18-19)', () => {
  const rows = (record: DayRecord, size: number) =>
    todayRounds(record, deck([...record.reviews, ...record.newCards]), size).map((r) => [
      r.kind,
      r.cards.length,
    ]);

  // plan.md:18 "13 reviews at 5 → 5,4,4; at 12 → 7,6"
  it.each([
    [
      5,
      [
        ['review', 5],
        ['review', 4],
        ['review', 4],
      ],
    ],
    [
      12,
      [
        ['review', 7],
        ['review', 6],
      ],
    ],
  ])('13 reviews at size %i', (size, want) => {
    expect(rows(day(keys(13)), size)).toEqual(want);
  });

  // plan.md:18-19 "new words 6 at size 5 → one round of 6 (not 5+1), 9 at 5 → 5+4, 3 → one round"
  it.each([
    [6, 5, [6]],
    [9, 5, [5, 4]],
    [3, 5, [3]],
    [3, 12, [3]],
  ])('%i new words at size %i → New words rounds %j', (n, size, want) => {
    const got = todayRounds(day([], keys(n, 'n')), deck(keys(n, 'n')), size);
    expect(got.map((r) => r.kind)).toEqual(want.map(() => 'new'));
    expect(got.map((r) => r.cards.length)).toEqual(want);
  });

  // plan.md:36 N2 "new = 0 at every size gives no New words row"
  it.each(SIZES)('no new words at size %i → no New words row', (size) => {
    const got = todayRounds(day(keys(9)), deck(keys(9)), size);
    expect(got.filter((r) => r.kind === 'new')).toEqual([]);
    expect(got.length).toBeGreaterThan(0);
  });

  // plan.md:37 N3 "sizes 5–12 and n = 4–30: every new round has MATCH_MIN..max(size, 7) cards;
  // every card exactly once"; MATCH_MIN = 4 (plan.md:5)
  it.each(SIZES)('size %i, n = 4..30 new words: rounds of 4..max(size, 7), each once', (size) => {
    for (let n = 4; n <= 30; n++) {
      const newKeys = keys(n, 'n');
      const got = todayRounds(day([], newKeys), deck(newKeys), size);
      const lengths = got.map((r) => r.cards.length);
      expect(
        lengths.filter((l) => l < 4 || l > Math.max(size, 7)),
        `n=${n}`,
      ).toEqual([]);
      expect(got.flatMap(cardKeys).sort(), `n=${n}`).toEqual([...newKeys].sort());
    }
  });

  // plan.md:7-8 "the size changes how today's queue is split into rounds, never which cards are in
  // it (no cap on reviews; more cards → more rounds)"; plan.md:19 "every queued card appears
  // exactly once for sizes 5–12"
  it.each(SIZES)('size %i: every queued card appears exactly once', (size) => {
    for (const [r, n] of [
      [0, 1],
      [1, 0],
      [13, 6],
      [40, 30],
      [27, 3],
    ]) {
      const record = day(keys(r), keys(n, 'n'));
      const all = [...record.reviews, ...record.newCards];
      const got = todayRounds(record, deck(all), size).flatMap(cardKeys);
      expect(got.sort(), `${r} reviews, ${n} new`).toEqual([...all].sort());
    }
  });

  // plan.md:14 "sizes within one, larger first" applies to the typing group too
  it('typing reviews are cut at the size too', () => {
    const record = { ...day(keys(13)), typing: keys(13) };
    const got = todayRounds(record, deck(keys(13)), 5);
    expect(got.map((r) => [r.game, r.cards.length])).toEqual([
      ['typing', 5],
      ['typing', 4],
      ['typing', 4],
    ]);
  });
});

describe('roundsComplete(day, cards) is size-free (plan.md:16-17, 41)', () => {
  // plan.md:41 "true iff the day has ≥1 live queued card and every live queued card is answered
  // (keeps the empty/all-archived guard)"
  it.each([
    ['an empty day', day([]), deck([]), false],
    ['all archived', day(keys(6), [], keys(6)), deck(keys(6), true), false],
    ['all answered', day(keys(13), [], keys(13)), deck(keys(13)), true],
    ['one left', day(keys(13), [], keys(12)), deck(keys(13)), false],
    ['new words left', day(keys(3), keys(2, 'n'), keys(3)), deck([...keys(3), 'n0', 'n1']), false],
    [
      'only an archived card unanswered',
      day(keys(4), [], keys(3)),
      [...deck(keys(3)), ...deck(['k3'], true)],
      true,
    ],
    ['a stale key unanswered', day(['gone', ...keys(3)], [], keys(3)), deck(keys(3)), true],
  ])('%s → %s', (_, record, stored, want) => {
    expect(roundsComplete(record, stored)).toBe(want);
  });

  // plan.md:16 "all rounds complete ⇔ every live queued card answered", at every size
  it.each(SIZES)('agrees with every round at size %i being complete', (size) => {
    for (const answered of [keys(0), keys(5), keys(12), keys(13)]) {
      const record = day(keys(13), [], answered);
      const rounds = todayRounds(record, deck(keys(13)), size);
      expect(roundsComplete(record, deck(keys(13)))).toBe(rounds.every((r) => r.complete));
    }
  });
});

describe('roundAt(state, index, size) (plan.md:17)', () => {
  const state: TodayState = {
    status: 'ready',
    day: day(keys(13)),
    cards: deck(keys(13)),
    streak: 0,
  };

  // plan.md:18: 13 at 5 → 5,4,4 so round 2 is k5–k8; at 12 → 7,6 so round 2 is k7–k12
  it.each([
    [5, 1, keys(13).slice(5, 9)],
    [12, 1, keys(13).slice(7)],
    [5, 2, keys(13).slice(9)],
  ])('size %i, index %i', (size, index, want) => {
    expect(roundAt(state, index, size)?.round.cards.map((c) => c.key)).toEqual(want);
  });

  // 13 at 12 is two rounds, so index 2 is out of range
  it('is undefined past the last round at that size', () => {
    expect(roundAt(state, 2, 12)).toBeUndefined();
  });
});
