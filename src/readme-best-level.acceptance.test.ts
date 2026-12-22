import { describe, expect, it } from 'vitest';

// Acceptance, plan.md step 6 ("Docs"): README "## Backup": "the file also keeps each word's best
// level; a backup from an older version still restores, and restoring one puts your progress back
// to what it was then". iPhone checklist (Backup): "after the update, answer a card, save a backup,
// restore it; Today is unchanged and nothing is lost". request.md:77–78 (backup v3; v1/v2 still
// restore; the documented exception).
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const raw = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
/** The text of the README section with this `## ` heading, up to the next one. */
const section = (heading: string) => {
  const start = raw.indexOf(`\n## ${heading}\n`);
  if (start < 0) return '';
  const end = raw.indexOf('\n## ', start + 1);
  return flat(raw.slice(start, end < 0 ? undefined : end));
};
const checklist = readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8');

describe('README: Backup keeps best levels (plan step 6)', () => {
  const backup = section('Backup');

  it("says the file keeps each word's best level", () => {
    expect(backup).toMatch(/best level/i);
  });

  it('says a backup from an older version still restores', () => {
    expect(backup).toMatch(/older (version|backup)[^.]*restore|restore[^.]*older/i);
  });

  it('says restoring an older one puts progress back to what it was then', () => {
    expect(backup).toMatch(/progress[^.]*(back|what it was)/i);
  });
});

describe('iPhone checklist: back up and restore after the update (plan step 6)', () => {
  it('has a Backup check: answer a card, save a backup, restore it, nothing lost', () => {
    const lines = checklist
      .split('\n')
      .filter((line) => line.startsWith('- [ ]'))
      .map(flat);
    const check = lines.find(
      (line) => /answer/i.test(line) && /save a backup/i.test(line) && /restore/i.test(line),
    );
    expect(check, 'no matching checklist line').toBeDefined();
    expect(check).toMatch(/nothing (is )?lost|unchanged/i);
  });
});
