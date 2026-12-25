import { describe, expect, it } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { deck, keys } from './fixtures';
import { extraRoundAt, keepGoingRounds, roundsComplete, levelRounds } from './rounds';
import type { TodayState } from './todayActions';

// Acceptance, plan.md step 2 (rounds) with D5 and C5. request.md:31–33 extra new words are
// "introduced, played ... like any new words, shown as extra rows", and request.md:33–34 the day
// stays complete. The queue (k0, k1) is answered; extra lists hold later cards of the deck.
const day = (extraRounds: string[][] | undefined, answered: string[] = []): DayRecord => ({
  ...{ day: '2026-03-10', reviews: ['k0', 'k1'], newCards: [], extraRounds },
  answered: Object.fromEntries(['k0', 'k1', ...answered].map((k) => [k, 'right' as const])),
});
const shape = (rounds: ReturnType<typeof keepGoingRounds>) =>
  rounds.map(({ stages, cards, done, total, complete }) => ({
    ...{
      stages: stages.map(({ game, intro }) => ({ game, intro })),
      cards: cards.map((c) => c.key),
    },
    ...{ done, total, complete },
  }));
const ready = (record: DayRecord, cards: StoredCard[]): TodayState => ({
  ...{ status: 'ready', day: record, cards, streak: 1 },
});

describe('keepGoingRounds', () => {
  it('makes one new-words round per stored list, in order, with its progress', () => {
    const record = day([keys(6).slice(2), ['k6', 'k7']], ['k2']);
    expect(shape(keepGoingRounds(record, deck(8)))).toEqual([
      // M4: one new-words stage (introduced first) instead of kind 'new' and a game
      {
        stages: [{ game: 'matching', intro: true }],
        cards: ['k2', 'k3', 'k4', 'k5'],
        ...{ done: 1, total: 4, complete: false },
      },
      {
        stages: [{ game: 'choice', intro: true }],
        cards: ['k6', 'k7'],
        ...{ done: 0, total: 2, complete: false },
      },
    ]);
  });

  // D5 game as for a New words round: matching at MATCH_MIN 4, else multiple choice, or flip
  // cards when the deck has under 4 distinct backs; C5 sizes 1 and 3.
  it.each([
    [4, false, 'matching'],
    [3, false, 'choice'],
    [1, false, 'choice'],
    [1, true, 'flip'],
    [12, false, 'matching'],
  ] as const)('a list of %i (same backs: %s) plays %s', (n, sameBack, game) => {
    const list = keys(n + 2).slice(2);
    expect(keepGoingRounds(day([list]), deck(n + 4, { sameBack }))[0].stages[0].game).toBe(game);
  });

  it('drops an archived card from its round, and a round left empty', () => {
    const cards = deck(8).map((c) =>
      ['k3', 'k6', 'k7'].includes(c.key) ? { ...c, archived: true } : c,
    );
    const rounds = keepGoingRounds(day([['k2', 'k3', 'k4'], ['k6', 'k7'], ['k5']]), cards);
    expect(rounds.map((r) => r.cards.map((c) => c.key))).toEqual([['k2', 'k4'], ['k5']]);
  });

  it.each([
    ['no extraRounds', undefined],
    ['an empty list of rounds', []],
  ])('has no rounds for %s', (_, extraRounds) => {
    expect(keepGoingRounds(day(extraRounds), deck(4))).toEqual([]);
  });

  // D1 extra keys never join the queue: the day's rows and Day complete are unchanged.
  it('leaves levelRounds and roundsComplete unchanged by an unfinished extra round', () => {
    const cards = deck(6);
    const record = day([['k2', 'k3', 'k4', 'k5']]);
    expect(roundsComplete(record, cards)).toBe(true);
    expect(levelRounds(record, cards)).toEqual(levelRounds(day(undefined), cards));
  });
});

describe('extraRoundAt', () => {
  const record = day([['k2', 'k3'], ['k4']]);
  const cards = deck(5);

  it('passes the round its open words, no archived one (M13 13.7c-1)', () => {
    const open = [...cards.slice(0, 4), { ...cards[4], archived: true }];
    expect(extraRoundAt(ready(record, open), 0)?.words).toEqual(cards.slice(0, 4));
  });

  it('gives the extra round at an index with its day and the deck pool', () => {
    const found = extraRoundAt(ready(record, cards), 1);
    expect(found && { ...found, round: found.round.cards.map((c) => c.key) }).toEqual({
      day: record,
      round: ['k4'],
      words: cards, // M13 13.7c-1: the open words a swipe stage draws false meanings from
      pool: ['back k0', 'back k1', 'back k2', 'back k3', 'back k4'],
      // M11 9.1d: reverse cards' answers, by deck and meaning.
      fronts: {
        'my words\nback k0': ['k0'],
        'my words\nback k1': ['k1'],
        'my words\nback k2': ['k2'],
        'my words\nback k3': ['k3'],
        'my words\nback k4': ['k4'],
      },
    });
  });

  it.each([
    ['an index past the last round', ready(record, cards), 2],
    ['a state still loading', undefined, 0],
    ['an error state', { status: 'error', message: 'x' } as const, 0],
  ])('is undefined for %s', (_, state, index) => {
    expect(extraRoundAt(state, index)).toBeUndefined();
  });
});
