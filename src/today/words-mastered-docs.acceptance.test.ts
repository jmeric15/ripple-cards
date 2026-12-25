import { describe, expect, it } from 'vitest';

// Acceptance, plan Step 3 "Docs", 14.4a-1's half (the Today line's half moved to 14.4a-2's
// today-line-docs at the split): README (the Words mastered card; Since you started's place) and
// the iPhone checklist (a Words mastered item). request.md:23 "progress bar at top that shows
// number of words mastered"; milestone entry 14.4a "412 of 590 words", "+21 this week". Handoff:
// M14 checklist items carry "Milestone 14".
const fs = (await import('node:fs' as string)) as { readFileSync: (p: URL, e: 'utf8') => string };
const doc = (path: string) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const flat = (s: string) => s.replace(/\s+/g, ' ');

const README = doc('../../README.md');
const todayStart = README.indexOf('\n## Today\n');
const TODAY_SECTION = flat(README.slice(todayStart, README.indexOf('\n## ', todayStart + 1)));
// Each check with its wrapped continuation lines joined, so a wrapped item reads as one.
const ITEMS = doc('../../docs/iphone-checklist.md')
  .split(/\n(?=\s*- \[ \]|\S)/)
  .filter((item) => /^\s*- \[ \]/.test(item))
  .map(flat);
const checks = (test: (item: string) => boolean) => ITEMS.filter(test);

describe('README Today section (plan Step 3)', () => {
  it('[guard] has a ## Today section', () => {
    expect(todayStart).toBeGreaterThan(-1);
  });

  it('describes the Words mastered card: "N of M words" and "+N this week"', () => {
    expect(TODAY_SECTION).toMatch(/Words mastered/);
    expect(TODAY_SECTION).toMatch(/\d+ of \d+ words/);
    expect(TODAY_SECTION).toMatch(/\+\d+ this week/);
  });

  // The card now sits between the band and Since you started (plan Decision 7).
  it('no longer puts Since you started right under the band', () => {
    expect(TODAY_SECTION).not.toMatch(
      /Under the band, once a word has been met, \*\*Since you started/,
    );
  });
});

describe('iPhone checklist (plan Step 3)', () => {
  it('a Milestone 14 item checks the Words mastered card', () => {
    expect(checks((i) => /Words mastered/.test(i) && /Milestone 14/.test(i))).not.toEqual([]);
  });
});
