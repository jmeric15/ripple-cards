import { describe, expect, it } from 'vitest';

// Acceptance, plan.md step 3 (docs): "README Stats + Today, iPhone checklist"; D1 known mismatches
// "written in README"; D5 "the C7 wording difference … is kept and said in README".
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const readme = flat(readFileSync(new URL('../README.md', import.meta.url), 'utf8'));
const checklist = flat(
  readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8'),
);
/** The README paragraph that starts with **Stats**. */
const statsParagraph = () =>
  readFileSync(new URL('../README.md', import.meta.url), 'utf8')
    .split(/\n\s*\n/)
    .map(flat)
    .filter((p) => p.startsWith('**Stats**'))
    .join(' ');
/** From the first "Words learnt" in `text` on, so wording already there can't pass. */
const fromCard = (text: string) => {
  const at = text.indexOf('Words learnt');
  return at < 0 ? '' : text.slice(at);
};

describe('README: Words learnt (plan step 3)', () => {
  it.each([
    // D3 card title
    ['names the Words learnt card', /Words learnt/],
    // request.md "at the end of each of the last 30 days"
    ['says it covers the last 30 days', /30 days/],
    // C7 "learnt = ≥ 21 days"
    ['says learnt means a gap of 21 days or more', /21 days/],
  ])('Stats paragraph %s', (_, pattern) => {
    expect(fromCard(statsParagraph())).toMatch(pattern);
  });

  // request.md "Day complete adds "N new words learnt today""; M7 T1.4 says "met" on Today.
  it('Today describes the "N new words met today" line', () => {
    expect(readme).toMatch(/new words? met today/);
  });

  // D1 known mismatches: a card re-keyed by an import, a log restored from a v1 backup, clock skew
  it('names the known mismatches with the Mature tile, after the card', () => {
    const after = fromCard(readme).split(' ## ')[0];
    expect(after).toMatch(/re-?key/i);
    expect(after).toMatch(/backup/i);
    expect(after).toMatch(/clock/i);
  });
});

describe('iPhone checklist (plan step 3)', () => {
  it('checks the Words learnt chart and the Day complete line', () => {
    expect(checklist).toMatch(/Words learnt/);
    expect(checklist).toMatch(/new words? met today/);
  });
});
