import { describe, expect, it } from 'vitest';

// M12 10.1a: the README on the Speed round.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8').replace(/\s+/g, ' ');

describe('README: Speed round', () => {
  it('says who gets it, how it plays, and that nothing is saved', () => {
    for (const words of [
      "Once you know at least 4 words (words you've answered right at least once) with 2 meanings",
      '**Speed round: true or false, 60 seconds**',
      'never one that is also right',
      'a double tap counts once',
      "The minute is the game, so it doesn't pause",
      'Like Practise, nothing is saved',
      'swipe the card right for True or left for False',
      'a short drag springs back and answers nothing',
      'with Reduce Motion on the card still follows your finger, but without the tilt',
    ])
      expect(readme).toContain(words);
  });
});
