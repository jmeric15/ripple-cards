import { describe, expect, it } from 'vitest';
import { decls, parse } from '../design/testReading';
import { reviewGame } from '../schedule/stage';
import type { DayRecord, StoredCard } from '../storage/db';
import { stylesheets } from './fixtures';
import { GAME_NAMES, GAME_SHORT_NAMES, todayRounds } from './rounds';

// Acceptance, plan steps 1 and 2 (stored game, stage, names, CSS). request.md roadmap M9 table
// "3 | Build | 3–7 days | Unscramble"; Gate 0 Q1 "An answer with alternatives ("dog, hound")
// unscrambles only its first one ("dog"). Answers over 20 letters play multiple choice instead";
// Q4 "Magenta unscramble". Plan step 1: a stored unscramble whose back doesn't suit ("one repeated
// letter") plays multiple choice; step 2: REVIEW_STAGES choice, unscramble, hint, typing; names
// "Unscramble"; SECONDS 12.
const DAY = 86_400_000;
const AT = Date.UTC(2026, 11, 1);
// M13 13.4: Spell the word deals the front, so the fronts carry the puzzles (were the backs).
const card = (key: string, front = `front ${key}`): StoredCard => ({
  ...{ key, front, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
});
const scheduled = (gapDays: number) => ({
  ...{ due: AT + gapDays * DAY, lastReview: AT, stability: 3, difficulty: 5, reps: 1, lapses: 0 },
});
const DECK = [
  ...['a', 'b', 'c', 'd'].map((key) => card(key)),
  card('long', 'abcdefghijklmnopqrstu'), // 21 letters
  card('twenty', 'abcdefghijklmnopqrst'), // 20 letters
  card('same', 'aa'),
  card('alt', 'dog, hound'),
  card('phrase', 'to go'),
];
const day = (fields: Partial<DayRecord>): DayRecord => ({
  ...{ day: '2026-12-24', reviews: ['a', 'b', 'c', 'd'], newCards: [], answered: {} },
  ...fields,
});
const stagesOf = (d: DayRecord) => {
  const [round] = todayRounds(d, DECK);
  return round.stages.map((s) => [s.game, s.cards.map((c) => c.key).sort()]);
};

describe('reviewGame by level (plan step 1; roadmap "Build | 3–7 days | Unscramble")', () => {
  it.each([
    [2.99, 'choice'], // still Recognise
    [3, 'unscramble'], // Build starts at 3 days
    [6.99, 'unscramble'], // still Build under 7
    [7, 'hint'], // Recall
  ])('a %s-day gap plays %s', (gap, game) => {
    expect(reviewGame({ schedule: scheduled(gap) })).toBe(game);
  });
});

describe('the unscramble stage (plan step 2)', () => {
  // M13 13.4: shown as Spell the word, short Spell (the id stays unscramble).
  it('is named "Spell the word", short "Spell"', () => {
    expect([GAME_NAMES.unscramble, GAME_SHORT_NAMES.unscramble]).toEqual([
      'Spell the word',
      'Spell',
    ]);
  });

  it('plays between choice and hint: choice, unscramble, hint, typing', () => {
    const games = { a: 'typing', b: 'hint', c: 'choice', d: 'unscramble' } as const;
    expect(stagesOf(day({ games }))).toEqual([
      ['choice', ['c']],
      ['unscramble', ['d']],
      ['hint', ['b']],
      ['typing', ['a']],
    ]);
  });

  // Gate 0 Q1: over 20 letters → choice; alternatives use the first; word breaks are placed.
  it('a stored unscramble plays choice only when its front does not suit', () => {
    const keys = ['long', 'same', 'twenty', 'alt', 'phrase'];
    const games = Object.fromEntries(keys.map((key) => [key, 'unscramble'] as const));
    expect(stagesOf(day({ reviews: keys, games }))).toEqual([
      ['choice', ['long', 'same']],
      ['unscramble', ['alt', 'phrase', 'twenty']],
    ]);
  });

  // plan step 2 "SECONDS 12"
  it('guesses 12 seconds a card', () => {
    const [round] = todayRounds(
      day({ reviews: ['a', 'b'], games: { a: 'unscramble', b: 'unscramble' } }),
      DECK,
    );
    expect(round.estimate).toBe(24);
  });
});

describe('unscramble stage colour (plan step 2; Gate 0 Q4 magenta)', () => {
  const rules = parse(stylesheets());
  it.each(['.round-progress__fill--unscramble', '.round-row__node--unscramble .round-row__disc'])(
    '%s takes --color-game-unscramble',
    (selector) => {
      const background = decls(rules, (s) => s === selector).filter(([p]) => p === 'background');
      expect(background.map(([, v]) => v)).toContain('var(--color-game-unscramble)');
    },
  );
});
