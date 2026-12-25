import { describe, expect, it } from 'vitest';

// Acceptance, plan.md Step 4 "docs": README's Today section describes the band (date, Today,
// streak), the "Today's job" card with the count, rows and the Start button; the checklist gains
// the job card in light and dark, and at large Dynamic Type the head wraps, rows grow, nothing
// truncates. (T1.5b-1a; the rows' "9 of 11 right" and the 320 pt status check moved to T1.5b-1b.)
// request.md:129 (collect the iPhone checks in
// docs/iphone-checklist.md), request.md:116 and :155-158 (the job list), request.md:53/102 (Q6).
const fs = (await import('node:fs' as string)) as { readFileSync: (p: URL, e: 'utf8') => string };
const doc = (path: string) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const flat = (s: string) => s.replace(/\s+/g, ' ');

const README = doc('../../README.md');
const todayStart = README.indexOf('\n## Today\n');
const TODAY_SECTION = README.slice(todayStart, README.indexOf('\n## ', todayStart + 1));
const PARAGRAPHS = TODAY_SECTION.split(/\n\s*\n/).map(flat);
const ITEMS = doc('../../docs/iphone-checklist.md')
  .split(/\n- \[ \] /)
  .slice(1)
  .map((item) => flat(item.split(/\n(?!\s)/)[0]));

const JOB = /Today['’]s job/;

describe('README Today section (plan Step 4)', () => {
  it('has a ## Today section', () => {
    expect(todayStart).toBeGreaterThan(-1);
  });

  // M14 14.4b: the band went; the Today line holds "Today", the count and the streak (and
  // 14.4a-2 review cr1-2: these find the Today line's own words, not VoiceOver's "Today's job").
  it.each([
    [
      'the Today line holds the count and the streak',
      /\*\*Today\*\* line[^.]*cards left[^.]*streak/,
    ],
    ['VoiceOver reads the Today line as "Today\'s job"', JOB],
    // M14 14.3b-2: the Start button went; the shortcuts follow the rows
    [
      'the Today line sits over the rows, then the shortcuts',
      /\*\*Today\*\* line[\s\S]*\brows\b[\s\S]*shortcuts/,
    ],
    ['rows show a name and its games', /\bRound \d\b[^.]*games|games[^.]*\bRound\b/i],
  ])('one paragraph says %s', (_, re) => {
    expect(PARAGRAPHS.filter((p) => re.test(p))).not.toEqual([]);
  });

  // M14 14.4a: the Today line's "36 cards left · 13 min".
  it('the count reads "N cards left · N min"', () => {
    expect(flat(TODAY_SECTION)).toMatch(/\d+ cards left · \d+ min/);
  });

  it("no longer puts the big Start button under the band's card", () => {
    expect(flat(TODAY_SECTION)).not.toMatch(/Under the card one big button/);
  });
});

describe('iPhone checklist (plan Step 4)', () => {
  it.each([
    // M14 14.4a: what's seen is "the Today card"; only VoiceOver's checks say "Today's job".
    [
      'the job card in light and dark',
      (i: string) => /the Today card/.test(i) && /light and dark/i.test(i),
    ],
    [
      'at large Dynamic Type the head wraps, rows grow, nothing truncates',
      (i: string) =>
        /(Dynamic Type|large text)/i.test(i) &&
        /wrap/i.test(i) &&
        /rows? grow/i.test(i) &&
        /truncat/i.test(i),
    ],
  ])('one item checks %s', (_, matches) => {
    expect(ITEMS.filter(matches)).not.toEqual([]);
  });
});
