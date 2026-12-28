import { describe, expect, it } from 'vitest';

// Acceptance, LT1 plan.md step 4 "Docs". request.md (prompt) "Update README (Today, Keep going,
// Design system's growth tones) and docs/iphone-checklist.md in the parts that change them; remove
// the items for removed sections"; "Remove from Today: Since you started, Today so far, This week,
// the Tomorrow card and the "Best run so far" line. Tomorrow's count becomes one line under "Day
// complete!" ("5 new words met today · about 24 cards tomorrow", as on the Done board)."
const fs = (await import('node:fs' as string)) as { readFileSync: (p: URL, e: 'utf8') => string };
const doc = (path: string) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const flat = (s: string) => s.replace(/\s+/g, ' ');

const README = flat(doc('../../README.md'));
const CHECKLIST = flat(doc('../../docs/iphone-checklist.md'));

// Phrases that only describe the removed sections on Today. ("This week" alone stays: Stats' Your
// week and Words mastered's "+N this week" use it.)
const GONE: [string, RegExp][] = [
  ['Since you started', /since you started/i],
  ['Today so far', /today so far/i],
  ['Best run so far', /best run so far/i],
  ['the This week card', /\*\*This week\*\*|This week sits|This week draws/],
  ['the Tomorrow card', /\*\*Tomorrow\*\* card|Tomorrow card/],
  ['the growth tones', /`?growth\*?`? tones|growth line|growth-tokens/i],
];

describe('README after LT1 (step 4)', () => {
  it.each(GONE)('no longer describes %s', (_, phrase) => {
    expect(README).not.toMatch(phrase);
  });

  // The Done board's line: "5 new words met today · about 24 cards tomorrow"
  it('describes the one line under Day complete', () => {
    expect(README).toMatch(/new words? met today · about \d+ cards? tomorrow/);
  });
});

describe('docs/iphone-checklist.md after LT1 (step 4)', () => {
  it.each(GONE)('has no item for %s', (_, phrase) => {
    expect(CHECKLIST).not.toMatch(phrase);
  });
});
