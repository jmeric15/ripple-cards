import { describe, expect, it } from 'vitest';

// Acceptance, plan step 4 (plan.md:25-26) and "After plan round 1" C1 (plan.md:34).
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const readme = flat(readFileSync(new URL('../README.md', import.meta.url), 'utf8'));
const checklist = readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8');
const section = (doc: string, heading: string) =>
  flat(doc.split(/^## /m).find((s) => s.startsWith(heading)) ?? '');

describe('README rounds section (plan.md:25, 34)', () => {
  // plan.md:25 '"rounds of up to 8 cards" → the setting'
  it('no longer fixes rounds at 8 cards', () => {
    expect(readme).not.toMatch(/rounds of up to 8 cards/);
  });

  // plan.md:34 "rounds of up to the setting"; the row is "Cards per round" (plan.md:21)
  it('says rounds are cut at the Cards per round setting', () => {
    expect(readme).toMatch(/Cards per round/);
    const learningPath = readme.slice(readme.indexOf('learning path'));
    expect(learningPath.slice(0, 600)).toMatch(/Cards per round|round size/i);
  });

  // plan.md:34 "new-word rounds keep at least 4 words for matching, so at small sizes they can run
  // up to 7"
  it('says new-word rounds keep at least 4 words and can run up to 7', () => {
    expect(readme).toMatch(/at least 4\b[^.]*\b7\b|\bup to 7\b[^.]*at least 4/);
  });
});

describe('iPhone checklist (plan.md:25-26, 34)', () => {
  // plan.md:25-26 "Settings: the stepper"
  it('the Settings section checks the Cards per round stepper', () => {
    expect(section(checklist, 'Settings')).toMatch(/Cards per round/);
  });

  // plan.md:26 "Today regroups after a change"
  it('checks that Today regroups after a change', () => {
    // line 47 already says rows "may regroup" after the M3 update, so the check must name the setting
    const items = flat(checklist).split('- [ ]');
    expect(items.some((i) => /regroup/i.test(i) && /Cards per round|round size/i.test(i))).toBe(
      true,
    );
  });

  // plan.md:34 "Checklist: at size 5 with 6 new words, one New words row of 6"
  it('checks one New words row of 6 at size 5', () => {
    const text = flat(checklist);
    expect(text).toMatch(/\b6 new words\b/i);
    expect(text).toMatch(/\b(one|a single) New words row\b/i);
  });
});
