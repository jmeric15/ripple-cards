import { describe, expect, it } from 'vitest';

// Acceptance, plan step 2 (docs). request.md:83 "an unopened day with nothing due or new counts
// as done, judged day by day"; plan.md:31-32 README:175 adds that each such day is judged on its
// own, plus an iPhone checklist line.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const checklist = readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8');
const streakParagraph = () =>
  flat(readme.split(/\n\s*\n/).find((p) => /streak pill/.test(p)) ?? '');
const judgedAlone = /day by day|on its own|one by one|each (such )?day/i;

describe('README: gap days (plan step 2)', () => {
  it('keeps the rule that an unopened day counts only if nothing was due or new', () => {
    expect(streakParagraph()).toMatch(/didn't open.*nothing was due or new/);
  });

  it('says each unopened day is judged on its own', () => {
    expect(streakParagraph()).toMatch(judgedAlone);
  });
});

describe('iPhone checklist: gap days (plan step 2)', () => {
  it('has a streak check for days the app was not opened', () => {
    const items = checklist.split(/\n(?=- \[)/).map(flat);
    const hit = items.some((i) => /streak/i.test(i) && /(not|n't) open/i.test(i));
    expect(hit).toBe(true);
  });
});
