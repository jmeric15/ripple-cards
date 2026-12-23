import { describe, expect, it } from 'vitest';

// Acceptance, plan Step 3 (docs). request.md:61 "A one-time backup prompt at milestones: the first
// 50 words, and a 7-day streak"; request.md:110 "... unless they backed up in the last 7 days; Not
// now also hides the 14-day reminder that day". Where it's written (README "## Backup", a
// Milestone 8 iPhone checklist item at 320 pt) is plan Step 3's.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const readme = flat(readFileSync(new URL('../../README.md', import.meta.url), 'utf8'));
const checklist = flat(
  readFileSync(new URL('../../docs/iphone-checklist.md', import.meta.url), 'utf8'),
);
const start = readme.indexOf('## Backup');
const backup = readme.slice(start, readme.indexOf('## ', start + 3));

describe('docs for the backup prompt (plan Step 3)', () => {
  it('README Backup: a one-time prompt at 50 words met and at a 7-day streak', () => {
    expect(start).toBeGreaterThanOrEqual(0);
    expect(backup).toMatch(/once|one-time/i);
    expect(backup).toMatch(/\b50 words\b/);
    expect(backup).toMatch(/\b7-day streak\b/);
  });

  it('README Backup: skipped after a backup in the last 7 days; Not now hides the reminder that day', () => {
    expect(backup).toMatch(/last 7 days|past 7 days|within 7 days/i);
    expect(backup).toMatch(/\*\*Not now\*\*/);
    expect(backup).toMatch(/Not now\*\*[^.]*reminder/i);
  });

  it('the iPhone checklist has a Milestone 8 check for the prompt at 320 pt and for Not now', () => {
    const lines = checklist.split('- [ ]').filter((l) => l.includes('Milestone 8'));
    const prompt = lines.filter((l) => /backup/i.test(l) && /\b50 words\b|7-day streak/.test(l));
    expect(prompt.some((l) => l.includes('320 pt'))).toBe(true);
    expect(prompt.some((l) => /Not now/.test(l) && /reminder/i.test(l))).toBe(true);
  });
});
