import { describe, expect, it } from 'vitest';

// Acceptance, M16 16.7 "Add words screen", plan Step 4 (README.md, docs/iphone-checklist.md).
// plan.md = .git/pr-cycle/feat__add-words/plan.r3.md. Sources:
// - milestone plan ripple-m13-16-plan.md:173-177 (16.7 … "Footnote as the mock-up. README."),
//   :268-270 (every part updates its README section and adds its iPhone checks).
// - design ripple-m13-16-design.md:68-71 "Add with AI (Share as CSV, ask an AI chat for words and
//   examples, import the reply). Adding nothing leaves days of reviews only; the streak still counts."
// - plan.md:82-85 (v1 Step 4: the README paragraph "on the notice and the screen (rows, AI steps,
//   footnote's facts, paused decks not counted, Next 50 common words comes later is NOT said)" and the
//   checklist's Milestone 16 items "notice and screen at 320/390, light/dark; VoiceOver rows; Share as
//   CSV opens the share sheet; Copy; each row's destination"); :32-33 the footnote; :121-125 (v2 F1:
//   the request, 50 common words with one example each); :130-134 with :167-172 (v2 F1, v3 C1, C2:
//   Import the file into the deck shared, nothing offered for archiving; or paste just the new
//   words); :141-142 and :175-176 (v2 F10, v3 N2: added words join tomorrow's new words, or Keep
//   going's Learn more once a day with rounds is done); :173-174 (v3 N1: "README says to check the
//   import report's count" for a word the chat repeats).
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
const README = read('../../README.md');
const today = README.split(/^## /m).find((s) => s.startsWith('Today')) ?? '';
const paragraphs = today.split(/\n\s*\n/).map(flat);
/** The Today section's paragraphs on the notice and the screen (one, or a run of them). */
const addWords = paragraphs.filter((p) => /\bAdd words\b|\bAdd with AI\b/.test(p)).join(' ');
const sentences = addWords.split(/(?<=[.!?])\s+/);
/** Whether one sentence of the paragraph matches every pattern. */
const inOneSentence = (...patterns: RegExp[]) =>
  sentences.some((s) => patterns.every((pattern) => pattern.test(s)));

describe('README: the Add words paragraph (plan v1 Step 4, v2 F10, v3 N1-N2)', () => {
  it.each<[string, RegExp[]]>([
    [
      'the notice says the decks have no new words left (plan.md:38-39)',
      [/\bno new words left\b/i],
    ],
    [
      'paused decks are not counted (plan.md:49, :83)',
      [/\bpaused\b/i, /\bnot\b|n't\b|\bnever\b|\bleft out\b|\bleaves? out\b|\bignor\w*|\bonly\b/i],
    ],
    ['the Back to front row (plan.md:84 "rows")', [/\bBack to front\b/]],
    ['… which opens Decks (milestone plan :174)', [/\bBack to front\b/, /\bDecks\b/]],
    ['the Import or paste a list row', [/\bImport or paste a list\b/]],
    ['the Starter decks row', [/\bStarter decks\b/]],
    ['the Add with AI row', [/\bAdd with AI\b/]],
    ['the step Copy the request (plan.md:121)', [/\bCopy the request\b/]],
    ['the step Share … as CSV (plan.md:128)', [/\bShare\b.*\bas CSV\b/]],
    ['the step Import the file (plan.md:130)', [/\bImport the file\b/]],
    ['the request asks for 50 words (plan.md:122)', [/\b50\b/, /\bwords?\b/i]],
    ['… each with an example sentence (plan.md:122-123)', [/\bexamples?\b/i]],
    [
      'the file goes back into the deck shared (plan.md:131, :171)',
      [/\b(?:same deck|deck you shared|Add to a deck)\b/i],
    ],
    [
      '… keeping progress, with nothing offered for archiving (plan.md:131-132, :171-172)',
      [/\bprogress\b/i, /\barchiv\w*/i],
    ],
    [
      'or just the new words are pasted (milestone plan :177; plan.md:133-134)',
      [/\bpaste\w*\b/i, /\bnew words\b/i],
    ],
    ['new words still come 5 at a time (plan.md:32)', [/\b5 at a time\b/]],
    ['… inside the daily goal (plan.md:32-33)', [/\bdaily goal\b/i]],
    ['adding nothing leaves days of just reviews (plan.md:33)', [/\b(?:just|only) reviews\b/i]],
    ['… and the streak still counts (plan.md:33)', [/\bstreak\b/i, /\bstill counts?\b/i]],
    [
      "added words join tomorrow's new words (plan.md:141, :175)",
      [/\btomorrow\b/i, /\bnew words\b/i],
    ],
    [
      "… or Keep going's Learn more once a day with rounds is done (plan.md:141-142, :176)",
      [/\bLearn (?:5 |N )?more\b/, /\bdone\b/i],
    ],
    [
      "a word the chat repeats becomes a second card: check the import's count (plan.md:173-174)",
      [/\b(?:second card|twice|again|duplicates?|repeat\w*)\b/i, /\bcount\b/i],
    ],
  ])('says %s, in one sentence', (_, patterns) => {
    expect(inOneSentence(...patterns)).toBe(true);
  });

  // plan.md:34 "The mock-up's first row, Next 50 common words, is 16.9's (not shown here)": 16.9b
  // shipped it, so the paragraph now names it (common-words-docs.acceptance checks how).
  it('describes the screen, naming Next 50 common words now 16.9b has shipped it', () => {
    expect(addWords).not.toBe('');
    expect(addWords).toMatch(/Next 50 common words/);
  });
});

describe('iPhone checklist: Milestone 16 Add words items (plan v1 Step 4)', () => {
  /** Every Milestone 16 checklist item about the notice or the screen, whitespace collapsed. */
  const items = flat(read('../../docs/iphone-checklist.md'))
    .split(/(?=- \[[ x]\] )/)
    .filter(
      (item) =>
        /Milestone 16/.test(item) && /\bAdd words\b|\bAdd with AI\b|no new words left/i.test(item),
    );
  const some = (check: (item: string) => boolean) => items.some(check);

  it.each<[string, (item: string) => boolean]>([
    [
      'the notice and the screen at 320 and 390 pt, light and dark',
      (i) =>
        /\b320\b/.test(i) &&
        /\b390\b/.test(i) &&
        /light and dark/i.test(i) &&
        /\bnotice\b/i.test(i),
    ],
    [
      'VoiceOver reading the rows',
      (i) =>
        /VoiceOver/.test(i) &&
        /\b(?:Back to front|Import or paste a list|Starter decks|Add with AI)\b/.test(i),
    ],
    [
      'Share as CSV opening the share sheet',
      (i) => /\bShare\b.*\bas CSV\b/.test(i) && /share sheet/i.test(i),
    ],
    ['Copy the request', (i) => /\bCopy the request\b/.test(i)],
    [
      "Back to front's destination, Decks",
      (i) => /\bBack to front\b/.test(i) && /\bDecks\b/.test(i),
    ],
    [
      "the Import rows' destination, Import",
      (i) =>
        /\bImport or paste a list\b/.test(i) &&
        /\bStarter decks\b/.test(i) &&
        /\bImport the file\b/.test(i),
    ],
  ])('an item checks %s', (_, check) => {
    expect(some(check)).toBe(true);
  });
});
