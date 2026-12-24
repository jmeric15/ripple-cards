import { describe, expect, it } from 'vitest';
import { reverseOf } from '../cards/reverse';
import type { StoredCard } from '../storage/db';
import { playedGame } from './rounds';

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
  it('forward plays the sentence games; the reverse plays choice or hint', () => {
    const reversed = reverseOf(forward); // asks "dog", answers "perro"
    expect([playedGame('unscramble', forward), playedGame('hint', forward)]).toEqual([
      'sentence',
      'gap',
    ]);
    expect(playedGame('unscramble', reversed)).toBe('choice');
    expect(playedGame('sentence', reversed)).toBe('choice');
    expect(playedGame('hint', reversed)).toBe('hint');
    expect(playedGame('gap', reversed)).toBe('hint');
  });

  it('a reverse Build card whose answer makes no puzzle plays choice', () => {
    const reversed = reverseOf({ ...forward, front: 'a' });
    expect(playedGame('unscramble', reversed)).toBe('choice');
  });

  it.each(['choice', 'typing'] as const)('keeps %s', (game) => {
    expect(playedGame(game, reverseOf(forward))).toBe(game);
  });
});
