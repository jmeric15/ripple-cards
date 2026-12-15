import { describe, expect, it } from 'vitest';
import type { Outcome } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import type { TodayState } from './todayActions';
import { roundAt, todayRounds, type TodayRound } from './rounds';
import { liveCards } from './session';

// Sources: plan.md Step 1 (liveCards, todayRounds and roundAt; M4 PR 3b: three mixed rounds,
// up to three rounds of about 5 cards or more).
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

describe('todayRounds', () => {
  // M4: 17 reviews make three rounds, dealt one at a time to the smallest (ties: the earliest)
  const Q17 = letters(17);

  it.each([
    ['an empty day', day(''), '', []],
    [
      '9 cards make one round, reviews then new',
      day('a b c d e', {}, 'f g h i'),
      letters(9),
      ['a b c d e f g h i'],
    ],
    ['17 reviews make three', day(Q17), Q17, ['a d g j m p', 'b e h k n q', 'c f i l o']],
  ])('%s', (_, record, stored, want) => {
    expect(roundKeys(todayRounds(record, cards(stored)))).toEqual(want);
  });

  // Cut from the stored queue: a key archived or re-keyed later leaves only its own round, and a
  // round left empty drops out; other rounds' membership never moves.
  it.each([
    [
      'a round all archived drops out',
      'a b c! d e f! g h i! j k l! m n o! p q',
      ['a d g j m p', 'b e h k n q'],
    ],
    ['a round all re-keyed drops out', 'a b d e g h j k m n p q', ['a d g j m p', 'b e h k n q']],
    [
      'one archived card',
      'a b c! d e f g h i j k l m n o p q',
      ['a d g j m p', 'b e h k n q', 'f i l o'],
    ],
  ])('%s', (_, stored, want) => {
    expect(roundKeys(todayRounds(day(Q17), cards(stored)))).toEqual(want);
  });

  // Each round counted with todayProgress. 10 cards → a c e g i, b d f h j; a and all of the
  // second answered → 1 of 5 open, 5 of 5 complete
  it('counts done, total and complete per round', () => {
    const answered = Object.fromEntries(words('a b d f h j').map((k) => [k, 'right' as Outcome]));
    const rounds = todayRounds(day(letters(10), answered), cards(letters(10)));
    const counts = rounds.map((r) => `${r.done}/${r.total} ${r.complete}`);
    expect(counts).toEqual(['1/5 false', '5/5 true']);
  });
});

describe('roundAt', () => {
  const TEN = day(letters(10));
  const READY: TodayState = { status: 'ready', day: TEN, cards: cards(letters(10)), streak: 0 };

  it('returns the day and the round at the index', () => {
    const found = roundAt(READY, 1);
    expect(found?.day).toEqual(TEN);
    expect(found && keys(found.round.cards)).toBe('b d f h j');
  });

  // undefined when the state isn't ready, has no day, or the index is out of range
  it.each([
    ['still loading', undefined, 0],
    ['an error', { status: 'error', message: 'boom' } as TodayState, 0],
    ['ready with no day', { ...READY, day: undefined }, 0],
    ['past the last round', READY, 2],
    ['a negative index', READY, -1],
  ])('%s → undefined', (_, state, index) => {
    expect(roundAt(state, index)).toBeUndefined();
  });
});
