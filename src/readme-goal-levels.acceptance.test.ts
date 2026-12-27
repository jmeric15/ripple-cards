import { describe, expect, it } from 'vitest';

// Acceptance, intensity ladder IL2 (feat/goal-levels-screens) plan v2 Step 4: README and the iPhone
// checklist. request.md = .git/pr-cycle/feat__goal-levels-screens/request.md; mockup = that folder's
// mockup/ (OK'd, request.md:116). request.md:32-33 "Update README (the daily goal and first run) and
// docs/iphone-checklist.md in the parts that change them"; request.md:31 "Check designed dark mode,
// Reduce Motion, 320 px width and large text". Which paragraphs and items: plan v2 "Docs" (README
// :53, :64-65, :349, :381-382, :601; checklist :527-530, :791-794, :811 and the added checks). The
// facts pinned are request.md's and the mockup's; the wording is left to the implementer, so the
// patterns match facts (numbers and names in order), not sentences. The existing README tests the
// plan's B5 changes (three goals → six, "at most 10", the checklist's ends and "three") are not
// repeated here.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const checklist = readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8');
/** The README paragraph holding `marker`, whitespace flattened ('' if none). */
const paragraph = (marker: string) =>
  flat(readme.split(/\n\s*\n/).find((p) => flat(p).includes(marker)) ?? '');
