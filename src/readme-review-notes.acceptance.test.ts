import { describe, expect, it } from 'vitest';

// Acceptance, 17.0 plan Step 6 "Docs": "README for Steps 1–3; `docs/iphone-checklist.md` a short
// "Milestone 17" section start: Fill the gap with a sentence-start word plays another game; the
// Today line's minutes; focus ring visible on a full-width button with a keyboard; Settings at 320
// pt." Step 3's README line: "the line's minutes are the whole day's time rounded up once". Behaviour
// from request.md ("Also fold in the review notes deferred …"; Plan gate answer 1 "all three") as
// the milestone plan's deferred notes state it (13.6a P1-7, 16.8 r1, 15.7 c1-F1, 15.7, 15.6).
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const checklist = readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8');
/** README's ## section under `heading`, whitespace flattened. */
const readmeSection = (heading: string) =>
  flat(readme.split(/^## /m).find((s) => s.startsWith(`${heading}\n`)) ?? '');
/** The README paragraph (blank-line separated) holding `marker`, whitespace flattened. */
const paragraph = (marker: string) =>
  flat(readme.split(/\n\s*\n/).find((p) => flat(p).includes(marker)) ?? '');
/** The README bullet starting `- **<name>**`, its wrapped lines joined. */
const bullet = (name: string) =>
  flat(readme.split(/\n(?=- |\S)/).find((b) => b.startsWith(`- **${name}**`)) ?? '');
/** Each checklist item under each ## heading, wrapped lines joined: [heading, item]. */
const items = checklist.split(/^## /m).flatMap((section) => {
  const heading = section.split('\n')[0];
  return section
    .split(/\n(?=\s*- \[[ x]\]|\S)/)
    .filter((item) => /^\s*- \[[ x]\]/.test(item))
    .map((item): [string, string] => [heading, flat(item)]);
});
/** Milestone 17's checks: items naming it, or under a heading naming it. */
const m17 = items
  .filter(([heading, item]) => /Milestone 17/.test(heading) || /Milestone 17/.test(item))
  .map(([, item]) => item);
const m17With = (...patterns: RegExp[]) => m17.filter((i) => patterns.every((p) => p.test(i)));

describe('README (plan Step 6, for Steps 1–3)', () => {
  // Step 1; 13.6a P1-7 "gap matches case-sensitively, so "Собака" stays on screen": the Fill the gap
  // bullet says a word also there in another case (a capital starting a sentence) means another game
  it('the Fill the gap bullet says the word in another case elsewhere means another game', () => {
    const gap = bullet('Fill the gap');
    expect(gap, 'the Fill the gap bullet').not.toBe('');
    expect(gap).toMatch(/\b(another|other|different) case\b|\bcapital/i);
  });

  // Step 2; 16.8 r1, milestone plan 17.0 "The "runs out of new words in N days" notice stays hidden
  // while reviews fill the goal, as it already does while catching up"
  it('the running-low paragraph says there is no warning while reviews fill the goal', () => {
    const low = paragraph('runs out of new words in 2');
    expect(low, 'the running-low paragraph').not.toBe('');
    expect(low).toMatch(/reviews fill/i);
    expect(low).toMatch(/catch-up|catching up/i); // pins unchanged behaviour
  });

  // Step 3 README.md:154: "The Today line's minutes add up the rows' minutes, so the two agree" →
  // "the line's minutes are the whole day's time rounded up once"
  it("the Today section no longer says the line's minutes add up the rows'", () => {
    expect(readmeSection('Today')).not.toMatch(/add up the rows['’] minutes/);
  });

  it("the Today section says the line's minutes are the day's time rounded up once", () => {
    expect(readmeSection('Today')).toMatch(/rounded up once/i);
  });
});

describe('iPhone checklist: Milestone 17 (plan Step 6)', () => {
  // "Fill the gap with a sentence-start word plays another game"
  it('a Milestone 17 item: Fill the gap with a sentence-start word plays another game', () => {
    expect(m17With(/Fill the gap/, /sentence|capital/i)).not.toEqual([]);
  });

  // "the Today line's minutes"
  it("a Milestone 17 item: the Today line's minutes", () => {
    expect(m17With(/Today line/i, /\bmin(ute)?s?\b/i)).not.toEqual([]);
  });

  // "focus ring visible on a full-width button with a keyboard"
  it('a Milestone 17 item: the focus ring on a full-width button, with a keyboard', () => {
    expect(m17With(/\bring\b/i, /full[- ]width/i, /keyboard/i)).not.toEqual([]);
  });

  // "Settings at 320 pt"
  it('a Milestone 17 item: Settings at 320 pt', () => {
    expect(m17With(/Settings/, /\b320\b/)).not.toEqual([]);
  });

  // Plan gap (Step 6 names README:154 only): the Milestone 14 note at iphone-checklist.md:84 says
  // the Today line has "the rows' minutes added up", which Plan gate answer 1 ("Today's minutes
  // from total seconds") makes untrue.
  it("no checklist item still says the Today line adds up the rows' minutes", () => {
    expect(items.map(([, i]) => i).filter((i) => /rows['’] minutes added up/.test(i))).toEqual([]);
  });
});
