import { describe, expect, it } from 'vitest';

// Acceptance, M13 13.2 plan step 3 "Docs": "README Backup paragraph "Backups are version 7: … each
// answer may keep the wrong option picked, and an answer may be 'knew it already'" …
// `docs/iphone-checklist.md` Milestone 13: save a backup and restore it; a backup saved before this
// update still restores." Plan gate Q4 "one backup version (7) for the "knew it already" (Easy)
// grade and the wrong option picked".
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const read = (path: string) => flat(readFileSync(new URL(path, import.meta.url), 'utf8'));
const readme = read('../README.md');
const start = readme.indexOf('## Backup');
const backup = readme.slice(start, readme.indexOf('## ', start + 3));
const milestone13 = read('../docs/iphone-checklist.md')
  .split('- [ ]')
  .filter((item) => /Milestone 13\b/.test(item))
  .join(' ');

describe('README Backup says version 7 (plan step 3)', () => {
  // plan.md Step 3 "Backups are version 7"
  // M18 18.2: the version moves on to 8 (pictures)
  it('says backups are version 8, not 7', () => {
    expect(start).toBeGreaterThanOrEqual(0);
    expect(backup).toMatch(/Backups are version 8/i);
    expect(backup).not.toMatch(/Backups are version 7/i);
  });

  // plan.md Step 3 "each answer may keep the wrong option picked, and an answer may be 'knew it
  // already'"
  it('says an answer may keep the wrong option picked, or be knew it already', () => {
    expect(backup).toMatch(/wrong option[^.]*picked/i);
    expect(backup).toMatch(/knew it already/i);
  });
});

describe('iPhone checklist, Milestone 13 backups (plan step 3)', () => {
  // plan.md Step 3 "Milestone 13: save a backup and restore it"
  it('has a Milestone 13 check to save a backup and restore it', () => {
    expect(milestone13).toMatch(/save a backup[^.]*restore/i);
  });

  // plan.md Step 3 "a backup saved before this update still restores"
  it('has a Milestone 13 check that a backup saved before the update still restores', () => {
    expect(milestone13).toMatch(/saved before[^.]*update[^.]*still restores/i);
  });
});
