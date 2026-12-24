import { describe, expect, it } from 'vitest';
import { decls, parse } from '../design/testReading';
import { reviewGame } from '../schedule/stage';
import type { DayRecord, StoredCard } from '../storage/db';
import { stylesheets } from './fixtures';
import { GAME_NAMES, GAME_SHORT_NAMES, todayRounds } from './rounds';

// Acceptance, plan step 2 (stored game, stage, names, CSS). request.md roadmap M9 table: "4 |
// Recall | 7–21 days | Hint typing", "5 | Master | 21+ days | typing with no hint"; Gate 0 Q4
// "Typing with a hint shares Typing's purple and keyboard icon". Plan step 2: hint is its own
// stage "between choice and typing", GAME_NAMES "Typing with a hint", GAME_SHORT_NAMES "Hint",
// SECONDS 12 a card.
const DAY = 86_400_000;
const AT = Date.UTC(2026, 11, 1);
const card = (key: string): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
});
const scheduled = (gapDays: number) => ({
  ...{ due: AT + gapDays * DAY, lastReview: AT, stability: 3, difficulty: 5, reps: 1, lapses: 0 },
});
const DECK = ['a', 'b', 'c', 'd', 'e'].map(card);
const day = (fields: Partial<DayRecord>): DayRecord => ({
  ...{ day: '2026-12-24', reviews: ['a', 'b', 'c', 'd'], newCards: [], answered: {} },
  ...fields,
});

describe('reviewGame by level (plan step 2; roadmap M9 table)', () => {
  it.each([
    [7, 'hint'], // Recall starts at 7 days
    [20, 'hint'], // still Recall under 21
    [21, 'typing'], // Master: typing with no hint
  ])('a %s-day gap plays %s', (gap, game) => {
    expect(reviewGame({ schedule: scheduled(gap) })).toBe(game);
  });
});

describe('the hint stage (plan step 2)', () => {
  it('is named "Typing with a hint", short "Hint"', () => {
    expect([GAME_NAMES.hint, GAME_SHORT_NAMES.hint]).toEqual(['Typing with a hint', 'Hint']);
  });

  it('plays between choice and typing, then new words', () => {
    const games = { a: 'typing', b: 'hint', c: 'choice', d: 'hint' } as const;
    const [round] = todayRounds(day({ games }), DECK);
    const order = round.stages.map((s) => [s.game, s.cards.map((c) => c.key).sort()]);
    expect(order).toEqual([
      ['choice', ['c']],
      ['hint', ['b', 'd']],
      ['typing', ['a']],
    ]);
  });

  // plan step 2 "SECONDS 12 a card"
  it('guesses 12 seconds a card', () => {
    const [round] = todayRounds(
      day({ reviews: ['a', 'b'], games: { a: 'hint', b: 'hint' } }),
      DECK,
    );
    expect(round.estimate).toBe(24);
  });
});

describe('hint stage colour (plan step 2; Gate 0 Q4 "shares Typing\'s purple")', () => {
  const rules = parse(stylesheets());
  it.each(['.round-progress__fill--hint', '.round-row__node--hint .round-row__disc'])(
    '%s takes --color-game-typing',
    (selector) => {
      const background = decls(rules, (s) => s === selector).filter(([p]) => p === 'background');
      expect(background.map(([, v]) => v)).toContain('var(--color-game-typing)');
    },
  );
});
