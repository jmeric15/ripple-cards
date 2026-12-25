import { describe, expect, it } from 'vitest';

// Acceptance, M16 16.9 "Next 50 common Russian words", plan Step 3 (README.md,
// docs/starter-decks.md, docs/iphone-checklist.md) and the folded 16.8 NOTE c2.
// plan.md = .git/pr-cycle/feat__common-words/plan.md. Sources:
// - milestone plan ripple-m13-16-plan.md:185-186 "docs/starter-decks.md source and attribution",
//   :233-238 (Q2: "our own common-words list, like the starter decks, no attribution"), :269-271
//   (every part updates its README section and iPhone checks; "16.9 updates docs/starter-decks.md").
// - plan.md:114-119 (v1 Step 3), :127-128 (c2), :155-167 (v2 D1 approximate order written for
//   Ripple, D2 the cost of no stress marks, D3 the все/всё note), :209-213 (v2 Step 3 checklist).
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const flat = (s: string) => s.replace(/\s+/g, ' ').replace(/’/g, "'").trim();
const README = read('../../README.md');
const today = README.split(/^## /m).find((s) => s.startsWith('Today')) ?? '';
/** The README sentences about the common words (the one naming the row, and any about the list). */
const about = today
  .split(/\n\s*\n/)
  .map(flat)
  .join(' ')
  .split(/(?<=[.!?])\s+/)
  .filter((s) => /Next 50 common words|\bcommon (?:Russian )?words\b|\bmost-used\b/i.test(s))
  .join(' ');

describe('README: Next 50 common words on Add words (plan v1 Step 3)', () => {
  // plan.md:114-115 "the Add words paragraph names Next 50 common words (what it adds, from where,
  // where they go)"; 16.8 handoff plan.md:28-30 "the README's Add words paragraphs must then mention it".
  it.each<[string, RegExp]>([
    ['names the row', /\bNext 50 common words\b/],
    ['what it adds: Russian words', /\bRussian\b/],
    ['from where: a list built into the app', /\bbuilt into the app\b|\bbuilt-in\b/i],
    ['where they go: a deck', /\bdeck\b/i],
  ])('%s', (_, pattern) => {
    expect(about).toMatch(pattern);
  });
});

describe('README: the 16.8 wording (folded NOTE c2, plan v1 :127-128)', () => {
  it('no longer says Add words "says which decks are out"', () => {
    expect(flat(README)).not.toContain('says which decks are out');
  });

  it('says the New words row line shows "in place of its games or why its words fit"', () => {
    expect(flat(README)).toMatch(/in place of its games,? or (?:of )?why its words fit/);
  });
});

describe('iPhone checklist: Milestone 16 common words items (plan v2 Step 3)', () => {
  const items = flat(read('../../docs/iphone-checklist.md'))
    .split(/(?=- \[[ x]\] )/)
    .filter((item) => /Milestone 16/.test(item) && /common words?\b|Best next step/i.test(item));

  // plan.md:210-213 "(1) the row with its tag at 320/390 pt, light and dark; (2) tap: status, row
  // gone, Back → Today without the notice, words tomorrow / Learn more; (3) VoiceOver reads "Next 50
  // common words, Best next step, …" as one phrase, then after the tap the title and the status".
  it.each<[string, (item: string) => boolean]>([
    [
      'the row with its tag at 320 and 390 pt, light and dark',
      (i) =>
        /\b320\b/.test(i) &&
        /\b390\b/.test(i) &&
        /light and dark/i.test(i) &&
        /Best next step/.test(i),
    ],
    [
      'the tap: the status, Back to Today without the notice, the words tomorrow or in Learn more',
      (i) =>
        /\bAdded\b|\bstatus\b/i.test(i) &&
        /\bBack\b/.test(i) &&
        /\bnotice\b|\bnote\b/i.test(i) &&
        /\btomorrow\b|\bLearn (?:5 )?more\b/i.test(i),
    ],
    [
      'VoiceOver reads the row as one phrase, then the title and the status after the tap',
      (i) =>
        /VoiceOver/.test(i) &&
        /Best next step/.test(i) &&
        /\btitle\b/i.test(i) &&
        /\bstatus\b|\bAdded\b/i.test(i),
    ],
  ])('an item checks %s', (_, check) => {
    expect(items.some(check)).toBe(true);
  });
});
