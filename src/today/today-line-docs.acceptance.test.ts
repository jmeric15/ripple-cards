import { describe, expect, it } from 'vitest';

// Acceptance, plan Step 3 "Docs", 14.4a-2's half (moved from 14.4a-1's words-mastered-docs at the
// split): README (the count format) and the iPhone checklist (the items naming "Today's job" say
// "the Today card" where they mean what's seen, :115 keeps VoiceOver's "Today's job"; "120 of 150
// cards" → "120 cards left"; a check that touching the large "Today" with VoiceOver reads the
// heading or nothing confusing). Milestone entry 14.4a "Today · 36 cards left · 13 min".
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
const JOB = /Today['’]s job/;

describe('README Today section (plan Step 3)', () => {
  it('gives the Today line\'s count as "N cards left · N min"', () => {
    expect(TODAY_SECTION).toMatch(/\d+ cards left · \d+ min/);
  });
});

describe('iPhone checklist (plan Step 3)', () => {
  it('"120 of 150 cards" becomes "120 cards left"', () => {
    expect(checks((i) => /120 of 150/.test(i))).toEqual([]);
    expect(checks((i) => /120 cards left/.test(i))).not.toEqual([]);
  });

  it('a VoiceOver check for touching the large "Today"', () => {
    const touch = (i: string) =>
      /VoiceOver/.test(i) && /\btouch/i.test(i) && /["“]Today["”]/.test(i);
    expect(checks(touch)).not.toEqual([]);
  });

  // Guard: passes at base too (:115 already names it).
  it('[guard] VoiceOver still reads "Today\'s job"', () => {
    expect(checks((i) => JOB.test(i) && /VoiceOver/.test(i))).not.toEqual([]);
  });

  // The 12 items naming "Today's job" (:40, 47, 53, 55, 74, 80, 82, 84, 96, 115, 278, 496) say "the
  // Today card" where they mean what's seen; only VoiceOver's (:115) keeps the name.
  it('only VoiceOver checks still name "Today\'s job"', () => {
    expect(checks((i) => JOB.test(i) && !/VoiceOver/.test(i))).toEqual([]);
  });
});
