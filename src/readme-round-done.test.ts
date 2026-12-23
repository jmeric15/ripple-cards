import { describe, expect, it } from 'vitest';

// Acceptance, plan.md:76-77 (Step 4): "README's celebration paragraph mentions the burst from the
// ring, the glow, the streak pop and the round summary." M7 T1.5a-1: the ring and its glow left
// Today, so the burst comes from the day's card.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const paragraphs = readme.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, ' '));

describe('README (plan.md:76-77)', () => {
  it.each([
    ['the burst from the card', /\bburst[^.]*\bcard\b|\bcard\b[^.]*\bburst/i],
    [
      'the streak pop',
      /\bstreak\b[^.]*\b(pops?|ticks? up)\b|\b(pops?|ticks? up)\b[^.]*\bstreak\b/i,
    ],
  ])('the celebration paragraph mentions %s', (_, pattern) => {
    const celebration = paragraphs.filter((p) => /confetti|celebrat/i.test(p));
    expect(celebration.some((p) => pattern.test(p))).toBe(true);
  });

  // plan.md:77 "and the round summary"
  it('mentions the round summary', () => {
    expect(readme).toMatch(/\bround summary\b|\bsummary\b[^.]*\bround\b/i);
  });
});
