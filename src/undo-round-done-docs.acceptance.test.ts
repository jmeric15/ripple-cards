import { describe, expect, it } from 'vitest';

// Acceptance, plan step 2 (docs): README's Undo paragraph and the iPhone checklist.
// request.md:91 (Gate 1) "Next question + Round done — Choice, typing and flip answers, until the
// next answer or leaving the round". Where it's written is plan step 2's.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const checklist = readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8');
/** The paragraph on a round's Undo (Word list's archive **Undo** is another one). */
const undoParagraph = flat(
  readme.split(/\n\s*\n/).find((p) => /\*\*Undo\*\*/.test(p) && /round/.test(p)) ?? '',
);

describe('docs for Undo on Round done (plan step 2)', () => {
  // request.md:91 "Round done"; plan step 2 "and on Round done, under Back to today"
  it("README's Undo paragraph says it is on Round done too, under Back to today", () => {
    expect(undoParagraph).toContain('Round done');
    expect(undoParagraph).toContain('Back to today');
  });

  // request.md:91; plan step 2 "Undo on Round done brings back the last card"
  it('the iPhone checklist has a check for Undo on Round done', () => {
    const items = checklist.split(/\n(?=- \[)/).map(flat);
    expect(items.some((i) => /\bUndo\b/.test(i) && i.includes('Round done'))).toBe(true);
  });
});
