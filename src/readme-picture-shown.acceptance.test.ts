import { describe, expect, it } from 'vitest';

// Acceptance, 18.4 plan v3 Step 5 (Docs); lands with Step 5. Sources, cited as:
// - request.md:18 "add, show and back up a picture per card"; request.md:80-81 (Q6) "Pictures show":
//   "with the meaning only"; request.md:62-64 approved the milestone plan.
// - milestone:N = .git/ripple-m17-20-plan.md line N: 296-299 "Shown with the meaning: under the
//   meaning on Meet's intro card, in the answer panel after every answer, on Flip's back. A
//   back-to-front card shows it with its prompt … Never with a forward card's prompt"; 299 "a small
//   picture mark on words that have one"; 309 "README and checklist"; 312 "M18 iPhone checks: …
//   pictures in dark mode, VoiceOver reads the alt text".
// Loose on wording, as src/readme-card-picture.acceptance.test.ts is. The Word list mark's two tests
// moved to 18.4b feat/picture-mark with the mark.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const paragraphs = read('../README.md')
  .split(/\n\s*\n/)
  .map(flat);
const sentencesOf = (paragraph: string) => paragraph.split(/(?<=[.!?])\s+/);
/** The checklist's Milestone 18 items, each on one line. */
const m18 = read('../docs/iphone-checklist.md')
  .split(/\n(?=\s*- \[ \])/)
  .map(flat)
  .filter((item) => item.includes('Milestone 18'));
const anyItem = (...patterns: RegExp[]) =>
  m18.some((item) => patterns.every((pattern) => pattern.test(item)));
const ROUND = /\brounds?\b/i; // not "rounded" (the form's frame item)

describe('README: where a round shows a word’s picture (milestone:296-299)', () => {
  const inRounds =
    paragraphs.find((p) => /picture/i.test(p) && /answer panel/i.test(p) && ROUND.test(p)) ?? '';

  it('says it shows with the meaning: the answer panel, a flip card’s back, a back-to-front prompt', () => {
    expect(inRounds).not.toBe('');
    expect(inRounds).toMatch(/meaning/i);
    expect(inRounds).toMatch(/flip/i);
    expect(inRounds).toMatch(/back[ -]to[ -]front/i);
  });

  it('says it never shows where it would give the answer away', () => {
    expect(
      sentencesOf(inRounds).some(
        (s) => /\b(never|not)\b|n't/i.test(s) && /\b(question|prompt|options?|answer)\b/i.test(s),
      ),
    ).toBe(true);
  });
});

describe('iPhone checklist: the Milestone 18 checks of pictures shown (milestone:309, 312)', () => {
  it('checks pictures in a round in dark mode', () => {
    expect(anyItem(ROUND, /picture/i, /dark/i)).toBe(true);
  });

  it('checks VoiceOver reads a round’s picture', () => {
    expect(anyItem(ROUND, /picture/i, /VoiceOver/)).toBe(true);
  });
});
