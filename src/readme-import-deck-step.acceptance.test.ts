import { describe, expect, it } from 'vitest';

// Acceptance, plan step 4: "README Import paragraph: the deck step, the suggestion rule (at least
// half the words, else the file's name), the Move button.
// docs/iphone-checklist.md: deck step at 320 pt (field, deck buttons wrap), VoiceOver labels, dark
// mode."
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\s+/g, ' ');
const readme = read('../README.md');
const importParagraph = readme.slice(
  readme.indexOf('**Import cards** (from Today)'),
  readme.indexOf('**Paste a list**'),
);
const checklist = read('../docs/iphone-checklist.md');
const importSection = checklist.slice(checklist.indexOf('## Import'));

describe('README Import (plan step 4)', () => {
  it('describes the deck step and the Move button', () => {
    expect(importParagraph).toContain('Add to a deck');
    expect(importParagraph).toContain('**Move them into');
  });

  // Gate 0 Q2 "a new deck named after the file"; m10 plan F3 "at least half"
  it('suggests the deck at least half the words are in, else one named after the file', () => {
    expect(importParagraph).toMatch(/at least half/);
    expect(importParagraph).not.toMatch(/if there is one/); // 8.1b's interim rule (N6) is gone
  });
});

describe('iPhone checklist (plan step 4)', () => {
  it('checks the deck step at 320 pt, with VoiceOver, in dark mode', () => {
    const items = importSection
      .split('- [ ]')
      .filter((item) => /Add to a deck|deck step/.test(item));
    expect(items.some((item) => /320/.test(item))).toBe(true);
    expect(items.some((item) => /VoiceOver/.test(item))).toBe(true);
    expect(items.some((item) => /dark/.test(item))).toBe(true);
  });
});

// 8.1c-2 (R3-5): split from 8.1c's README pins.
describe('README Starter decks (8.1c-2)', () => {
  it('says starter decks go into their own deck', () => {
    const starterParagraph = readme.slice(readme.indexOf('**Starter decks**'));
    expect(starterParagraph.slice(0, 600)).toMatch(/(its|their) own deck/);
  });
});
