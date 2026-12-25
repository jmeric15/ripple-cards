import { describe, expect, it } from 'vitest';
import type { Outcome } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import type { TodayState } from './todayActions';
import { roundAt, todayRounds, type TodayRound } from './rounds';
import { liveCards } from './session';

// Sources: plan.md Step 1 (liveCards, todayRounds and roundAt; M4 PR 3b: three mixed rounds,
// up to three rounds; M6 PR 6.1: of about 10 cards or more).
// Notation: 'a b' = cards a, b in order; 'x!' = archived.
const words = (list: string) => list.split(' ').filter(Boolean);
// M13 13.7c-2: every back holds the meaning "shared", so no word has a false meaning (no Swipe)
// nor another word to offer (no Pick the word): these tests pin the split, not the Recognise game.
const cards = (list: string): StoredCard[] =>
  words(list).map((w) => {
    const key = w.replace('!', '');
    const back = `${key}; shared`;
    return { key, front: key, back, tags: [], archived: w.endsWith('!'), createdAt: 1 };
  });
// The first n letters, 'a b c …'.
const letters = (n: number) =>
  Array.from({ length: n }, (_, i) => String.fromCharCode(97 + i)).join(' ');
// n keys past the alphabet, 'c0 c1 …'.
const numbered = (n: number) => Array.from({ length: n }, (_, i) => `c${i}`).join(' ');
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

describe('todayRounds', () => {
  // 30 reviews make three rounds, dealt one at a time to the smallest (ties: the earliest)
  const Q30 = numbered(30);
  const R1 = 'c0 c3 c6 c9 c12 c15 c18 c21 c24 c27';
  const R2 = 'c1 c4 c7 c10 c13 c16 c19 c22 c25 c28';
  const R3 = 'c2 c5 c8 c11 c14 c17 c20 c23 c26 c29';

  it.each([
    ['an empty day', day(''), '', []],
    [
      '9 cards make one round, reviews then new',
      day('a b c d e', {}, 'f g h i'),
      letters(9),
      ['a b c d e f g h i'],
    ],
    ['19 reviews make one', day(letters(19)), letters(19), [letters(19)]],
    [
      '20 reviews make two',
      day(letters(20)),
      letters(20),
      ['a c e g i k m o q s', 'b d f h j l n p r t'],
    ],
    ['30 reviews make three', day(Q30), Q30, [R1, R2, R3]],
  ])('%s', (_, record, stored, want) => {
    expect(roundKeys(todayRounds(record, cards(stored)))).toEqual(want);
  });

  // Cut from the stored queue: a key archived or re-keyed later leaves only its own round, and a
  // round left empty drops out; other rounds' membership never moves.
  const archived = (list: string) => words(Q30).map((k) => (words(list).includes(k) ? `${k}!` : k));
  it.each([
    ['a round all archived drops out', archived(R3).join(' '), [R1, R2]],
    ['a round all re-keyed drops out', `${R1} ${R2}`, [R1, R2]],
    ['one archived card', archived('c2').join(' '), [R1, R2, 'c5 c8 c11 c14 c17 c20 c23 c26 c29']],
  ])('%s', (_, stored, want) => {
    expect(roundKeys(todayRounds(day(Q30), cards(stored)))).toEqual(want);
  });

  // Each round counted with todayProgress. 20 cards → a c e … s, b d f … t; a and all of the
  // second answered → 1 of 10 open, 10 of 10 complete
  it('counts done, total and complete per round', () => {
    const answered = Object.fromEntries(
      words('a b d f h j l n p r t').map((k) => [k, 'right' as Outcome]),
    );
    const rounds = todayRounds(day(letters(20), answered), cards(letters(20)));
    const counts = rounds.map((r) => `${r.done}/${r.total} ${r.complete}`);
    expect(counts).toEqual(['1/10 false', '10/10 true']);
  });
});

describe('roundAt', () => {
  const TWENTY = day(letters(20));
  const READY: TodayState = { status: 'ready', day: TWENTY, cards: cards(letters(20)), streak: 0 };

  // M14 14.3a-2: one Recognise round (was two rounds of 10); level-rows.acceptance pins the rest
  it('returns the day and the round at the index', () => {
    const found = roundAt(READY, 0);
    expect(found?.day).toEqual(TWENTY);
    expect(found && keys(found.round.cards)).toBe(letters(20));
  });

  // undefined when the state isn't ready, has no day, or the index is out of range
  it.each([
    ['still loading', undefined, 0],
    ['an error', { status: 'error', message: 'boom' } as TodayState, 0],
    ['ready with no day', { ...READY, day: undefined }, 0],
    ['past the last round', READY, 1],
    ['a negative index', READY, -1],
  ])('%s → undefined', (_, state, index) => {
    expect(roundAt(state, index)).toBeUndefined();
  });
});
