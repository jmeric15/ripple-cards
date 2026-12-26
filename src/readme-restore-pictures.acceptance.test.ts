import { describe, expect, it } from 'vitest';

// Acceptance, 18.2b plan v2 Step 6 (Docs), the Restore half; moved to 18.2c at the implement-time
// split (size) and lands with its docs step. Sources, cited as:
// - request.md:N: 103-104 "Save shows the backup's size, Save without pictures is offered when a
//   backup is over 50 MB, the Restore screen gives picture counts"; 112-114 phone check A9.
// - milestone:N = .git/ripple-m17-20-plan.md line N: 233-236 rule 1, 242 "50 MB today".
// - plan:N = plan.md (v2) line N: 216-221 the README paragraph, 222-227 the checklist items,
//   228-230 "a loose README test … checks that the Backup section names the 50 MB limit, **Save
//   without pictures**, and that restoring such a file leaves no pictures".
// Loose on wording, as src/readme-backup-v8.acceptance.test.ts is.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
/** The section of `doc` under `heading`, up to the next heading; empty if there is none. */
const section = (doc: string, heading: string) => {
  const start = doc.indexOf(heading);
  if (start < 0) return '';
  const end = doc.indexOf('## ', start + heading.length);
  return doc.slice(start, end < 0 ? undefined : end);
};
const read = (path: string) => flat(readFileSync(new URL(path, import.meta.url), 'utf8'));
const backup = section(read('../README.md'), '## Backup');
const checklist = section(read('../docs/iphone-checklist.md'), '## Backup and restore');

describe('README Backup: Restore names the pictures (plan step 6)', () => {
  // plan:221 "Restore shows how many pictures a backup holds, and leaves out any picture it can't
  // use"; request.md:104
  it("says Restore shows how many pictures a backup holds and leaves out any it can't use", () => {
    expect(backup).toMatch(/how many pictures|picture count|number of pictures/i);
    expect(backup).toMatch(/can['’]t use|cannot use|unusable/i);
  });
});

describe('iPhone checklist: the Milestone 18 Backup checks (plan step 6)', () => {
  // plan:222-227 Milestone 18 items under "## Backup and restore": the picture counts on Restore,
  // and A9 with "Restored 930 cards and 930 pictures"; request.md:112-114 A9 (18.2b keeps the size
  // line and the Safari tab assertions)
  it("lists the picture counts, and A9's done line", () => {
    expect(checklist).toMatch(/Milestone 18/);
    expect(checklist).toMatch(/picture count|how many pictures|number of pictures/i);
    expect(checklist).toContain('Restored 930 cards and 930 pictures');
  });
});
