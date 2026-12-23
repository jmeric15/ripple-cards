import { describe, expect, it } from 'vitest';

// Acceptance, plan Step 3 (docs). request.md:48 "One missed day in any 7 doesn't break the
// streak"; request.md:83 "One miss in any 7 days is forgiven and adds 0". The README rule stays in
// the "streak pill" paragraph (as gap-days-docs.acceptance finds it), plus an iPhone checklist line.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const checklist = readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8');
const streakParagraph = () =>
  flat(readme.split(/\n\s*\n/).find((p) => /streak pill/.test(p)) ?? '');

describe('README: the streak freeze (plan Step 3)', () => {
  it("says one missed day in any 7 doesn't break the streak", () => {
    expect(streakParagraph()).toMatch(/one missed day in any (7|seven)/i);
  });

  it('says a forgiven day adds nothing', () => {
    expect(streakParagraph()).toMatch(/forgiven/i);
    expect(streakParagraph()).toMatch(/adds (nothing|0)|doesn't add|does not add/i);
  });

  it('says two missed days in a row end it', () => {
    expect(streakParagraph()).toMatch(/two missed days in a row/i);
  });
});

describe('iPhone checklist: the streak freeze (plan Step 3)', () => {
  it('has a streak check for a forgiven missed day', () => {
    const items = checklist.split(/\n(?=- \[)/).map(flat);
    expect(items.some((i) => /streak/i.test(i) && /forgiven/i.test(i))).toBe(true);
  });
});
