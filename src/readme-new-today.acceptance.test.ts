import { describe, expect, it } from 'vitest';

// Acceptance, plan.md step 4 (README Settings paragraph, docs/iphone-checklist.md Settings).
// request.md:30 "raising 'New cards per day' in Settings adds the extra new words to today
// straight away (lowering it never removes any). Today it waits until tomorrow". 15.5b: the setting
// is the Daily goal, so a raise is a longer goal and lowering is a shorter one.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const readme = flat(readFileSync(new URL('../README.md', import.meta.url), 'utf8'));
const checklist = readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8');
const section = (doc: string, heading: string) =>
  flat(doc.split(/^## /m).find((s) => s.startsWith(heading)) ?? '');

describe('README Settings paragraph (plan step 4)', () => {
  // request.md:30 "Today it waits until tomorrow" is what changes; plan.md step 4 names the sentence.
  it('no longer says a new daily count waits for the next day', () => {
    const old =
      "A new daily count applies when the next day's queue is set; today's stays as it is.";
    expect(readme.includes(old)).toBe(false);
  });

  // request.md:30 raising adds to today at once; plan.md step 4 "or as a More new words row".
  // LT2b (U2): a finished day opens its New words row again (was a More new words row).
  it('says raising adds new words to today, and a finished day opens its New words row again', () => {
    const settings = readme.slice(readme.indexOf('**Settings**'), readme.indexOf('## Backup'));
    expect(settings).toMatch(/longer goal[^.]*today/i);
    expect(settings).toMatch(/New words row again/);
  });

  // request.md:30 "(lowering it never removes any)"
  it("says lowering it keeps today's new words", () => {
    const settings = readme.slice(readme.indexOf('**Settings**'), readme.indexOf('## Backup'));
    expect(settings).toMatch(/shorter goal[^.]*(keeps|never removes|doesn't remove)/i);
  });
});

describe('iPhone checklist Settings section (plan step 4)', () => {
  // plan.md step 4 "add checks (Settings section)" for the raise reaching Today.
  it('has a check that a longer Daily goal adds new words to Today', () => {
    const settings = section(checklist, 'Settings');
    // Flattened, so one check runs from its "- [ ]" to the next "[".
    expect(settings).toMatch(
      /- \[ \][^[]*Daily goal[^[]*\b15 → 20 min[^[]*adds new words on Today/i,
    );
  });
});
