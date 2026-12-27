import { describe, expect, it } from 'vitest';

// Acceptance, level practice LP1b, plan.md Step 4 "Docs" (:128-130): README's Today section and
// docs/iphone-checklist.md for the rows and practice LP1b shows. request.md:31 "Update README's
// Today section and docs/iphone-checklist.md in the parts that change them"; Gate 1 G9
// (request.md:199-200): "Docs in the part that changes the behaviour they describe" (LP1a, inert,
// changes none). What they must say comes from request.md (line numbers below); the wording is
// the implementer's, so only the user's own phrases are matched exactly ("Nothing due · N words",
// "Practise ›", "No words here yet").
const fs = (await import('node:fs' as string)) as { readFileSync: (p: URL, e: 'utf8') => string };
const doc = (path: string) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const flat = (s: string) => s.replace(/\s+/g, ' ');
const LEVEL_ROWS = /Nothing due · (N|\d+) words|Practise ›|No words here yet/;

const README = doc('../../README.md');
const todayStart = README.indexOf('\n## Today\n');
const TODAY = README.slice(todayStart, README.indexOf('\n## ', todayStart + 1));
/** The Today section's paragraphs about the level rows LP1 adds, joined. */
const PARAGRAPHS = TODAY.split(/\n\s*\n/)
  .map(flat)
  .filter((p) => LEVEL_ROWS.test(p))
  .join(' ');
/** The checklist items (ticked or not) about the level rows LP1 adds. */
const ITEMS = flat(doc('../../docs/iphone-checklist.md'))
  .split(/(?=- \[[ x]\] )/)
  .filter((i) => LEVEL_ROWS.test(i) || /Practise (Recognise|Build|Recall|Master)\b/.test(i));
const IN_ORDER = /Recognise\b.*\bBuild\b.*\bRecall\b.*\bMaster\b/;

describe("README's Today section (plan Step 4)", () => {
  // README:123 at 37cc90a; request.md:13-14 "lists … every day … whatever is queued" ends it.
  it('no longer says a level with nothing due has no round', () => {
    expect(flat(TODAY)).not.toMatch(/a level with nothing due has no round/i);
  });

  it.each([
    ['the four levels every day (request.md:13)', /every day/i],
    ['in order: Recognise, Build, Recall, Master (:13)', IN_ORDER],
    ['"Nothing due · N words" (:17)', /Nothing due · (N|\d+) words/],
    ['"Practise ›" (:17)', /Practise ›/],
    ['"No words here yet" (:20)', /No words here yet/],
    ['practice plays up to 10 words (:23)', /up to 10\b/],
    ['hardest first (:24)', /hardest/i],
    ["in the level's own games (:24)", /\bgames?\b/i],
    ['practice saves nothing (:25)', /saves nothing|nothing is saved|isn't saved|not saved/i],
    ['it never counts towards the streak (:26)', /streak/i],
    ['or Day complete (:26)', /Day complete/i],
  ])("the level rows' paragraphs say %s", (_, pattern) => {
    expect(PARAGRAPHS).toMatch(pattern);
  });

  // request.md:21-22 "A level whose few due cards joined another level's round … still offers
  // Practise", in one sentence.
  it('a sentence says a level whose due cards joined another round still offers Practise', () => {
    const sentences = PARAGRAPHS.split(/(?<=[.;:])\s+/);
    expect(sentences.some((s) => /\bjoin/i.test(s) && /Practise/.test(s))).toBe(true);
  });
});

describe('iPhone checklist (plan Step 4)', () => {
  it.each([
    ['the four levels every day, in order (request.md:13-14)', IN_ORDER],
    // request.md:29 "VoiceOver reads each row as one phrase, e.g. 'Practise Recall — nothing due,
    // 9 words'"
    [
      'VoiceOver reads a row as one phrase (:29)',
      /^(?=.*VoiceOver).*Practise \w+ — nothing due, \d+ words/,
    ],
    ['practice saves nothing (:25)', /saves nothing|nothing is saved|nothing saved|not saved/i],
    // request.md:29-30 "Check designed dark mode, Reduce Motion, 320 px width and large text."
    ['dark mode (:29-30)', /\bdark\b/i],
    ['Reduce Motion (:29-30)', /Reduce Motion/],
    ['320 wide (:29-30)', /\b320\s?(pt|px)\b/],
    ['large text (:29-30)', /large (text|Dynamic Type)/i],
  ])('an item on the level rows checks %s', (_, pattern) => {
    expect(ITEMS.some((i) => pattern.test(i))).toBe(true);
  });
});
