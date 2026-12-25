import { describe, expect, it } from 'vitest';
import { decls, parse } from '../design/testReading';
import type { DayRecord, StoredCard } from '../storage/db';
import { stylesheets } from './fixtures';
import { GAME_NAMES, GAME_SHORT_NAMES, playedGame, levelRounds } from './rounds';

// M13 13.5: playedGame takes the day (a Recall card's choice is seeded by day and card).
// M13 13.6b: playedGame also takes the deck's words; `{}`: none, so no Pick the word.
const PLAY_DAY = '2026-12-24';

// Acceptance, plan step 2 (Game/stage plumbing). request.md:39 "Fill the gap at Recall (instead of
// the hint). Other cards keep their usual game"; :63 "REVIEW_STAGES gains `gap` after `hint` as its
// own played stage". Plan: names "Fill the gap"/"Gap", SECONDS gap 15, F1 playedGame both ways,
// F2 deals by stored game, CSS shares typing's colour.
const card = (key: string, example?: string): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, example, tags: [], archived: false, createdAt: 1 },
});
// M13 13.5: 10 words, so the example suits Fill the gap only (Sentence builder takes 2–8 words and
// would share a Recall card that suits both).
const fits = (key: string) => card(key, `Veo ${key} hoy en la casa de mi buen amigo.`);
const day = (fields: Partial<DayRecord>): DayRecord => ({
  ...{ day: '2026-12-24', reviews: ['a', 'b', 'c', 'd'], newCards: [], answered: {} },
  ...fields,
});

describe('the gap game (plan step 2)', () => {
  it('is named "Fill the gap", short "Gap"', () => {
    expect([GAME_NAMES.gap, GAME_SHORT_NAMES.gap]).toEqual(['Fill the gap', 'Gap']);
  });

  // plan v2 F1: per question, so an example edited mid-round changes the game either way
  it('plays for a hint card whose example fits, and back to hint when it no longer does', () => {
    expect(playedGame('hint', fits('gato'), PLAY_DAY, {})).toBe('gap');
    // M13 13.5: a one-word example, as two words would now suit Sentence builder.
    expect(playedGame('hint', card('gato', 'Perro.'), PLAY_DAY, {})).toBe('hint');
    expect(playedGame('gap', card('gato', 'Perro.'), PLAY_DAY, {})).toBe('hint');
    expect(playedGame('typing', fits('gato'), PLAY_DAY, {})).toBe('typing'); // Master keeps plain typing
  });

  it('is its own stage after hint, before typing', () => {
    const deck = [card('a'), fits('b'), card('c'), card('d')];
    const games = { a: 'typing', b: 'hint', c: 'choice', d: 'hint' } as const;
    const [round] = levelRounds(day({ games }), deck);
    expect(round.stages.map((s) => [s.game, s.cards.map((c) => c.key)])).toEqual([
      ['choice', ['c']],
      ['hint', ['d']],
      ['gap', ['b']],
      ['typing', ['a']],
    ]);
  });

  it('guesses 15 seconds a card', () => {
    const reviews = ['a', 'b'];
    const [round] = levelRounds(
      day({ reviews, games: { a: 'hint', b: 'hint' } }),
      reviews.map(fits),
    );
    expect(round.estimate).toBe(30);
  });

  // plan v2 F2: a card's round comes from its stored game, so an example edit never moves it
  it('keeps every card in the same round whether or not its example fits', () => {
    const keys = Array.from({ length: 20 }, (_, i) => `k${i}`);
    // 14.3a-1: Recall (even keys) and Master (odd) halves make two rounds.
    const stored = day({
      reviews: keys,
      games: Object.fromEntries(keys.map((k, i) => [k, i % 2 ? 'typing' : 'hint'])),
    });
    const sets = (deck: StoredCard[]) =>
      levelRounds(stored, deck).map((r) => r.cards.map((c) => c.key).sort());
    // Every other Recall card has an example holding its word, so its round has both kinds.
    const mixed = keys.map((k, i) => (i % 4 < 2 ? fits(k) : card(k)));
    const rounds = levelRounds(stored, mixed);
    expect(rounds).toHaveLength(2);
    expect(rounds[0].stages.map((s) => s.game)).toEqual(['hint', 'gap']);
    expect(sets(mixed)).toEqual(sets(keys.map((k) => card(k))));
  });
});

describe('gap stage colour (plan step 2: shares the hint/typing colour)', () => {
  const rules = parse(stylesheets());
  it.each(['.round-progress__fill--gap', '.round-row__node--gap .round-row__disc'])(
    '%s takes --color-game-typing',
    (selector) => {
      const background = decls(rules, (s) => s === selector).filter(([p]) => p === 'background');
      expect(background.map(([, v]) => v)).toContain('var(--color-game-typing)');
    },
  );
});
