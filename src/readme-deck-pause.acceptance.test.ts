import { describe, expect, it } from 'vitest';

// Acceptance, plan step 4: "README (Decks paragraph: pause, Study only, Study all, what a pause
// does to today and the streak, a restore keeps this phone's paused decks) and
// docs/iphone-checklist.md (switch at 320 pt, VoiceOver reads 'Pause Spanish, switch, off', Today
// line opens Decks, dark mode)."
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\s+/g, ' ');
const readme = read('../README.md');
const from = readme.indexOf('**Decks**');
const decks = from < 0 ? '' : readme.slice(from, readme.indexOf('**Starter decks**', from));
const items = read('../docs/iphone-checklist.md')
  .split('- [ ]')
  .filter((item) => /Pause|paused/.test(item));

describe('README Decks paragraph on pausing (plan step 4)', () => {
  it('names the controls, says what a pause does to today and the streak, and the restore', () => {
    for (const words of ['Pause', 'Study only this deck', 'Study all decks', 'streak'])
      expect(decks).toContain(words);
    expect(decks).toMatch(/today/i);
    expect(decks).toMatch(/restore/i);
  });
});

describe('iPhone checklist for pausing (plan step 4)', () => {
  it('checks the switch at 320 pt in dark mode, VoiceOver, and the Today line', () => {
    expect(items.some((item) => /320/.test(item) && /dark/.test(item))).toBe(true);
    expect(items.some((item) => item.includes('Pause Spanish, switch, off'))).toBe(true);
    expect(
      items.some((item) => /Today/.test(item) && /opens/.test(item) && /Decks/.test(item)),
    ).toBe(true);
  });
});
