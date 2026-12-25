import { describe, expect, it } from 'vitest';

// Acceptance, plan v2 Step 2 "Docs". Q7 (ripple-m13-16-plan.md:249): "drop it, streak pill onto
// the Today line"; milestone entry 14.4b (:111-112): "The streak pill moves onto the Today line;
// Day complete shows there." The mock-up: Words mastered first, then "Today · 36 cards left · 13
// min", then the rows; no date, no band. README: Today opens with Words mastered; no band or date;
// the streak paragraph "A streak pill on the Today line"; Day complete's card under it; the
// nothing-due shortcuts under the Today line and its Nothing due card. Checklist: the items Step 2
// lists (:23, :40-46, :47, :72, :86-87, :124, :283), and plan Testing's iPhone check at 320, 390
// and 430 pt of the streak row's place and of the ledge's clearance (M14 items say "Milestone 14").
const fs = (await import('node:fs' as string)) as { readFileSync: (p: URL, e: 'utf8') => string };
const doc = (path: string) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const flat = (s: string) => s.replace(/\s+/g, ' ');

const README = doc('../../README.md');
const todayStart = README.indexOf('\n## Today\n');
const TODAY_SECTION = README.slice(todayStart, README.indexOf('\n## ', todayStart + 1));
const PARAGRAPHS = TODAY_SECTION.split(/\n\s*\n/).map(flat);
const SENTENCES = PARAGRAPHS.flatMap((p) => p.split(/(?<=[.!?])\s+(?=[A-Z*"“])/));
// Each check with its wrapped continuation lines joined, so a wrapped item reads as one.
const ITEMS = doc('../../docs/iphone-checklist.md')
  .split(/\n(?=\s*- \[ \]|\S)/)
  .filter((item) => /^\s*- \[ \]/.test(item))
  .map(flat);
const checks = (...patterns: RegExp[]) => ITEMS.filter((i) => patterns.every((p) => p.test(i)));

/** "the Today line", "the **Today** line". */
const TODAY_LINE = /\bthe \*{0,2}Today\*{0,2} line\b/;
const BAND = /\bband\b/i;
// Round done's stop moment keeps its own teal band (colour-roles-docs.acceptance's STOP_REACHED).
const STOP_REACHED = /You reached|Pip cheering|teal band/;
/** The paragraph gap-days-docs and streak-freeze-docs find by "streak pill". */
const STREAK = PARAGRAPHS.find((p) => /streak pill/.test(p)) ?? '';

describe('README Today section (plan Step 2)', () => {
  it("no sentence names Today's band (Round done's teal band stays)", () => {
    expect(SENTENCES.filter((s) => BAND.test(s) && !STOP_REACHED.test(s))).toEqual([]);
  });

  it('no date line: no "Wednesday 23 December", no "· day 82"', () => {
    expect(flat(TODAY_SECTION)).not.toMatch(/Wednesday 23 December|· day \d+|\bdate line\b/);
  });

  it('Today opens with Words mastered', () => {
    expect(flat(TODAY_SECTION)).toMatch(/Today opens with \*{0,2}Words mastered\b/);
  });

  it('the streak paragraph puts the streak pill on the Today line', () => {
    expect(STREAK).toMatch(new RegExp(`streak pill[^.]*${TODAY_LINE.source}`));
    expect(STREAK).not.toMatch(BAND);
  });

  // Decision 5 and "What the user gets": the "Day complete!" card sits under the Today line (named
  // in the sentence or the one before it: "… under it").
  it('"Day complete!" is a card under the Today line', () => {
    const under = (s: string, i: number) =>
      /Day complete!/.test(s) &&
      /\bcard\b/.test(s) &&
      /\b(under|below)\b/.test(s) &&
      !BAND.test(s) &&
      TODAY_LINE.test(`${SENTENCES[i - 1] ?? ''} ${s}`);
    expect(SENTENCES.filter(under)).not.toEqual([]);
  });

  // Decision 6, nothing-due order: Words mastered, the Today section, paused line, Since, shortcuts.
  it('on a nothing-due day the shortcuts sit under the Today line and its Nothing due card', () => {
    const card = /Nothing due( today)?\*{0,2} card/;
    const nothingDue = (s: string) =>
      /shortcuts|they sit/.test(s) &&
      /nothing due/i.test(s) &&
      (TODAY_LINE.test(s) || card.test(s));
    expect(SENTENCES.filter(nothingDue)).not.toEqual([]);
  });

  // Decision 7 cr1-2: job-card-docs finds the Today line wording. Passes at base too.
  it('[guard] one paragraph: the Today line, then the rows, then the shortcuts', () => {
    const line = /Today\*\* line[\s\S]*\brows\b[\s\S]*shortcuts/;
    expect(PARAGRAPHS.filter((p) => line.test(p))).not.toEqual([]);
  });

  // B8: gap-days-docs and streak-freeze-docs read this paragraph. Passes at base too.
  it('[guard] the streak paragraph keeps "streak pill" and the forgiven line', () => {
    expect(STREAK).toMatch(/1 missed day forgiven/);
  });
});

describe('iPhone checklist (plan Step 2)', () => {
  it('no item checks the date line\'s "· day N"', () => {
    expect(checks(/· day N|\bdate line\b/)).toEqual([]);
  });

  it("no item names Today's band (Round done's teal band stays)", () => {
    expect(ITEMS.filter((i) => BAND.test(i) && !STOP_REACHED.test(i))).toEqual([]);
  });

  // :23 "the top of Today under the status bar is Words mastered".
  it('Words mastered starts just under the status bar, clear of the notch', () => {
    expect(checks(/Words mastered/, /status bar/, /notch|Dynamic Island/)).not.toEqual([]);
  });

  // :47 "first on Today".
  it('Words mastered sits first on Today, not under a band', () => {
    const first = checks(/Milestone 14/, /Words mastered[^.]*\bfirst\b/);
    expect(first.filter((i) => !BAND.test(i))).not.toEqual([]);
  });

  // :40-46 "the band items become the Today line's streak pill".
  it('the streak pill on the Today line', () => {
    expect(checks(/streak pill/, /\bToday\*{0,2} line\b/)).not.toEqual([]);
  });

  // Plan Testing: "an iPhone check at 320, 390 and 430 pt" of the streak row's fixed place.
  it("Milestone 14: the streak row's place at 320, 390 and 430 pt", () => {
    expect(checks(/Milestone 14/, /streak/, /\b320\b/, /\b390\b/, /\b430\b/)).not.toEqual([]);
  });

  // Plan Testing and Decision 5: the ledge's clearance above the rows card.
  it("Milestone 14: the Day complete card's ledge clears the card of rows", () => {
    const clear = /\bclear|\bgap\b|\btouch/i;
    expect(checks(/Milestone 14/, /Day complete/, /\bledge\b/, clear)).not.toEqual([]);
  });

  // :86 "Day complete card": the confetti from its card, uncut, with no band.
  it('on Day complete the confetti bursts from its card without being cut off', () => {
    const items = checks(/confetti/, /Day complete/, /cut off|clipped/);
    expect(items.filter((i) => !BAND.test(i))).not.toEqual([]);
  });

  // :283 "the forgiven line under the Today line".
  it('the forgiven line sits under the Today line', () => {
    const place = /\bToday\*{0,2} line\b|beside the (streak )?pill|streak row/;
    expect(checks(/1 missed day forgiven/, place)).not.toEqual([]);
  });

  // Decision 6: VoiceOver reads "N-day streak", flame silent. Passes at base too (:43).
  it('[guard] VoiceOver reads "N-day streak" as one phrase, without "fire"', () => {
    expect(checks(/VoiceOver/, /N-day streak/, /fire/)).not.toEqual([]);
  });
});
