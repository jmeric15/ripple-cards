import { describe, expect, it } from 'vitest';

// Acceptance, 17.2 plan v3 Step 5 (Docs); lands with Step 5. Only the words that step names:
// plan.md:79 "README Settings section (the row, the routes, nothing stored, how to change the
// time)"; plan.md:79-90 the docs/iphone-checklist.md Milestone 17 items and their preconditions
// (quoted per test below). request.md:15 "a calendar reminder (.ics file)". Loose on wording the
// plan doesn't fix, exact on what it quotes.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const readme = flat(
  readFileSync(new URL('../README.md', import.meta.url), 'utf8')
    .split(/^## /m)
    .find((s) => s.startsWith('Settings\n')) ?? '',
);
const m17Items = readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8')
  .split(/\n(?=\s*- \[ \]|\S)/)
  .filter((item) => /^\s*- \[ \]/.test(item))
  .map(flat)
  .filter((item) => /Milestone 17/.test(item));
/** The Milestone 17 checklist items matching every pattern. */
const items = (...patterns: RegExp[]) =>
  m17Items.filter((item) => patterns.every((p) => p.test(item)));
const REMINDER = /Daily reminder|Add to Calendar|reminder/i;

describe('README Settings: Daily reminder (plan Step 5)', () => {
  // plan.md:79 the row (Step 3's name and button), the routes (Steps 2–3: share sheet, Mail, Files,
  // Open the file in a Safari tab), nothing stored (Step 3 hint), how to change the time (Step 3)
  it.each<[string, RegExp]>([
    ['the row', /Daily reminder/],
    ['its button', /Add to Calendar/],
    ['the share sheet route', /share sheet/i],
    ['the Mail route', /\bMail\b/],
    ["a Safari tab's Open the file", /Open the file/i],
    ['that nothing is stored in Ripple', /nothing is stored|not stored|stores nothing/i],
    [
      'how to change the time: Delete All Future Events, then add again',
      /Delete All Future Events/,
    ],
  ])('names %s', (_, pattern) => {
    expect(readme).toMatch(pattern);
  });
});

describe('iPhone checklist: Milestone 17 reminder items (plan Step 5)', () => {
  it.each<[string, RegExp[]]>([
    // plan.md:80-82 preconditions: "the update accepted so the row shows; the Q10 sample event
    // deleted from Calendar if it was added (same UID); Calendar notifications on and no Focus"
    ['precondition: the update accepted', [REMINDER, /update/i]],
    ['precondition: the sample event deleted first', [REMINDER, /sample/i, /delete/i]],
    ['precondition: Calendar notifications on, no Focus', [REMINDER, /notifications/i, /Focus/]],
    // plan.md:82-83 "in the Home Screen app, Add to Calendar → share sheet → Calendar, or Mail to
    // yourself → tap the file → Add All"
    [
      'Home Screen app: Add to Calendar → share sheet → Calendar, or Mail → the file → Add All',
      [/Home Screen app/i, /Add to Calendar/, /share sheet/i, /\bMail\b/, /Add All/],
    ],
    // plan.md:83-84 "Repeat 'Every Day', Alert 'At time of event', length = the daily goal"
    [
      'the details: Every Day, At time of event, the daily goal',
      [/Every Day/, /At time of event/, /daily goal/i],
    ],
    ['the alert: a time at least 5 minutes ahead', [/5 minutes/, /alert/i]], // plan.md:84-85
    // plan.md:85 "in a Safari tab, [Open] the file → Calendar's preview → Add All"
    [
      'a Safari tab: Open the file → preview → Add All',
      [/Safari tab/i, /open the file/i, /Add All/],
    ],
    ['the row fits at 320 pt', [REMINDER, /320 pt/]], // plan.md:86
    // plan.md:86-88 "change the time, delete the old event, add again: one event at the new time
    // (and record what happened when adding again without deleting …); delete with Delete All
    // Future Events"
    [
      'a new time: Delete All Future Events, add again, one event; record a re-add without deleting',
      [/Delete All Future Events/, /new time/i, /without deleting/i],
    ],
  ])('has an item for %s', (_, patterns) => {
    expect(items(...patterns)).not.toEqual([]);
  });
});
