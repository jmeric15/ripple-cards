import { describe, expect, it } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { levelRounds } from './rounds';

// Acceptance, plan step 3 (rounds.ts levelRounds reads only dayGames). Plan: "stages per review
// game in ladder order — choice (flip under 4 backs, as now), unscramble, hint, typing — then new
// words"; "In this PR a stored `hint` plays as typing and a stored `unscramble` as choice";
// "a review with no entry plays choice"; "an empty list → all choice". Five distinct backs, so
// choice plays as choice (not flip). M13 13.4: fronts of several letters, as Spell the word deals
// the front (a one-letter front plays choice).
// M13 13.7c-2: every back holds the meaning "shared", so no word has a false meaning (no Swipe)
// nor another word to offer (no Pick the word): these tests pin the stored games, not the Recognise game.
const card = (key: string): StoredCard => ({
  ...{ key, front: `front ${key}`, back: `back ${key}; shared`, tags: [] },
  ...{ archived: false, createdAt: 1 },
});
const DECK = ['a', 'b', 'c', 'd', 'e'].map(card);
const day = (fields: Partial<DayRecord>): DayRecord => ({
  ...{ day: '2026-12-24', reviews: ['a', 'b', 'c', 'd'], newCards: [], answered: {} },
  ...fields,
});
/** [key, game] for each card of today's one round, in play order. */
const played = (d: DayRecord) => {
  const rounds = levelRounds(d, DECK);
  expect(rounds).toHaveLength(1);
  return rounds[0].stages.flatMap((s) => s.cards.map((c) => [c.key, s.game]));
};
const gameOf = (d: DayRecord) => Object.fromEntries(played(d));

describe('rounds from the day games (plan step 3)', () => {
  // M9 7.3: hint plays its own stage; 7.4: so does unscramble, between choice and hint.
  it('each game plays its own stage: choice, unscramble, hint, then typing', () => {
    const d = day({ games: { a: 'typing', b: 'choice', c: 'hint', d: 'unscramble' } });
    expect(gameOf(d)).toEqual({ a: 'typing', b: 'choice', c: 'hint', d: 'unscramble' });
    expect(played(d).map(([key]) => key)).toEqual(['b', 'd', 'c', 'a']);
  });

  const ALL_CHOICE: Record<string, string> = { a: 'choice', b: 'choice', c: 'choice', d: 'choice' };
  it.each([
    [
      'stored games win over a typing list beside them',
      { games: ALL_CHOICE, typing: ['a'] },
      ALL_CHOICE,
    ],
    [
      'a review with no entry in games plays choice',
      { games: { a: 'typing' } },
      { ...ALL_CHOICE, a: 'typing' },
    ],
    [
      'a legacy typing list plays its keys typing',
      { typing: ['c'] },
      { ...ALL_CHOICE, c: 'typing' },
    ],
    ['an empty legacy typing list plays all choice', { typing: [] }, ALL_CHOICE],
  ] as [string, Partial<DayRecord>, object][])('%s', (_, fields, want) => {
    expect(gameOf(day(fields))).toEqual(want);
  });
});
