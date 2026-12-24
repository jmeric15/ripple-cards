import { describe, expect, it } from 'vitest';
import { reverseOf } from '../cards/reverse';
import type { StoredCard } from '../storage/db';
import { playedGame } from './rounds';

// M13 13.5: playedGame takes the day (a Recall card's choice is seeded by day and card).
// M13 13.6b: playedGame also takes the deck's words; `{}`: none, so no Pick the word.
const PLAY_DAY = '2026-12-24';

// M11 plan D5: Fill the gap and Sentence builder use the example, which is in the word's language.
const forward: StoredCard = {
  key: 'front:perro',
  front: 'perro',
  back: 'dog',
  example: 'El perro come mucho.',
  tags: [],
  archived: false,
  createdAt: 1,
};

describe('playedGame for a back-to-front card', () => {
  // M13 13.4 (D10): a reverse Build card plays choice, as Spell the word would deal the forward word.
  // M13 13.5: the sentence games are both Recall's; the forward card's example suits both, so it
  // plays the day's pick of the two; the reverse plays the hint for either.
  it('forward plays the sentence games; the reverse plays choice or hint', () => {
    const reversed = reverseOf(forward); // asks "dog", answers "perro"
    expect(playedGame('unscramble', forward, PLAY_DAY, {})).toBe('unscramble');
    expect(['gap', 'sentence']).toContain(playedGame('hint', forward, PLAY_DAY, {}));
    expect(playedGame('unscramble', reversed, PLAY_DAY, {})).toBe('choice');
    expect(playedGame('sentence', reversed, PLAY_DAY, {})).toBe('hint');
    expect(playedGame('hint', reversed, PLAY_DAY, {})).toBe('hint');
    expect(playedGame('gap', reversed, PLAY_DAY, {})).toBe('hint');
  });

  it('a reverse Build card whose answer makes no puzzle plays choice', () => {
    const reversed = reverseOf({ ...forward, front: 'a' });
    expect(playedGame('unscramble', reversed, PLAY_DAY, {})).toBe('choice');
  });

  it.each(['choice', 'typing'] as const)('keeps %s', (game) => {
    expect(playedGame(game, reverseOf(forward), PLAY_DAY, {})).toBe(game);
  });
});
