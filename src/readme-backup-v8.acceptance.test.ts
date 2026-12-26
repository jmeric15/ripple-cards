import { describe, expect, it } from 'vitest';

// Acceptance, 18.2a plan v4 Step 5 (README Backup); lands with Step 5. plan.md (v4) lines 77-78
// (cited plan:N): "Backups are version 8: … a card's picture is kept in the backup", one sentence;
// 18.2b adds the size text. request.md:18 "back up a picture per card". Loose on wording.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const readme = flat(readFileSync(new URL('../README.md', import.meta.url), 'utf8'));
const start = readme.indexOf('## Backup');
const backup = readme.slice(start, readme.indexOf('## ', start + 3));

describe('README Backup says version 8 and that pictures are kept (plan step 5)', () => {
  // plan:77 "Backups are version 8"
  it('says backups are version 8, not 7', () => {
    expect(start).toBeGreaterThanOrEqual(0);
    expect(backup).toMatch(/Backups are version 8\b/i);
    expect(backup).not.toMatch(/Backups are version 7\b/i);
  });

  // plan:77 "a card's picture is kept in the backup", in the version sentence ("one sentence")
  it("says, in the version sentence, that a card's picture is kept", () => {
    expect(backup).toMatch(/Backups are version 8\b[^.]*\bpictures?\b/i);
  });
});
