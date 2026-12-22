import { describe, expect, it } from 'vitest';

// Acceptance, plan.md step 3 ("Docs"): README (Word list: the level; rounds: the chip), iPhone
// checklist (Word list chips light/dark; panel chip after a level-up, not after a wrong answer, not
// in practice). plan.md "Word list row (R1 N4)": it shows the level NOW, "which after a lapse can
// be below the best level that counted for steps; README says so". request.md:84 (deliverable).
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const paragraphs = readme.split(/\n\s*\n/).map(flat);
const checklist = readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8');
/** Each checklist item ("- [ ] …", with its wrapped lines), flattened. */
const checks = checklist
  .split(/\n(?=\s*- \[[ x]\]|#)/)
  .filter((block) => /^\s*- \[[ x]\]/.test(block))
  .map(flat);

describe('README: the Word list level (plan step 3)', () => {
  const wordList = paragraphs.find((p) => p.startsWith('**Word list**')) ?? '';

  it('the Word list paragraph says each word shows its level', () => {
    expect(wordList).toMatch(/\blevel\b/i);
  });

  // plan R1 N4: the level now, which after a lapse can be below the best level that counts
  it('says the level shown is the level now, which can be below the best level that counts for steps', () => {
    expect(wordList).toMatch(/best level/i);
    expect(wordList).toMatch(/below|lower/i);
    expect(wordList).toMatch(/\bsteps?\b/i);
  });
});

describe('README: the answer-panel chip (plan step 3)', () => {
  const chip = paragraphs.filter(
    (p) => /answer panel/i.test(p) && /→/.test(p) && /\+1 step/.test(p),
  );

  it('describes the chip, e.g. "Build → Recall · +1 step", in the answer panel', () => {
    expect(chip.length).toBeGreaterThan(0);
  });

  // request.md:84 "nothing on a drop or in practice"
  it('says it shows only when the best level rises: not after a wrong answer, not in practice', () => {
    const text = chip.join(' ');
    expect(text).toMatch(/wrong/i);
    expect(text).toMatch(/practi[cs]e/i);
  });
});

describe('iPhone checklist (plan step 3)', () => {
  it('checks the Word list level chips in light and in dark', () => {
    const word = checks.filter((c) => /word list/i.test(c) && /level|chip/i.test(c));
    const both = word.some((c) => /light/i.test(c) && /dark/i.test(c));
    const split = word.some((c) => /light/i.test(c)) && word.some((c) => /dark/i.test(c));
    expect(both || split).toBe(true);
  });

  const panel = checks.filter((c) => /answer panel|chip/i.test(c) && /→|level/i.test(c));

  it('checks the panel chip after an answer that levels a word up', () => {
    expect(panel.some((c) => /level(s|led)? up|rais|ris/i.test(c))).toBe(true);
  });

  it('checks no chip after a wrong answer', () => {
    expect(panel.some((c) => /wrong/i.test(c))).toBe(true);
  });

  it('checks no chip in practice', () => {
    expect(panel.some((c) => /practi[cs]e/i.test(c))).toBe(true);
  });
});
