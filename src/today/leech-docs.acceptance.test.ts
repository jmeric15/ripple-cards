import { describe, expect, it } from 'vitest';

// Acceptance, plan step 3 (docs). request.md:57-58 "A word missed 6 or more times gets a nudge to
// rewrite it or add a hint, linking to the edit form"; request.md:104 the nudge's words. Where it's
// written (README after the Edit word paragraph; an iPhone checklist line) is plan step 3's.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const readme = flat(readFileSync(new URL('../../README.md', import.meta.url), 'utf8'));
const checklist = flat(
  readFileSync(new URL('../../docs/iphone-checklist.md', import.meta.url), 'utf8'),
);
// From the Edit word paragraph up to the next one on its own topic (Undo, at base).
const editAt = readme.indexOf('**Edit word** sits under Next');
const section = readme.slice(editAt, readme.indexOf('**Undo** sits', editAt));

describe('docs for leech help (plan step 3)', () => {
  it('the README, after Edit word, says a word missed 6 or more times gets a nudge to rewrite it or add a hint', () => {
    expect(editAt).toBeGreaterThanOrEqual(0);
    expect(section).toMatch(/\b(6|six) or more times\b/i);
    expect(section).toMatch(/rewrite/i);
    expect(section).toMatch(/hint/i);
  });

  it('the iPhone checklist has a Milestone 8 check for the nudge at 320 pt', () => {
    const nudge = /nudge|keep missing|rewrite or a hint/i;
    const lines = checklist.split('- [ ]').filter((l) => l.includes('Milestone 8'));
    expect(lines.some((l) => nudge.test(l) && l.includes('320 pt'))).toBe(true);
  });
});
