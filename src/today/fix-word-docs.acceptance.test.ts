import { describe, expect, it } from 'vitest';

// Acceptance, 16.1 plan v3 Step 3 (docs and fold-ins). The note's README paragraph and its 320 pt
// checklist item are in leech-docs.acceptance (changed for 16.1); this file covers the rest.
// Sources (abbreviations used below):
// - request.md:25-27 → design.md:61-64 "Stuck words come first in their level's round"; ms =
//   ripple-m13-16-plan.md:155-158 (16.1 "… stuck words lead their stage in each level round …
//   README"), :269-270 ("Every part updates the README section it changes and adds its iPhone
//   checks to docs/iphone-checklist.md").
// - request.md:88-91 (process rule 2) "fold the worthwhile ones into the next part" → 15.8b's
//   deferred NOTEs (pr-cycle/feat__own-pace-rows/decisions.md:46-53): F1, F2, F4.
// - plan = pr-cycle/feat__fix-word/plan.md v3 Step 3 (:66-77), "Tests" (:95).
// Wording is the writer's: each case reads the facts, not the sentence.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const readmeRaw = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');
const checklistRaw = readFileSync(
  new URL('../../docs/iphone-checklist.md', import.meta.url),
  'utf8',
);
const todayScreen = readFileSync(new URL('./TodayScreen.tsx', import.meta.url), 'utf8');
/** README's paragraphs, each flattened. */
const paragraphs = () => readmeRaw.split(/\n\s*\n/).map(flat);
/** Every checklist item, its wrapped lines joined. */
const allItems = () =>
  checklistRaw
    .split(/\n(?=\s*- \[ \]|\S)/)
    .filter((item) => /^\s*- \[ \]/.test(item))
    .map(flat);
const has = (list: string[], ...patterns: RegExp[]) =>
  list.filter((item) => patterns.every((p) => p.test(item)));

describe('README: stuck words (plan Step 3)', () => {
  // design.md:64 "Stuck words come first in their level's round"; ms:158 "stuck words lead their
  // stage in each level round … README"; plan Step 3 (:70) "stuck words come first in their stage
  // of each level round"
  it('says stuck words come first in their stage of each round', () => {
    expect(has(paragraphs(), /\bstuck\b/i, /\bfirst\b|\blead\b/i, /\bstage\b/i)).not.toEqual([]);
  });

  // plan Step 3 (:67-68) "in the games with Edit word (not Swipe true or false, Matching or flip
  // cards)" (plan Step 2 :44-47, r1 F2 and r2 F2: Swipe has no Edit word, Flip no panel)
  it('the Fix this word paragraph names the games without it: Swipe true or false, Matching and flip cards', () => {
    const fix = has(paragraphs(), /\*\*Fix this word\*\*/);
    expect(fix, 'a README paragraph naming **Fix this word**').not.toEqual([]);
    expect(has(fix, /Swipe true or false/i, /Matching/i, /flip cards?/i)).not.toEqual([]);
  });

  // plan Step 3 (:68) "a word missed for the 4th time (misses after its first answer)" — the count
  // is schedule.lapses (plan A1), which leaves out a miss on a word's first answer
  it('says the misses counted are those after its first answer', () => {
    expect(
      has(paragraphs(), /\*\*Fix this word\*\*/, /\bafter (its|the|a word's) first answer\b/i),
    ).not.toEqual([]);
  });

  // ms:155 "replaces `LEECH_LAPSES` 6"; plan Step 2 (:56-57) "The old nudge line … goes"
  it('no longer describes the old nudge at 6 misses', () => {
    expect(has(paragraphs(), /You keep missing this word/)).toEqual([]);
    expect(has(paragraphs(), /\b(6|six) or more times\b/i)).toEqual([]);
  });
});

describe('iPhone checklist: stuck words (plan Step 3)', () => {
  // plan Step 3 (:71-74) "VoiceOver on Next reads the result and the note" (plan Step 2 :54-55;
  // A10 unverified on an iPhone); ms:269-270
  it('a Milestone 16 check: VoiceOver on Next reads the result and then the note', () => {
    expect(
      has(allItems(), /Milestone 16/, /VoiceOver/, /\bNext\b/, /\bresult\b/i, /\bnote\b/i),
    ).not.toEqual([]);
  });

  // design.md:64 "Stuck words come first in their level's round"; plan Step 3 (:73-74) "a stuck
  // word comes first in its stage"
  it('a Milestone 16 check: a stuck word comes first in its stage', () => {
    expect(
      has(
        allItems(),
        /Milestone 16/,
        /\bstuck\b|\b(4th|fourth) miss\b/i,
        /\bfirst\b/i,
        /\bstage\b/i,
      ),
    ).not.toEqual([]);
  });

  // plan Step 3 (:71) "the Milestone 8 nudge item (:334-337) rewritten as a Milestone 16 item"
  it('drops the Milestone 8 nudge check', () => {
    expect(has(allItems(), /You keep missing|sixth time/i)).toEqual([]);
  });
});

describe('15.8b fold-ins (plan Step 3; request.md:88-91)', () => {
  // 15.8b F2 (decisions.md:49-51) '"fewer than 21 answers" is wrong at exactly 20 … say "fewer
  // than 20"'; plan Step 3 (:75) checklist own-pace items say "fewer than 20 answers"
  it('the Milestone 15 fresh-install check says fewer than 20 answers, not 21', () => {
    const items = allItems();
    expect(has(items, /Milestone 15/, /fresh install/i, /\bfewer than 20 answers\b/)).not.toEqual(
      [],
    );
    expect(has(items, /\bfewer than 21 answers\b/)).toEqual([]);
  });

  // 15.8b F1 (decisions.md:47-48) '"the row's minutes change" can't show on a small row … say "with
  // 10 or more Recognise cards due" or compare with cards × your pace'; plan Step 3 (:75-76) "with
  // 10 or more Recognise cards due, … about cards × your own time a card"
  it('the Milestone 15 own-pace check needs 10 or more Recognise cards due, at about cards × your own time a card', () => {
    expect(
      has(
        allItems(),
        /Milestone 15/,
        /\b10 or more Recognise cards\b[^.]*\bdue\b/i,
        /\bown time (a|per|for each) card\b/i,
      ),
    ).not.toEqual([]);
  });

  // 15.8b F4 (decisions.md:52-53) "the `pace` prop's doc names only the reason and Tomorrow; the
  // rows, the Today line and the empty day's note read it too"; plan Step 3 (:77)
  it("TodayView's `pace` prop doc names the rows, the Today line and the empty day's note too", () => {
    const at = todayScreen.indexOf('\n  pace: OwnPace;');
    expect(at, 'the pace prop').toBeGreaterThan(0);
    const before = todayScreen.slice(0, at);
    const doc = flat(before.slice(before.lastIndexOf('/**')));
    expect(doc).toMatch(/\*\/\s*$/); // the doc comment right above the prop
    expect(doc).toMatch(/\bTomorrow\b/);
    expect(doc).toMatch(/\brows\b/i);
    expect(doc).toMatch(/\bToday line\b/i);
    expect(doc).toMatch(/\bempty day\b/i);
  });
});
