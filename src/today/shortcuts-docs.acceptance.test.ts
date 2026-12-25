import { describe, expect, it } from 'vitest';

// Acceptance, plan.md Step 4 (docs): README tiles paragraph, "(a tile on Today)" → "(on Today)",
// checklist items. request.md:114-121 Words/Add/Stats under Start, Backup "saved N days ago";
// plan.md P1-B1/P2-1 checklist line for 320 pt (no label breaks mid-word); P1-C5 VoiceOver reads
// "Backup, saved 2 days ago".

const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const doc = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const readme = doc('../../README.md').replace(/\s+/g, ' ');
// README's Today paragraphs: from "Today has no app bar" to the learning-path paragraph.
const todayReadme =
  /Today has no app bar(.*?)The checklist is a learning path/.exec(readme)?.[1] ?? '';
const checklist =
  /## Today\n([\s\S]*?)\n## /.exec(doc('../../docs/iphone-checklist.md'))?.[1] ?? '';
const items = checklist.split(/\n- \[ \] /).map((item) => item.replace(/\s+/g, ' '));
const anyItem = (...patterns: RegExp[]) => items.some((i) => patterns.every((p) => p.test(i)));

describe('README (plan.md Step 4)', () => {
  // M14 14.3b-2: the Start button went; the shortcuts sit under the rows
  it('Today names Words, Add and Stats under the rows, and Backup\'s "saved N days ago"', () => {
    expect(/under the rows[^.]*Words[^.]*Add[^.]*Stats/i.test(todayReadme)).toBe(true);
    expect(/Backup[^.]*saved N days ago/.test(todayReadme)).toBe(true);
  });

  it('drops the coloured tiles and "(a tile on Today)"', () => {
    // .test() keeps a failure from printing the whole README
    expect(/each with its own colour behind a white icon/.test(readme)).toBe(false);
    expect(/\(a tile on Today/.test(readme)).toBe(false);
  });
});

describe('iPhone checklist, Today (plan.md Step 4)', () => {
  it('the shortcuts row in light and dark', () => {
    expect(anyItem(/Words/, /Add/, /Stats/, /light and dark/)).toBe(true);
  });

  it('at 320 pt no shortcut label breaks mid-word', () => {
    expect(anyItem(/320 ?pt/, /mid-word/)).toBe(true);
  });

  it("the More tiles with Backup's sub-line", () => {
    expect(anyItem(/Backup/, /Import cards/, /Settings/, /saved/)).toBe(true);
  });

  it('VoiceOver reads "Backup, saved …"', () => {
    expect(anyItem(/VoiceOver/, /Backup, saved/)).toBe(true);
  });
});
