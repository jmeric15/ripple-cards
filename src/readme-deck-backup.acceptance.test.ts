import { describe, expect, it } from 'vitest';

// Acceptance, plan step 5 (docs), plan.md:23–24: "README Backup section: one sentence (backups are
// version 5; cards may name their deck; older backups restore with every word in My words)."
// request.md:31 "Backups go to version 5, and older backups still restore into "My words"".
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const readme = flat(readFileSync(new URL('../README.md', import.meta.url), 'utf8'));
const start = readme.indexOf('## Backup');
const backup = readme.slice(start, readme.indexOf('## ', start + 3));

describe('README Backup names decks and version 5 (plan step 5)', () => {
  // M11 9.1b: version 6 (cards may keep back-to-front progress); M13 13.2: version 7 (alreadyKnown, picked);
  // M18 18.2: version 8 (pictures).
  it('says backups are version 8', () => {
    expect(start).toBeGreaterThanOrEqual(0);
    expect(backup).toMatch(/version 8/i);
  });

  it('says cards may name their deck, and older backups restore into My words', () => {
    expect(backup).toMatch(/\bdecks?\b/i);
    expect(backup).toMatch(/older[^.]*My words|My words[^.]*older/i);
  });
});
