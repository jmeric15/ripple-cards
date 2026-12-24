import { describe, expect, it } from 'vitest';

// M12 10.2: the README on I have 5 minutes.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8').replace(/\s+/g, ' ');

describe('README: I have 5 minutes', () => {
  it('says when it shows, what it picks and that leaving early loses nothing', () => {
    for (const words of [
      'While more than 5 minutes are left, **I have 5 minutes**',
      'reviews first, the most overdue first, then new words in their order',
      'The cards are chosen when you tap',
      'leaving early loses nothing',
    ])
      expect(readme).toContain(words);
  });
});
