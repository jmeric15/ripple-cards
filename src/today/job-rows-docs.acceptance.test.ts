import { describe, expect, it } from 'vitest';

// Acceptance, plan.md Step 4 "docs", the rows' part (moved from T1.5b-1a's job-card-docs): the
// README Today section says a done round shows "9 of 11 right"; the iPhone checklist checks that at
// 320 pt a row's status and a long "More new words" fit without truncating. request.md:116 (the job
// list, "9 of 11 right" when done), request.md:129 (iPhone checks in the checklist), Q6 (320 pt).
const fs = (await import('node:fs' as string)) as { readFileSync: (p: URL, e: 'utf8') => string };
const doc = (path: string) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const flat = (s: string) => s.replace(/\s+/g, ' ');

const README = doc('../../README.md');
const todayStart = README.indexOf('\n## Today\n');
const TODAY_SECTION = flat(README.slice(todayStart, README.indexOf('\n## ', todayStart + 1)));
const ITEMS = doc('../../docs/iphone-checklist.md')
  .split(/\n- \[ \] /)
  .slice(1)
  .map((item) => flat(item.split(/\n(?!\s)/)[0]));

describe('README Today section, rows (plan Step 4)', () => {
  it('a done round shows "9 of 11 right"', () => {
    expect(TODAY_SECTION).toMatch(/9 of 11 right/);
  });

  it('no longer says each row ends in its node', () => {
    expect(TODAY_SECTION).not.toMatch(/ends in its node/);
  });
});

describe('iPhone checklist, rows (plan Step 4)', () => {
  // LT2b: the More new words row went; the item checks a long name.
  it("at 320 pt a row's status and a long name fit without truncating", () => {
    const fits = (i: string) =>
      /320\s?pt/i.test(i) && /status/i.test(i) && /long\s+name/.test(i) && /truncat/i.test(i);
    expect(ITEMS.filter(fits)).not.toEqual([]);
  });
});
