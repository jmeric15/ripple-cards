import { describe, expect, it } from 'vitest';
import { sentencePuzzle } from './unscramble';

// Review round 1, finding 1: a mark with no letter before it never deals an invisible tile.
describe('sentencePuzzle and stray marks', () => {
  it('keeps an emoji with its variation selector as placed text', () => {
    const puzzle = sentencePuzzle('I ❤️ you', 's');
    expect(puzzle.letters).toEqual(['I', 'you']);
    expect(puzzle.slots).toContainEqual({ fixed: '❤️' });
  });

  it('places a combining mark after a space as text, not as a tile', () => {
    expect(sentencePuzzle('a ́b c', 's').letters).toEqual(['a', 'b', 'c']);
  });
});
