import { describe, expect, it } from 'vitest';

// Acceptance, plan step 3: "README: a **Decks** paragraph (where words are, the Decks button on the
// Word list, rename and its refusals). docs/iphone-checklist.md: Decks screen at 320 pt in light
// and dark, VoiceOver names each Rename button, the field doesn't zoom on focus."
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\s+/g, ' ');
const readme = read('../README.md');
const at = readme.indexOf('**Decks**');
const decksParagraph = at < 0 ? '' : readme.slice(at, at + 900);
const items = read('../docs/iphone-checklist.md')
  .split('- [ ]')
  .filter((item) => /Decks screen/.test(item));

describe('README Decks (plan step 3)', () => {
  it('has a Decks paragraph naming the Word list button and Rename', () => {
    expect(decksParagraph).not.toBe('');
    expect(decksParagraph).toContain('Word list');
    expect(decksParagraph).toMatch(/\*\*Rename\*\*/);
  });

  // m10 plan F5 "A deck called X already exists"; "a case-only rename is allowed"
  it('says a rename onto another deck is refused and a case-only one is allowed', () => {
    expect(decksParagraph).toMatch(/already exists/);
    expect(decksParagraph).toMatch(/case/i);
  });
});

describe('iPhone checklist (plan step 3)', () => {
  it('checks the Decks screen at 320 pt in light and dark', () => {
    expect(items.some((item) => /320/.test(item) && /dark/.test(item))).toBe(true);
  });

  it('checks VoiceOver names each Rename button, and the field does not zoom', () => {
    expect(items.some((item) => /VoiceOver/.test(item) && /Rename/.test(item))).toBe(true);
    expect(items.some((item) => /zoom/.test(item))).toBe(true);
  });
});
