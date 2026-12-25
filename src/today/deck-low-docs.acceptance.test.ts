import { describe, expect, it } from 'vitest';

// Acceptance, M16 16.8 "A deck running low", plan Step 3 (README.md, docs/iphone-checklist.md).
// plan.md = .git/pr-cycle/feat__deck-low/plan.r1.md. Sources:
// - design ripple-m13-16-design.md:66 "Three days before: the New words row says "8 left in Spanish
//   basics" and a notice offers **Add words**"; milestone plan ripple-m13-16-plan.md:178-180
//   ("… ≤ 3 → the row says …"), :268-270 (every part updates its README section and adds its
//   iPhone checks).
// - plan.md:79-81 (Step 3: "README's first Add words paragraph gains the low case (one sentence),
//   and the deferred 16.7b r2 NOTE: "for a word imported without ids". Checklist: 2 Milestone 16
//   items (row + notice at 320/390, light/dark; VoiceOver reads the bold deck name in the line)");
//   :28-29 (16.7 handoff: extend the two Add words paragraphs "rather than adding a third that
//   repeats them"); :34-37 (the deferred NOTE: "Reword to "for a word imported without ids"").
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
const README = read('../../README.md');
const today = README.split(/^## /m).find((s) => s.startsWith('Today')) ?? '';
const paragraphs = today.split(/\n\s*\n/).map(flat);
const ADD_WORDS = /\bAdd words\b|\bAdd with AI\b|\bruns? out of new words\b/i;
/** The first Add words paragraph: the one on the notice, which says "no new words left". */
const first = paragraphs.find((p) => /\bAdd words\b/.test(p) && /no new words left/i.test(p)) ?? '';
const sentences = first.split(/(?<=[.!?])\s+/);
const inOneSentence = (...patterns: RegExp[]) =>
  sentences.some((s) => patterns.every((pattern) => pattern.test(s)));

describe('README: the low case in the first Add words paragraph (plan.md:79-80)', () => {
  it('finds the paragraph', () => {
    expect(first).not.toBe('');
  });

  it.each<[string, RegExp[]]>([
    [
      'the notice says the deck runs out of new words (mock-up DayLow; plan.md:61-63)',
      [/\bruns? out of new words\b/i],
    ],
    [
      '… when 3 days or fewer are left (design :66 "Three days before"; milestone plan :178 "≤ 3")',
      [/\bruns? out of new words\b/i, /\b(?:3|three) days\b/i],
    ],
    [
      'the New words row says what is left (design :66; plan.md:64-66)',
      [/\bNew words row\b/i, /\bleft in\b|\bnew words? left\b/i],
    ],
  ])('says %s, in one sentence', (_, patterns) => {
    expect(inOneSentence(...patterns)).toBe(true);
  });

  // plan.md:28-29: extend the two Add words paragraphs, no third repeating them.
  it('keeps the Add words text to its two paragraphs', () => {
    expect(paragraphs.filter((p) => ADD_WORDS.test(p))).toHaveLength(2);
  });
});

describe('README: the deferred Add with AI wording (plan.md:34-37, :80)', () => {
  it('says "for a word imported without ids", not "in a deck imported without ids"', () => {
    const flatReadme = flat(README);
    expect(flatReadme).toContain('for a word imported without ids');
    expect(flatReadme).not.toContain('in a deck imported without ids');
  });
});

describe('iPhone checklist: Milestone 16 running-low items (plan.md:80-81)', () => {
  /** Every Milestone 16 checklist item about the low line or notice, whitespace collapsed. */
  const items = flat(read('../../docs/iphone-checklist.md'))
    .split(/(?=- \[[ x]\] )/)
    .filter(
      (item) => /Milestone 16/.test(item) && /\bruns? out of new words\b|\bleft in\b/i.test(item),
    );
  const some = (check: (item: string) => boolean) => items.some(check);

  it.each<[string, (item: string) => boolean]>([
    [
      'the New words row and the notice at 320 and 390 pt, light and dark',
      (i) =>
        /\b320\b/.test(i) &&
        /\b390\b/.test(i) &&
        /light and dark/i.test(i) &&
        /\bleft in\b|\bNew words row\b/i.test(i) &&
        /\bruns? out of new words\b|\bnotice\b/i.test(i),
    ],
    [
      "VoiceOver reading the notice's line with its bold deck name",
      (i) =>
        /VoiceOver/.test(i) &&
        /\bruns? out of new words\b/i.test(i) &&
        /\bbold\b|\bdeck(?:'s)? name\b/i.test(i),
    ],
  ])('an item checks %s', (_, check) => {
    expect(some(check)).toBe(true);
  });
});
