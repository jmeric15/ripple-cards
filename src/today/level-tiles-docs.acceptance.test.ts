import { describe, expect, it } from 'vitest';

// Acceptance, plan.md T1.5b-2 Step 2 "Docs": the README Your words sentence describes five tiles;
// the iPhone checklist's three bar lines become tile lines. request.md:116/:145 "Your words as five
// level tiles", request.md:129 "Collect the iPhone checks in docs/iphone-checklist.md",
// request.md:53 + :104-105 (Q6: 320 pt and larger text), request.md:25 (AA in light and dark).
const fs = (await import('node:fs' as string)) as { readFileSync: (p: URL, e: 'utf8') => string };
const doc = (path: string) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const flat = (s: string) => s.replace(/\s+/g, ' ');

const README = doc('../../README.md');
const todayStart = README.indexOf('\n## Today\n');
const TODAY_SECTION = README.slice(todayStart, README.indexOf('\n## ', todayStart + 1));
const YOUR_WORDS = flat(
  TODAY_SECTION.split(/\n\s*\n/).find((p) => p.includes('**Your words** shows')) ?? '',
);
const ITEMS = doc('../../docs/iphone-checklist.md')
  .split(/\n- \[ \] /)
  .slice(1)
  .map((item) => flat(item.split(/\n(?!\s)/)[0]));

describe('README Today section, Your words (plan Step 2)', () => {
  it('describes Your words as five tiles, not as a bar', () => {
    expect(YOUR_WORDS).not.toBe('');
    expect(YOUR_WORDS).toMatch(/five tiles/i);
    expect(YOUR_WORDS).not.toMatch(/as a bar/);
  });
});

describe('iPhone checklist, Your words tiles (plan Step 2)', () => {
  it("checks the tiles in light and dark, Master's count in dark ink in dark mode", () => {
    const fits = (i: string) =>
      /\btiles\b/i.test(i) &&
      /light and dark/i.test(i) &&
      /Master/.test(i) &&
      /\bink\b|dark (?:text|number|count)/i.test(i) &&
      /dark mode/i.test(i);
    expect(ITEMS.filter(fits)).not.toEqual([]);
  });

  it('checks VoiceOver reads the title, "N words" and the phrase, skipping the tiles', () => {
    const fits = (i: string) =>
      /VoiceOver/.test(i) &&
      /title/i.test(i) &&
      /"N words"/.test(i) &&
      /phrase/i.test(i) &&
      /skip\w* the (?:level )?tiles/i.test(i);
    expect(ITEMS.filter(fits)).not.toEqual([]);
  });

  it('checks a 4-digit count and large text at 320 pt are not clipped', () => {
    const fits = (i: string) =>
      /4-digit|four-digit|\b1000\b|\b\d,?\d{3}\b/i.test(i) &&
      /large text/i.test(i) &&
      /320\s?pt/i.test(i) &&
      /clip|cut off/i.test(i);
    expect(ITEMS.filter(fits)).not.toEqual([]);
  });

  it('has no item still about the Your words bar', () => {
    expect(ITEMS.filter((i) => /\bbar slides\b/i.test(i))).toEqual([]);
    expect(ITEMS.filter((i) => /skips the bar and the columns/.test(i))).toEqual([]);
    expect(ITEMS.filter((i) => /gold Master bar/.test(i))).toEqual([]);
  });
});
