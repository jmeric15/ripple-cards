import { describe, expect, it } from 'vitest';

// Acceptance, plan.md step 2 (docs): "README Today (Continue, kept re-asks for the day, dropped
// when row complete) and the More new words line at README.md:117 ('its Start picks it up again'
// → Continue), iPhone checklist." request.md "Agreed": rows say "Continue" with "N of M left"
// when part-done; re-asks pending at exit are kept for the day (in memory).
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const section = (doc: string, heading: string) =>
  flat(doc.split(/^## /m).find((s) => s.startsWith(heading)) ?? '');
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const checklist = readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8');
const today = () => section(readme, 'Today');
/** The sentences of the Today section that mention Continue. */
const aboutContinue = () =>
  today()
    .split(/(?<=\.) /)
    .filter((s) => /Continue/.test(s))
    .join(' ');

describe('README Today section: resuming a round (plan step 2)', () => {
  it.each([
    // D1 the row's button; request.md "rows say 'Continue'"
    ['names the Continue button', /Continue/],
    // D1 / request.md "N of M left"
    ['says the row shows what is left of the round', /\bof\b[^.]*\bleft\b/],
    // request.md "re-asks pending at exit are kept for the day ... so Continue asks them"
    ['says missed cards still to be asked are kept and asked', /miss/i],
    ['says they are kept for the day only', /\b(today|the day|that day)\b/i],
  ])('%s', (_, pattern) => {
    expect(aboutContinue()).toMatch(pattern);
  });

  // D5 "stated as a limitation ... in the README": a complete row drops its kept re-asks
  it('says a round with every card answered drops its re-asks', () => {
    expect(today()).toMatch(
      /(answered|finished|complete|done)[^.]*(dropp|forgott|not asked|aren't asked|lost)|(dropp|forgott|not asked|aren't asked|lost)[^.]*(answered|finished|complete|done)/i,
    );
  });

  // plan step 2 "the More new words line at README.md:117 ('its Start picks it up again' →
  // Continue)"
  it('no longer says a More new words row is picked up again with Start', () => {
    expect(today()).not.toMatch(/its Start picks it up again/);
    expect(today()).toMatch(/More new words[^.]*Continue/);
  });
});

describe('iPhone checklist: Continue (plan step 2)', () => {
  // plan step 2 "iPhone checklist"; D1 the aria-label VoiceOver reads
  it('checks a part-done row and its Continue button', () => {
    expect(flat(checklist)).toMatch(/Continue (extra )?round|\bof \d+ left|N of M left/);
  });
});
