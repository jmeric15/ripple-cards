import { describe, expect, it } from 'vitest';

// Acceptance, 18.2b plan v2 Step 6 (Docs); lands with Step 6. Sources, cited as:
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

describe('README Backup: the size, the 50 MB limit and Save without pictures (plan step 6)', () => {
  // plan:229 "names the 50 MB limit"; plan:218 "A backup can be up to 50 MB"; milestone:242
  it('names the 50 MB a backup can hold', () => {
    expect(backup).toMatch(/\b50 MB\b/);
  });

  // plan:229-230 "**Save without pictures**, and that restoring such a file leaves no pictures";
  // plan:219-220 it "keeps words, progress and history"; milestone:235-236
  it('names Save without pictures, what it keeps, and that its restore leaves no pictures', () => {
    expect(backup).toMatch(/\*\*Save without pictures\*\*/);
    expect(backup).toMatch(/words[^.]*progress[^.]*history/i);
    expect(backup).toMatch(/restor[^.]*\bno pictures\b/i);
  });

  // plan:217 "Backup shows how big the file will be ("2.4 MB · 37 pictures")"; request.md:103
  it('says Backup shows how big the file will be', () => {
    expect(backup).toMatch(/how big|\bsize\b/i);
  });
});

describe('iPhone checklist: the Milestone 18 Backup checks (plan step 6)', () => {
  // plan:222-227 Milestone 18 items under "## Backup and restore": the size line, and A9 in a
  // Safari tab; request.md:112-114 A9. Split at implement (size): the picture-count and
  // "Restored 930 cards and 930 pictures" assertions moved to 18.2c with the Restore lines.
  it('lists the size line and A9 in a Safari tab', () => {
    expect(checklist).toMatch(/Milestone 18/);
    expect(checklist).toMatch(/\bsize\b/i);
    expect(checklist).toMatch(/Safari tab/i);
  });
});