/** The checklist items under `## heading`, each with its wrapped lines joined. */
const items = (heading: string) =>
  (checklist.split(/^## /m).find((s) => s.startsWith(`${heading}\n`)) ?? '')
    .split(/\n(?=\s*- \[ \]|\S)/)
    .filter((item) => /^\s*- \[ \]/.test(item))
    .map(flat);
const has = (list: string[], ...patterns: RegExp[]) =>
  list.filter((item) => patterns.every((p) => p.test(item)));
/** `a` and `b` in one clause (no full stop or semicolon between), either way round. */
const together = (a: string, b: string) => new RegExp(`${a}[^.;]{0,60}${b}|${b}[^.;]{0,60}${a}`);

// request.md:13-14 "Six daily goal levels, lightest first: Ultralight 5 min, Light 10, Regular 15,
// Keen 20, Intense 30, Hardcore 45"; mockup/Main.dc.html:58-63. In order, in one sentence.
const SIX_GOALS = /\b5\b[^.]*\b10\b[^.]*\b15\b[^.]*\b20\b[^.]*\b30\b[^.]*\b45[- ]?min/i;

describe('README: the six levels (IL2 plan Step 4)', () => {
  // request.md:13-14 (the six, by name and minutes) and "Regular 15 stays the default"; plan v2 Docs
  // README :53 "a Daily goal of 5, 10, 15, 20, 30 or 45 minutes, from Ultralight to Hardcore, default
  // 15 (Regular)"
  it('First run: the goal step offers 5 to 45 minutes, Ultralight to Hardcore, Regular 15 the default', () => {
    const firstRun = paragraph('**First run**');
    expect(firstRun).not.toBe('');
    expect(firstRun).toMatch(SIX_GOALS);
    expect(firstRun).toMatch(/\bUltralight\b/);
    expect(firstRun).toMatch(/\bHardcore\b/);
    expect(firstRun).toMatch(together('\\bdefault\\b', '\\bRegular\\b'));
  });

  // request.md:13-14; plan v2 Docs README :64-65 "(10, 15 or 20 minutes, default 15) → the six"
  it("the day's queue: the goal set in Settings is one of the six, 5 to 45 minutes", () => {
    const queue = paragraph('first time Ripple opens each day');
    expect(queue).not.toBe('');
    expect(queue).toMatch(SIX_GOALS);
  });

  // request.md:20-22 "Light, Regular and Keen behave exactly as now, at most 10 new words a day.
  // Ultralight's and the heavy levels' daily maximum comes from the estimates"; the maximums
  // mockup/Main.dc.html:58-63 (`max`: 5, 10, 10, 10, 15, 25); plan v2 Docs README :64-65 "each
  // level's most, 5 for Ultralight, 10 for Light, Regular and Keen, 15 for Intense, 25 for Hardcore"
  it.each([
    ['Ultralight', '5'],
    ['Keen', '10'],
    ['Intense', '15'],
    ['Hardcore', '25'],
  ])("the day's queue: %s's most new words a day, %s", (name, most) => {
    expect(paragraph('first time Ripple opens each day')).toMatch(
      together(`\\b${name}\\b`, `\\b${most}\\b`),
    );
  });

  // request.md:20-22 (only Light, Regular and Keen keep at most 10); plan v2 Docs README :349
  // "Review ahead: "at most 10 a day" → "at most the goal's most a day""
  it('Review ahead no longer says new words are at most 10 a day', () => {
    const ahead = paragraph('Review N cards ahead');
    expect(ahead).not.toBe('');
    expect(ahead).toMatch(/new words/);
    expect(ahead).not.toMatch(/at most (10|ten) a day/i);
  });

  // request.md:27-28 "the running-low notice (today/moreWordsRules.ts)" counts by the goal's typical
  // day; the typical days mockup/Main.dc.html:58-63 (`perDay`: 2, 4, 6, 9, 12, 19); plan v2 Docs
  // README :381-382 "about 2, 4, 6, 9, 12 or 19"
  it("running low: the goal's typical day is about 2, 4, 6, 9, 12 or 19 new words, for 5 to 45 minutes", () => {
    const low = paragraph('Three days before they run out');
    expect(low).not.toBe('');
    expect(low).toMatch(/\b2, 4, 6, 9, 12,? (or|and) 19\b/);
    expect(low).toMatch(/\b5, 10, 15, 20, 30,? (or|and) 45\b/);
  });

  // request.md:25-26 "Settings' Daily goal stepper steps through all six and shows the level's name";
  // request.md:23-24 "Intense and Hardcore say plainly that reviews grow"; plan v2 Docs README :601
  it('Settings: the Daily goal names the level, from Ultralight to Hardcore, and says reviews grow on Intense and Hardcore', () => {
    const settings = paragraph('**Settings** on Today');
    expect(settings).not.toBe('');
    expect(settings).toMatch(/\bUltralight\b/);
    expect(settings).toMatch(/\bIntense\b/);
    expect(settings).toMatch(/\bHardcore\b/);
    expect(settings).toMatch(/reviews[^.]*\bgrow|\bgrow[^.]*reviews/i);
  });
});

describe('iPhone checklist: the six levels (IL2 plan Step 4)', () => {
  // request.md:30 "VoiceOver reads each choice as one phrase, e.g. "Hardcore, 45 minutes, about 20
  // new words a day""; mockup/Main.dc.html:74; plan v2 Docs "rewrite :527-530 (VoiceOver phrase …)"
  it('First run: VoiceOver reads a choice as one phrase, "Hardcore, 45 minutes, …"', () => {
    expect(has(items('First run'), /VoiceOver/, /Hardcore, 45 minutes/)).not.toEqual([]);
  });

  // request.md:26 "must still fit and read well at 320 px and at large text"; request.md:31 "large
  // text"; plan v2 Docs "add: large text (first run and Settings)"
  it('First run: a large-text check of the goal step', () => {
    expect(has(items('First run'), /large text/i, /goal|card/i)).not.toEqual([]);
  });

  // request.md:31 "large text"; plan v2 Docs "add: large text (first run and Settings)"
  it('Settings: a large-text check of the Daily goal row', () => {
    expect(has(items('Settings'), /large text/i, /Daily goal/)).not.toEqual([]);
  });

  // request.md:31 "Check designed dark mode"; the reviews line and its icon are new on both screens
  // (mockup MainDark.dc.html, SettingsDark.dc.html); plan v2 Docs "dark mode of the reviews line and
  // icon"
  it('a dark-mode check of the reviews line and its icon', () => {
    const both = [...items('First run'), ...items('Settings')];
    expect(has(both, /\bdark\b/i, /\breviews?\b/i, /icon|arrow/i)).not.toEqual([]);
  });

  // request.md:31 "Reduce Motion"; plan v2 Docs "Reduce Motion (nothing animates on choosing)"
  it('First run: a Reduce Motion check of choosing a goal', () => {
    expect(has(items('First run'), /Reduce Motion/, /goal|choos/i)).not.toEqual([]);
  });

  // request.md:23-24 (Intense and Hardcore only); mockup/Settings.dc.html:73-74 (none at Regular, the
  // line at Hardcore); plan v2 Docs "Settings' reviews line at Intense and Hardcore and not at Keen"
  it('Settings: the reviews line shows at Intense and Hardcore and not at Keen', () => {
    expect(
      has(items('Settings'), /\bIntense\b/, /\bHardcore\b/, /\bKeen\b/, /reviews/i),
    ).not.toEqual([]);
  });

  // mockup/Settings.dc.html:21 the stepper under the text; plan v2 F4 "stacks at every width" and Docs
  // ":811 (stacked at every width)": the Milestone 17 check no longer has them side by side at 390
  it('Settings: the Daily goal stepper sits under its text at every width, never side by side', () => {
    const settings = items('Settings');
    expect(has(settings, /Daily goal/, /side by side/)).toEqual([]);
    expect(
      has(settings, /Daily goal/, /under its text/, /\b390\b|every width|all widths|any width/),
    ).not.toEqual([]);
  });
});
