import { describe, expect, it } from 'vitest';

// M11 9.1e: the README's Back to front paragraph and the iPhone checks for the switch.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\s+/g, ' ');
const readme = read('../README.md');
const from = readme.indexOf('**Back to front** on a deck');
const reverse = from < 0 ? '' : readme.slice(from, readme.indexOf('**Share as CSV**', from));
const items = read('../docs/iphone-checklist.md')
  .split('- [ ]')
  .filter((item) => /Back to front/.test(item));

describe('README Back to front paragraph', () => {
  it('says the cost, when cards join, what counts them, the streak and the backup', () => {
    for (const words of [
      'about doubles',
      'only once every word not yet met (in all your open decks) has come up',
      "inside the day's new words",
      'kept, and extra new words stay with words', // LT2b: Keep going went
      "first come in the next day's list",
      'switching can change the streak shown',
      'in your backups',
      "this phone's choice",
    ])
      expect(reverse).toContain(words);
  });
});

describe('iPhone checks for Back to front', () => {
  it('checks the two switches at 320 pt in dark mode and what VoiceOver reads', () => {
    expect(items.some((item) => /320/.test(item) && /dark/.test(item))).toBe(true);
    expect(
      items.some((item) => /VoiceOver reads "Back to front for Spanish, switch, off"/.test(item)),
    ).toBe(true);
  });
});
