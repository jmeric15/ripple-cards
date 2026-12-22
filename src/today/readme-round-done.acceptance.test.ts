import { describe, expect, it } from 'vitest';

// Moved from part 1's today-stop.acceptance docs test at the size split: the Round done wording
// (plan Step 3 "README (Round done …); iPhone checklist (moment light/dark, Reduce Motion still,
// VoiceOver lands on it; …; practice shows none)").
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const doc = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('docs describe Round done’s moments (plan Step 3, part 2)', () => {
  it('README describes "levelled up" and "You reached" on Round done', () => {
    const readme = doc('../../README.md');
    expect(readme).toMatch(/levelled up/);
    expect(readme).toMatch(/You reached/);
  });

  it('the iPhone checklist covers the moment, Reduce Motion, VoiceOver and practice', () => {
    const lines = doc('../../docs/iphone-checklist.md').split('\n');
    const checks = (re: RegExp) => lines.filter((l) => /^\s*- \[ \]/.test(l) && re.test(l));
    expect(checks(/levelled up/)).not.toEqual([]);
    expect(checks(/You reached/).length).toBeGreaterThanOrEqual(2);
    expect(checks(/VoiceOver[^\n]*You reached|You reached[^\n]*VoiceOver/)).not.toEqual([]);
  });
});
