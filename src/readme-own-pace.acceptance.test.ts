import { describe, expect, it } from 'vitest';

// Acceptance, 15.8 "Your own pace", plan v2 Step 6 (docs) and the Step 5 README line. Sources:
// - milestone plan ripple-m13-16-plan.md:148-151 (15.8): "Per stored game, the median gap between
//   consecutive logged answers in a day (gaps over 60 s are breaks), last 14 days, once there are
//   20; else defaults; new words keep the default … The old `newPerDay` key is dropped here."
// - milestone plan :265-268 (README, docs): "Every part updates the README section it changes and
//   adds its iPhone checks to docs/iphone-checklist.md".
// - plan v2 Step 6 (plan.md:96-100): "README Today rows / Daily goal: the times come from your own
//   answers once a level has 20 in the last 14 days (pauses over a minute left out), else the
//   guesses; new words stay at 20 s; Settings no longer keeps the old New cards per day count.
//   Checklist M15 items: a fresh install's minutes as before; the day after 20+ answers at one
//   level, that row's minutes change (r1 F9); back from a round, Today responds at once (r1 F3)."
// Wording is the writer's: each case reads the facts, not the sentence.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const readmeRaw = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const checklistRaw = readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8');
/** README's ## heading section, whitespace flattened. */
const readmeSection = (heading: string) =>
  flat(readmeRaw.split(/^## /m).find((s) => s.startsWith(`${heading}\n`)) ?? '');
/** The paragraphs of README's ## Today section, each flattened. */
const todayParagraphs = () =>
  (readmeRaw.split(/^## /m).find((s) => s.startsWith('Today\n')) ?? '').split(/\n\s*\n/).map(flat);
/** The README paragraph holding `marker`, whitespace flattened ('' if none). */
const paragraph = (marker: string) =>
  flat(readmeRaw.split(/\n\s*\n/).find((p) => flat(p).includes(marker)) ?? '');
/** Every checklist item, its wrapped lines joined. */
const allItems = () =>
  checklistRaw
    .split(/\n(?=\s*- \[ \]|\S)/)
    .filter((item) => /^\s*- \[ \]/.test(item))
    .map(flat);
const has = (list: string[], ...patterns: RegExp[]) =>
  list.filter((item) => patterns.every((p) => p.test(item)));
const OWN = /\byour own (answers|pace)\b/i;

describe('README: the times come from your own answers (plan Step 6)', () => {
  // plan Step 6 "the times come from your own answers once a level has 20 in the last 14 days
  // (pauses over a minute left out), else the guesses; new words stay at 20 s"; milestone plan
  // :148-150 (20, 14 days, 60 s breaks, defaults, new words keep the default)
  it('a Today paragraph gives the rule: 20 answers, the last 14 days, pauses over a minute left out, else the guesses; new words stay at 20 s', () => {
    const rule = todayParagraphs().filter((p) => OWN.test(p));
    expect(rule, 'a Today paragraph naming your own answers').not.toEqual([]);
    expect(
      has(
        rule,
        /\b2[01]\b/, // 20 gaps, or the 21 answers they take (index.md Unsettled 1)
        /\b14 days\b/,
        /\b(a minute|60 s(econds)?)\b/i,
        /\bguess/i,
        /new words[^.]*\b20\s?s(econds)?\b/i,
      ),
    ).not.toEqual([]);
  });

  // plan Step 6 "README Today rows / Daily goal": both the rows' minutes and the daily goal's
  // queue are timed this way (milestone plan :151 "Rows and the queue read it").
  it('the rows paragraph and the daily queue paragraph both say the times come from your own answers', () => {
    expect(paragraph('Each row starts with a circle')).toMatch(OWN);
    expect(paragraph('first time Ripple opens each day')).toMatch(OWN);
  });

  // plan Step 6 (Step 5's change) "Settings no longer keeps the old New cards per day count";
  // milestone plan :151 "The old `newPerDay` key is dropped here"
  it('says Settings no longer keeps the old New cards per day count', () => {
    expect(readmeSection('Settings') + readmeSection('Today')).toMatch(
      /New cards per day[^.]*no longer|no longer[^.]*New cards per day/i,
    );
  });
});

describe('iPhone checklist: own pace (plan Step 6)', () => {
  // plan Step 6 "a fresh install's minutes as before"
  it("a Milestone 15 check: on a fresh install the rows' minutes are as before", () => {
    expect(
      has(
        allItems(),
        /Milestone 15/,
        /fresh install/i,
        /\bmin(utes)?\b/,
        /\bbefore\b|\bguess|\bdefault/i,
      ),
    ).not.toEqual([]);
  });

  // plan Step 6 (r1 F9) "the day after 20+ answers at one level, that row's minutes change". 20
  // gaps take 21 answers in one sitting, so the number may be written higher (Unsettled 1).
  it("a Milestone 15 check: the day after 20 or more answers at one level, that row's minutes change", () => {
    expect(
      has(
        allItems(),
        /Milestone 15/,
        /\b2\d\b/, // 20, or a safer 21–29 (index.md Unsettled 1)
        /\banswers?\b/i,
        /\bday after\b|\bnext day\b|\btomorrow\b/i,
        /\brow\b/i,
        /\bmin(utes)?\b/,
        /\bchange/i,
      ),
    ).not.toEqual([]);
  });

  // plan Step 6 (r1 F3) "back from a round, Today responds at once" (plan Step 3: the pace is read
  // before first paint; A9 unmeasured on an iPhone)
  it('a Milestone 15 check: back from a round, Today responds at once', () => {
    expect(
      has(
        allItems(),
        /Milestone 15/,
        /\b(back from|after|finishing) a round\b/i,
        /\bat once\b|\bstraight away\b|\bimmediately\b|\bwithout (a )?(delay|pause|lag)\b/i,
      ),
    ).not.toEqual([]);
  });
});
