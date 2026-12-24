import { describe, expect, it } from 'vitest';

// Acceptance, plan step 4 (README Import): "one sentence ("Not in this file" lists words of the
// deck imported into; a word already in another deck isn't changed)". m10 plan F4 "README says so".
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8').replace(/\s+/g, ' ');
const importParagraph = readme.slice(
  readme.indexOf('**Import cards** (from Today)'),
  readme.indexOf('**Paste a list**'),
);

describe('README Import (plan step 4)', () => {
  it('says the cards not in the file come from the deck imported into', () => {
    expect(importParagraph).toMatch(/deck (it's |they're |you )?imported into/);
  });

  it('says a word already in another deck is not changed', () => {
    expect(importParagraph).toMatch(/already in another deck/);
    expect(importParagraph).toMatch(/(isn't|is not|aren't|are not) changed/);
  });
});
