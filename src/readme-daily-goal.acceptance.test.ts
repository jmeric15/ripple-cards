import { describe, expect, it } from 'vitest';

// Acceptance, 15.5a plan.md Step 5 (:96-105), docs only for the words that step says change.
// plan.md:97-99 "README: the queue paragraph (goal fills, 5 at a time, at most 10, no backlog; the
// setting picks the goal by band until the Daily goal setting; a stored 0 now gets new words, so
// idle days with words left count as missed, r1 F2) and … :412; the Settings raise sentence
// (:452-456: raising into a higher band adds the words the longer goal leaves room for, r1 F3)".
// plan.md:100-102 "Checklist: … the Milestone 4 raise items (:595-600) rewritten for bands (r1 F3);
// the 15.2b note at iphone-checklist.md:268 ('(up to 10 a day, while new words are left)')".
// Bands: plan gate answer 3 (request.md:49-51) "0–4 → 10 min, 5–10 → 15 min, 11+ → 20 min (a stored
// 0 starts getting new words)". Design :48 "5 at a time …, at most 10 a day".
//
// 15.5b plan Step 5 (plan.md:101-117): the docs name the **Daily goal** setting (10, 15 or 20
// minutes, default 15: design :43; request.md:49-51) in place of New cards per day, an earlier New
// cards per day carrying over as its goal (request.md:49-51 answer 3); the band assertions here go
// for goal ones (plan.md:115-116). no-band-docs.acceptance's rule holds: no "band" in README's
// ## Today or in any checklist item (plan.md:116-117).
//
// 15.6 plan v2 Step 4 (feat/goal-first-run, r1 F3): Settings' Daily goal row shows the chosen goal's
// estimate (design :44-45), so "README Settings: the row shows the chosen goal's estimate.
// Checklist Settings: the estimate under Daily goal changes with − and +."
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const readmeRaw = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const checklistRaw = readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8');
/** The README paragraph holding `marker`, whitespace flattened ('' if none). */
const paragraph = (marker: string) =>
  flat(readmeRaw.split(/\n\s*\n/).find((p) => flat(p).includes(marker)) ?? '');
