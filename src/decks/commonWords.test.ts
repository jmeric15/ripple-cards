import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { COMMON_RUSSIAN, nextCommonWords } from './commonWords';

const word = (front: string): StoredCard => ({
  ...{ key: `id:${front}`, front, back: 'x', tags: [], archived: false, createdAt: 1 },
});
// Every list word but делать is had, so the result is [делать] or nothing.
const others = COMMON_RUSSIAN.filter(([f]) => f !== 'делать').map(([f]) => word(f));
const left = (front: string) => nextCommonWords([...others, word(front)]).map(([f]) => f);

describe('nextCommonWords: a front written as alternatives', () => {
  // A learner's own card often holds an aspect pair or a note: each word in it is had.
  it.each(['делать / сделать', 'делать, сделать', 'делать (impf)'])('%s holds делать', (front) => {
    expect(left(front)).toEqual([]);
  });

  it('a phrase with no separator does not hold its words', () => {
    expect(left('делать дело')).toEqual(['делать']);
  });
});
