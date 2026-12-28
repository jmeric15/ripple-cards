import { describe, expect, it } from 'vitest';

// M12 10.4: the README on Words that keep slipping and Practise weak words' order.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8').replace(/\s+/g, ' ');

describe('README: Words that keep slipping', () => {
  // LT2a: Practise weak words went; a level's Practise › puts them first.
  it("says what a slip is, what takes a word off, and that a level's Practise puts them first", () => {
    for (const words of [
      "missed twice or more since their first answer and haven't learnt since",
      'a gap of 21 days or more takes a word off',
      "A level's **Practise ›** puts them first among its words",
      "leaves out paused decks' words",
      'hardest first (the words that keep slipping, then the least stable)',
    ])
      expect(readme).toContain(words);
  });
});