const section = (heading: string) =>
  flat(checklistRaw.split(/^## /m).find((s) => s.startsWith(heading)) ?? '');
const BAND = /\bband\b/i;
/** README's ## heading section, whitespace flattened. */
const readmeSection = (heading: string) =>
  flat(readmeRaw.split(/^## /m).find((s) => s.startsWith(`${heading}\n`)) ?? '');
/** The checklist items under `heading`, each with its wrapped lines joined. */
const items = (heading: string) =>
  (checklistRaw.split(/^## /m).find((s) => s.startsWith(heading)) ?? '')
    .split(/\n(?=\s*- \[ \]|\S)/)
    .filter((item) => /^\s*- \[ \]/.test(item))
    .map(flat);
const allItems = () =>
  checklistRaw
    .split(/\n(?=\s*- \[ \]|\S)/)
    .filter((item) => /^\s*- \[ \]/.test(item))
    .map(flat);
const has = (list: string[], ...patterns: RegExp[]) =>
  list.filter((item) => patterns.every((p) => p.test(item)));
/** "10, 15 or 20 minutes" (or min), in that order. */
// IL2 (intensity ladder): the six levels, "5, 10, 15, 20, 30 or 45 min" in that order (was 10, 15
// or 20)
const SIX_GOALS = /\b5\b[^.]*\b10\b[^.]*\b15\b[^.]*\b20\b[^.]*\b30\b[^.]*\b45[- ]?min/i;

describe("README: the day's queue paragraph (plan Step 5)", () => {
  const queue = paragraph('first time Ripple opens each day');

  // plan.md:97 "goal fills, 5 at a time, at most 10, no backlog"; design :48
  it("says new words fill the goal 5 at a time, up to the goal's most, with no review backlog rule", () => {
    expect(queue).not.toBe('');
    expect(queue).toMatch(/goal/i);
    expect(queue).toMatch(/\b(5|five) at a time/i);
    // IL2: each level's most (5 for Ultralight … 25 for Hardcore), not 10 for every goal
    expect(queue).toMatch(/up to the goal's most a day/i);
    expect(queue).toMatch(/\b10 for Light, Regular and Keen\b/);
    // IL3 code round 1 F2: each level's own most, as the list of levels beside it would satisfy a
    // looser name-near-number check (README "5 for Ultralight … 25 for Hardcore")
    expect(queue).toMatch(/\b5 for Ultralight\b/);
    expect(queue).toMatch(/\b15 for Intense\b/);
    expect(queue).toMatch(/\b25\s+for Hardcore\b/);
    expect(queue).not.toMatch(/backlog/i);
  });

  // plan.md:97-98 "the setting picks the goal by band"; request.md:49-51 the three bands. (This
  // paragraph is in README's Today section, where no-band-docs.acceptance forbids the word "band".)
  // 15.5b plan.md:103-104: the paragraph drops "Until Settings shows the goal itself, New cards per
  // day picks it…" and says the goal is set in Settings, an earlier New cards per day carrying over
  // as its goal (was: New cards per day picks a 10, 15 or 20-minute goal by band)
  it('says the goal is set in Settings, and an earlier New cards per day carries over as its goal', () => {
    expect(queue).not.toContain('Until Settings shows the goal itself');
    expect(queue).not.toMatch(/New cards per day picks/);
    expect(queue).toMatch(/goal[^.]*\bSettings\b|\bSettings\b[^.]*goal/);
    expect(queue).toMatch(/New cards per day[^.]*carr(y|ies) over/i);
    expect(queue).not.toMatch(BAND);
  });

  // plan.md:98-99 (r1 F2) "a stored 0 now gets new words, so idle days with words left count as missed"
  it('says idle days with words left now count as missed', () => {
    expect(queue).toMatch(/missed/i);
  });
});

describe('README: pause and Settings paragraphs (plan Step 5)', () => {
  // plan.md:99 README :412 (a reopened deck's new words); plan.md:17-18 reopening a paused deck
  // follows the goal, so its new words no longer come "up to New cards per day"
  it('no longer says a reopened deck adds new words up to New cards per day', () => {
    const pause = paragraph('**Pause**');
    expect(pause).not.toBe('');
    expect(pause).not.toContain('new words up to New cards per day');
  });

  // plan.md:99-100 (r1 F3) "raising into a higher band adds the words the longer goal leaves room
  // for"; the old "up to the new count" no longer holds (5 → 6 adds nothing, plan.md:91-92)
  // 15.5b plan.md:105-107: Settings describes Daily goal, "a longer goal adding today's words
  // straight away, a shorter one keeping them, and drops the band sentences" (was: raising adds words
  // only when it moves into a higher band)
  it('says a longer goal adds words to today straight away, and has no band sentences', () => {
    const settings = paragraph('**Settings**');
    expect(settings).not.toContain('up to the new count');
    expect(settings).toMatch(
      /longer goal[^.]*today[^.]*straight away|longer goal[^.]*straight away[^.]*today/i,
    );
    expect(readmeSection('Settings')).not.toMatch(BAND);
  });
});

// Acceptance, 15.5b plan Step 5
describe('README: the Daily goal setting (15.5b plan Step 5)', () => {
  // Acceptance, 15.5b plan Step 5: plan.md:105 ":111 and :141 'raising New cards per day' → 'a
  // longer daily goal'"
  it('says "a longer daily goal" where it said "raising New cards per day"', () => {
    expect(flat(readmeRaw)).not.toMatch(/raising New cards per day/i);
    expect(paragraph("not in the day's queue")).toMatch(/a longer daily goal/);
    expect(paragraph('Between rounds the rows can regroup')).toMatch(/a longer daily goal/);
  });

  // Acceptance, 15.5b plan Step 5: plan.md:105-107 "Settings (:451-467) describes Daily goal (10,
  // 15 or 20 min, − and +) …, a shorter one keeping them"
  it("Settings describes Daily goal (5 to 45 min, − and +), and a shorter goal keeps today's words", () => {
    const settings = paragraph('**Settings**');
    expect(settings).toMatch(/Daily goal/);
    expect(settings).toMatch(SIX_GOALS);
    expect(settings).toMatch(/− and \+/);
    expect(settings).toMatch(/shorter[^.]*keeps/i);
    expect(settings).not.toMatch(/New cards per day \(0–50/);
  });
});

describe('iPhone checklist (plan Step 5)', () => {
  // plan.md:100-102 and the 15.2b handoff (plan.md:156-160): the Test it first line gains
  // "(up to 10 a day, while new words are left)"
  it('Test it first: a known word brings in a new one "(up to 10 a day, while new words are left)"', () => {
    expect(section('Test it first')).toContain('(up to 10 a day, while new words are left)');
  });

  // plan.md:101 (r1 F3) the Milestone 4 raise items rewritten for bands: 10 → 12 no longer means
  // "2 more new words", and a stored 0 no longer gives a day with nothing new. The bands are named
  // by their minutes: no-band-docs.acceptance forbids the word "band" in any checklist item.
  // 15.5b plan.md:110-111: "the three Milestone 15 raise checks become goal checks (15 → 20 adds
  // words when reviews leave room; …)" (was: a raise item naming a 10, 15 or 20-min goal)
  it('Settings: the raise checks follow the goal, not "10 → 12 shows 2 more"', () => {
    const settings = section('Settings');
    expect(settings).not.toContain('say 10 → 12');
    expect(settings).not.toContain('shows 2 more new words');
    expect(settings).not.toContain('New cards per day was 0');
    const raise = has(
      items('Settings'),
      /Milestone 15/,
      /Daily goal/,
      /\b15\s*(→|to)\s*20\b/,
      /room/,
    );
    expect(raise.filter((item) => !BAND.test(item))).not.toEqual([]);
  });
});

// Acceptance, 15.5b plan Step 5
describe('iPhone checklist: the Daily goal (15.5b plan Step 5)', () => {
  // Acceptance, 15.5b plan Step 5: plan.md:109 "the VoiceOver check reads 'Daily goal, group' and
  // '15 min', ends at 10 and 20"
  // IL2: the value reads "Regular 15 min" and the ends are Ultralight 5 and Hardcore 45 (were "15
  // min", 10 and 20)
  it('Settings: VoiceOver reads "Daily goal, group" and "Regular 15 min", with the ends at 5 and 45', () => {
    const settings = items('Settings');
    expect(
      has(
        settings,
        /VoiceOver/,
        /"Daily goal, group"/,
        /"Regular 15 min"/,
        /Ultralight 5 min[^.]*Hardcore 45 min/,
      ),
    ).not.toEqual([]);
    expect(has(settings, /"New cards per day, group"/)).toEqual([]);
  });

  // Acceptance, 15.5b plan Step 5: plan.md:110-111 "10 → 15 on a finished day adds a More new words
  // row"
  it('Settings: 10 → 15 minutes on a finished day opens the New words row again', () => {
    const finished = has(
      items('Settings'),
      // LT2b (U2): the words open the New words row again (was a More new words row).
      /\b10\s*(→|to)\s*15\b/,
      /New words row again/,
    );
    expect(finished.filter((item) => !BAND.test(item))).not.toEqual([]);
    expect(has(items('Settings'), /raising New cards per day/i)).toEqual([]);
  });

  // Acceptance, 15.5b plan Step 5: plan.md:111-113 "the 'at 0' check becomes an upgrade check: after
  // updating, Daily goal shows the goal New cards per day gave (0–4 → 10, 5–10 → 15, 11+ → 20 min)
  // and today's rows don't change" (mapping: request.md:49-51)
  it('Settings: an upgrade check, Daily goal shows the goal New cards per day gave, rows unchanged', () => {
    const upgrade = has(
      items('Settings'),
      /updat/i,
      /Daily goal/,
      /New cards per day/,
      /\b0\s*(–|-|to)\s*4\b/,
      /\b5\s*(–|-|to)\s*10\b/,
      /\b11\b/,
      /\brows\b[^.]*(don't|do not|doesn't|does not|didn't) change|\brows\b[^.]*(unchanged|stay the same)/i,
    );
    expect(upgrade.filter((item) => !BAND.test(item))).not.toEqual([]);
    expect(has(items('Settings'), /with New cards per day at 0/)).toEqual([]);
  });

  // Acceptance, 15.5b plan Step 5: plan.md:113-114 "the Milestone 4 'three rows' check names Daily
  // goal; :132 'raising New cards per day' → 'a longer daily goal'"
  it('the Milestone 4 three-rows check names Daily goal, and the regroup check says "a longer daily goal"', () => {
    expect(has(items('Settings'), /Milestone 4/, /three rows/, /Daily goal/)).not.toEqual([]);
    expect(has(allItems(), /Milestone 14/, /a longer daily goal/, /regroup/)).not.toEqual([]);
    expect(has(allItems(), /raising New cards per day/i)).toEqual([]);
  });
});

// Acceptance, 15.6 plan v2 Step 4 (r1 F3): the whole describe is new.
describe("README and checklist: Settings shows the chosen goal's estimate (15.6 plan v2 Step 4)", () => {
  // plan v2 Step 4 "README Settings: the row shows the chosen goal's estimate"
  it("README's Settings section says the Daily goal row shows the chosen goal's estimate", () => {
    const settings = readmeSection('Settings');
    expect(settings).toMatch(/goal[^.]*\bestimate|\bestimate[^.]*goal/i);
  });

  // plan v2 Step 4 "Checklist Settings: the estimate under Daily goal changes with − and +"
  it('a checklist Settings item: the estimate under Daily goal changes with − and +', () => {
    expect(has(items('Settings'), /Daily goal/, /\bestimate/i, /−/, /\+/)).not.toEqual([]);
  });
});

// Acceptance, 15.7 plan v2 Step 3 (feat/new-words-why): the whole two describes below are new.
// Sources: design ripple-m13-16-design.md:50-52 "The New words row always says why: "5 new words ·
// Fits your 15-min goal", "No new words today · Reviews fill your 15-min goal", "New words wait
// until you've caught up""; milestone plan ripple-m13-16-plan.md:145-147; the approved mock-up
// DayFull (an inactive grey first row "No new words today" over "Reviews fill your 15-min goal").
// plan v2 Step 3: "README Today rows paragraph (:142-151): the New words row names its count and
// says "Fits your N-min goal"; when new words wait but the day has none, an inactive first row says
// "No new words today" over why (reviews fill the goal, or catching up). Checklist (Today section):
// Milestone 15 checks for the three lines and the off row in light and dark, VoiceOver reading it
// as one phrase."
const FITS = /Fits your (\d+|N)-min goal/;
const REVIEWS_FILL = /Reviews fill your (\d+|N)-min goal/;
const CAUGHT_UP = /New words wait until you(?:'|’)ve caught up/;

describe('README: the New words row says why (15.7 plan v2 Step 3)', () => {
  const rows = paragraph('Each row starts with a circle');

  // plan v2 Step 3 "the New words row names its count and says "Fits your N-min goal""; design :51
  it('the rows paragraph says the New words row names its count over "Fits your N-min goal"', () => {
    expect(rows).not.toBe('');
    expect(rows).toMatch(/\b(\d+|N) new words\b/);
    expect(rows).toMatch(FITS);
    // It no longer always names its game (plan v2 Step 2: the game only when it isn't 'fits').
    expect(rows).not.toContain('a New words or More new words round names its one game');
  });

  // plan v2 Step 3 "when new words wait but the day has none, an inactive first row says "No new
  // words today" over why (reviews fill the goal, or catching up)"; design :51-52; mock-up DayFull
  it('the Today section says an inactive first row says "No new words today" over why', () => {
    const today = readmeSection('Today');
    expect(today).toContain('No new words today');
    // The plan's word, or the mock-up's look (grey, not a button).
    expect(today).toMatch(/\binactive\b|\bgrey\b|not a button/i);
    expect(today).toMatch(REVIEWS_FILL);
    expect(today).toMatch(CAUGHT_UP);
  });
});

describe('iPhone checklist: the New words row says why (15.7 plan v2 Step 3)', () => {
  // plan v2 Step 3 "Milestone 15 checks for the three lines"; design :51-52's three lines
  it.each<[string, RegExp]>([
    ['"N new words" over "Fits your N-min goal"', FITS],
    ['"No new words today" over "Reviews fill your N-min goal"', REVIEWS_FILL],
    ['"No new words today" over "New words wait until you\'ve caught up"', CAUGHT_UP],
  ])('a Milestone 15 Today check names %s', (_, line) => {
    expect(has(items('Today'), /Milestone 15/, line)).not.toEqual([]);
  });

  // plan v2 Step 3 "the off row in light and dark"
  it('a Milestone 15 Today check looks at the "No new words today" row in light and dark', () => {
    expect(has(items('Today'), /Milestone 15/, /No new words today/, /light and dark/)).not.toEqual(
      [],
    );
  });

  // plan v2 Step 3 "VoiceOver reading it as one phrase"; plan v2 Step 2 'VoiceOver reads "No new
  // words today — Reviews fill your 15-min goal"'
  it('a Milestone 15 Today check: VoiceOver reads the row as one phrase, "No new words today — …"', () => {
    expect(has(items('Today'), /Milestone 15/, /VoiceOver/, /No new words today — /)).not.toEqual(
      [],
    );
  });

  // no-band-docs.acceptance's rule (15.5b plan Step 5) holds for the new checks too
  it('none of the new checks says "band"', () => {
    expect(has(items('Today'), /No new words today|Fits your/, BAND)).toEqual([]);
  });
});
