import { describe, expect, it } from 'vitest';

// Acceptance, plan step 5 (docs): "README game list (a Typing with a hint bullet), level text
// "(7 days or more: the words reviewed by typing with a hint)", Today staged-rounds line;
// docs/iphone-checklist.md: M9 items (hint line at 320 pt, VoiceOver label, dark mode) plus
// 7.2's: restore a backup saved before M9 on the phone and Today plays as before."
// request.md Gate 0 Q2 (first letter of each word, a dash per letter); roadmap M9 "hint typing
// count[s] as known but hard".
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const readme = flat(readFileSync(new URL('../README.md', import.meta.url), 'utf8'));
const checklist = readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8');
const items = checklist
  .split(/^- /m)
  .slice(1)
  .map((item) => flat(item));

describe('README (plan step 5)', () => {
  it('has a Typing with a hint game bullet: first letters shown, known but hard', () => {
    const bullet = readme.split(' - ').find((b) => b.startsWith('**Typing with a hint**')) ?? '';
    expect(bullet).toMatch(/first letter/i);
    expect(bullet).toMatch(/known but hard/);
  });

  it('says Recall words are reviewed by typing with a hint', () => {
    const recall = readme.slice(readme.indexOf('**Recall**'), readme.indexOf('**Master**'));
    expect(recall).toContain('(7 days or more: the words reviewed by typing with a hint)');
  });

  it('names the hint stage in the staged-rounds line', () => {
    const staged = readme.slice(readme.indexOf('Inside a round each game is a stage'));
    expect(staged.slice(0, 200)).toMatch(/typing with a hint/i);
  });
});

describe('iPhone checklist (plan step 5)', () => {
  it.each([
    ['the hint line at 320 pt', /hint line/i, /320/],
    ['the VoiceOver hint label', /hint/i, /VoiceOver.*letters, starts with/],
    ['the hint line in dark mode', /hint line/i, /dark/i],
    ['a backup from before M9 restores', /backup/i, /before M9/],
  ])('has an unticked item for %s', (_, a, b) => {
    expect(items.some((item) => /^\[ \]/.test(item) && a.test(item) && b.test(item))).toBe(true);
  });
});
