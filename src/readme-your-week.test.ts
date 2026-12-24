import { describe, expect, it } from 'vitest';

// M12 10.3: the README on Stats' Your week.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8').replace(/\s+/g, ' ');

describe('README: Your week', () => {
  it('names the weeks, the three figures and what words learnt means', () => {
    for (const words of [
      '**Stats** (from Today) opens with **Your week**',
      'this week so far (Monday to today) and last week',
      "words with a gap of 21 days or more at the week's end that hadn't one when it began",
      'its accuracy and its best day',
      'the earliest on a tie',
      'It covers every deck',
    ])
      expect(readme).toContain(words);
  });
});
