import { describe, expect, it } from 'vitest';
import type { Outcome } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import type { TodayState } from './todayActions';
import { cutRounds, roundAt, ROUND_SIZE_DEFAULT, todayRounds, type TodayRound } from './rounds';
import { liveCards } from './session';

// Sources: plan.md Step 1 (liveCards, ROUND_MAX, cutRounds and its literal cases, todayRounds,
// roundAt and the test list); request.md "each round about 5–8 cards".
// Notation: 'a b' = cards a, b in order; 'x!' = archived.
const words = (list: string) => list.split(' ').filter(Boolean);
const cards = (list: string): StoredCard[] =>
  words(list).map((w) => {
    const key = w.replace('!', '');
    return { key, front: key, back: key, tags: [], archived: w.endsWith('!'), createdAt: 1 };
  });
// The first n letters, 'a b c …'.
const letters = (n: number) =>
  Array.from({ length: n }, (_, i) => String.fromCharCode(97 + i)).join(' ');
const day = (queue: string, answered: Record<string, Outcome> = {}, newCards = ''): DayRecord => ({
  ...{ day: '2026-03-10', reviews: words(queue), newCards: words(newCards) },
  answered,
});
const keys = (list: StoredCard[]) => list.map((c) => c.key).join(' ');
const roundKeys = (rounds: TodayRound[]) => rounds.map((r) => keys(r.cards));

describe('liveCards', () => {
  // plan Step 1: "drop missing or archived keys, keep order" (the rule liveQueue had)
  it.each([
    ['no keys', '', 'a', ''],
    ['one card', 'a', 'a', 'a'],
    ['keeps the order of the keys', 'c a b', 'a b c', 'c a b'],
    ['a stale key', 'gone a', 'a', 'a'],
    ['an archived card', 'a b', 'a b!', 'a'],
  ])('%s', (_, keyList, stored, live) => {
    expect(keys(liveCards(words(keyList), cards(stored)))).toBe(live);
  });
});

describe('cutRounds', () => {
  // plan Step 1: the literal cases "0 → [], 8 → [8], 9 → [5,4], 16 → [8,8], 17 → [6,6,5],
  // 25 → [7,6,6,6]" with "ROUND_MAX = 8" (M3 PR 3: the default round size); 1 → [1] is the smallest non-empty day
  const SIZES = { 0: [], 1: [1], 8: [8], 9: [5, 4], 16: [8, 8], 17: [6, 6, 5], 25: [7, 6, 6, 6] };
  it.each(Object.entries(SIZES))('%s items → sizes %j', (n, sizes) => {
    expect(ROUND_SIZE_DEFAULT).toBe(8);
    expect(cutRounds(words(letters(Number(n))), 8).map((r) => r.length)).toEqual(sizes);
  });

  // plan Step 1: invariants stated independently of the algorithm (order kept: the rounds
  // concatenate back to the input), swept over n = 0..40
  it.each(Array.from({ length: 41 }, (_, n) => n))('n = %i keeps the round invariants', (n) => {
    const items = Array.from({ length: n }, (_, i) => i);
    const sizes = cutRounds(items, 8).map((r) => r.length);
    expect(sizes.length).toBe(Math.ceil(n / 8));
    expect(cutRounds(items, 8).flat()).toEqual(items);
    expect(sizes.filter((s) => s < 1 || s > 8)).toEqual([]);
    // non-increasing and differing by at most one: every size is the first or one less
    expect(sizes.filter((s, i) => i > 0 && s > sizes[i - 1])).toEqual([]);
    expect(sizes.filter((s) => sizes[0] - s > 1)).toEqual([]);
  });
});

describe('todayRounds', () => {
  const Q17 = letters(17); // rounds a–f, g–l, m–q (sizes 6, 6, 5)

  // plan Step 1: cuts the raw queueKeys (reviews, then new cards)
  it.each([
    ['an empty day', day(''), '', []],
    ['reviews, then new', day('a b c d e', {}, 'f g h i'), letters(9), ['a b c d e', 'f g h i']],
  ])('%s', (_, record, stored, want) => {
    expect(roundKeys(todayRounds(record, cards(stored), 8))).toEqual(want);
  });

  // plan Step 1: "drops rounds left empty … A key archived or re-keyed later leaves only its own
  // round; other rounds' membership never moves"
  it.each([
    ['a middle round all archived drops out', 'g! h! i! j! k! l!', ['a b c d e f', 'm n o p q']],
    ['a middle round all re-keyed drops out', '', ['a b c d e f', 'm n o p q']],
    ['one archived card', 'g! h i j k l', ['a b c d e f', 'h i j k l', 'm n o p q']],
  ])('%s', (_, middle, want) => {
    const stored = `a b c d e f ${middle} m n o p q`;
    expect(roundKeys(todayRounds(day(Q17), cards(stored), 8))).toEqual(want);
  });

  // plan Step 1: each round counted with todayProgress. 9 cards → a–e, f–i; a, b and all of f–i
  // answered → 2 of 5 open, 4 of 4 complete
  it('counts done, total and complete per round', () => {
    const answered = Object.fromEntries(words('a b f g h i').map((k) => [k, 'right' as Outcome]));
    const rounds = todayRounds(day(letters(9), answered), cards(letters(9)), 8);
    const counts = rounds.map((r) => `${r.done}/${r.total} ${r.complete}`);
    expect(counts).toEqual(['2/5 false', '4/4 true']);
  });
});

describe('roundAt', () => {
  const NINE = day(letters(9));
  const READY: TodayState = { status: 'ready', day: NINE, cards: cards(letters(9)), streak: 0 };

  // plan Step 1: "the round to run" with its day
  it('returns the day and the round at the index', () => {
    const found = roundAt(READY, 1, 8);
    expect(found?.day).toEqual(NINE);
    expect(found && keys(found.round.cards)).toBe('f g h i');
  });

  // plan Step 1: undefined when "the state isn't ready, has no day, or the index is out of range"
  it.each([
    ['still loading', undefined, 0],
    ['an error', { status: 'error', message: 'boom' } as TodayState, 0],
    ['ready with no day', { ...READY, day: undefined }, 0],
    ['past the last round', READY, 2],
    ['a negative index', READY, -1],
  ])('%s → undefined', (_, state, index) => {
    expect(roundAt(state, index, 8)).toBeUndefined();
  });
});
