import { describe, expect, it } from 'vitest';

// Acceptance, level practice LP2, plan.md Step 7 "Docs" (:62-68): README's Today section and
// docs/iphone-checklist.md for the nothing-due day's rows (Step 5) and the done rows' Practise (Step
// 6). request.md:31 "Update README's Today section and docs/iphone-checklist.md in the parts that
// change them"; Gate 1 G9 (:199-200) "Docs in the part that changes the behaviour they describe".
// What they must say comes from request.md (lines below); the wording is the implementer's, so only
// the user's own phrases are matched exactly ("Done · R of T right", "Practise ›"), else a loose
// pattern per claim.
const fs = (await import('node:fs' as string)) as { readFileSync: (p: URL, e: 'utf8') => string };
const doc = (path: string) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const flat = (s: string) => s.replace(/\s+/g, ' ');

const README = doc('../../README.md');
const todayStart = README.indexOf('\n## Today\n');
const TODAY = flat(README.slice(todayStart, README.indexOf('\n## ', todayStart + 1)));
const SENTENCES = TODAY.split(/(?<=[.;:])\s+/);
/** The checklist items, ticked or not. */
const ITEMS = flat(doc('../../docs/iphone-checklist.md')).split(/(?=- \[[ x]\] )/);

const NOTHING_DUE_DAY = /day with nothing due|nothing-due day/i;
const LEVEL_ROWS = /\brows?\b|Practise|Recognise\b.*\bBuild\b.*\bRecall\b.*\bMaster\b/;
// request.md:18 "Done · R of T right", in the user's words or with numbers.
const DONE_META = /Done · (R of T|\d+ of \d+) right/;
// Gate 1 G6 (request.md:193-194): no rows card when no level has words (e.g. all in a paused deck).
const NO_LEVEL_WORDS = /\bpaused\b|\barchived\b|\bno level\b|\bnone of\b/i;

describe("README's Today section (plan Step 7)", () => {
  // request.md:28 "On a day with nothing due, the rows show too, so every level can still be
  // practised."
  const at = SENTENCES.findIndex((s) => NOTHING_DUE_DAY.test(s) && LEVEL_ROWS.test(s));

  it('a sentence says a day with nothing due shows the level rows (request.md:28)', () => {
    expect(at, 'a sentence on the nothing-due day and its rows').toBeGreaterThanOrEqual(0);
  });

  // Gate 1 G6 (request.md:193-194) "the nothing-due day shows the rows card only when some level
  // has words"; plan Step 7 "with G6's exception: no rows when no level has words, e.g. all in a
  // paused deck".
  it('that sentence or the next gives the exception: no rows when no level has words (G6)', () => {
    expect(at).toBeGreaterThanOrEqual(0);
    expect(SENTENCES.slice(at, at + 2).join(' ')).toMatch(NO_LEVEL_WORDS);
  });

  // request.md:18-19 a done level "keeps its ✓ and 'Done · R of T right', and becomes a button
  // that opens practice".
  it('a sentence says a done row reads "Done · R of T right" and offers Practise (request.md:18)', () => {
    expect(SENTENCES.some((s) => DONE_META.test(s) && /Practise/.test(s))).toBe(true);
  });
});

describe('iPhone checklist (plan Step 7)', () => {
  // request.md:28; the checklist's level rows items name Practise › or the four levels in order.
  it("an item checks the nothing-due day's level rows (request.md:28)", () => {
    const rows =
      /Practise ›|Practise (Recognise|Build|Recall|Master)\b|Recognise\b.*\bBuild\b.*\bRecall\b.*\bMaster\b/;
    expect(
      ITEMS.some((i) => (NOTHING_DUE_DAY.test(i) || /Nothing due today/.test(i)) && rows.test(i)),
    ).toBe(true);
  });

  // request.md:18-19.
  it('an item checks a done row: "Done · R of T right" and its Practise (request.md:18)', () => {
    expect(ITEMS.some((i) => DONE_META.test(i) && /Practise/.test(i))).toBe(true);
  });

  // request.md:29 "VoiceOver reads each row as one phrase" ("Practise NAME — META", :155); plan v2
  // :14 "Practise Recognise — done, 11 of 12 right".
  it('an item checks VoiceOver on a done row: "Practise <Level> — done, R of T right" (request.md:29)', () => {
    const phrase = /Practise (Recognise|Build|Recall|Master) — done, (R|\d+) of (T|\d+) right/;
    expect(ITEMS.some((i) => /VoiceOver/.test(i) && phrase.test(i))).toBe(true);
  });

  // LP2 Gate 1 G13 (request.md:221-223) "one look for every done Recognise/Build/Recall/Master row":
  // a done Recognise row no longer reads its games, so the checklist's phrase for it at bbbb2ac
  // ("Recognise — Choice · Swipe, done, 9 of 11 right") goes, as :31 updates the parts that change.
  it("no item still gives a done Recognise row's old phrase with its games (G13)", () => {
    const stale = ITEMS.filter((i) => /Recognise — Choice · Swipe, done/.test(i));
    expect(stale.map((i) => i.slice(0, 90))).toEqual([]);
  });
});
