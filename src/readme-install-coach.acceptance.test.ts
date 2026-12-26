import { describe, expect, it } from 'vitest';

// Acceptance, 17.4 plan v3 Step 6 (Docs); lands with Step 6. Where the words go is plan Step 6's
// (README Today; docs/iphone-checklist.md Milestone 17 items). What they must say is from the
// outline settled by request.md:62 (plan gate → milestone plan 17.4), .git/ripple-m17-20-plan.md,
// cited as outline:N: 211-222 the coach, 224-225 "M17 iPhone checks at the end: ... coach in a
// Safari tab on iPhone (and iPad if available) and its backup route". Loose on wording.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const todaySection =
  readFileSync(new URL('../README.md', import.meta.url), 'utf8')
    .split(/^## /m)
    .find((s) => s.startsWith('Today\n')) ?? '';
// The README Today paragraphs about the coach: those naming the Home Screen (none do before 17.4).
const coachText = flat(
  todaySection
    .split(/\n\s*\n/)
    .filter((p) => /Home Screen/.test(p))
    .join(' '),
);
const m17Items = readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8')
  .split(/\n(?=\s*- \[ \]|\S)/)
  .filter((item) => /^\s*- \[ \]/.test(item))
  .map(flat)
  .filter((item) => /Milestone 17/.test(item));
/** The Milestone 17 checklist items matching every pattern. */
const items = (...patterns: RegExp[]) =>
  m17Items.filter((item) => patterns.every((p) => p.test(item)));
const COACH = /coach|Add Ripple to your Home Screen|Add to Home Screen/i;

describe('README Today: the Add to Home Screen coach (plan Step 6)', () => {
  it.each<[string, RegExp]>([
    ['the card', /Add Ripple to your Home Screen|coach/i], // outline:212
    ['that it shows in a Safari (browser) tab', /Safari|browser tab/i], // request.md:16; outline:211
    ['iPhone', /iPhone/], // outline:211
    ['iPad', /iPad/], // outline:211
    ['never in the installed (Home Screen) app', /installed|Home Screen app/i], // outline:211-212
    ['Not now', /Not now/], // outline:221
    ['7 days', /\b7 days|seven days/i], // outline:221
    ['the Home Screen app starts empty / separate storage', /empty|separate/i], // outline:218
    ['save a backup first', /backup/i], // outline:218-219
    ['restore it in the Home Screen app', /restore/i], // outline:219
  ])('names %s', (_, pattern) => {
    expect(coachText).toMatch(pattern);
  });
});

describe('iPhone checklist: Milestone 17 coach items (plan Step 6)', () => {
  it.each<[string, RegExp[]]>([
    // outline:224-225 "coach in a Safari tab on iPhone"; outline:212 "above the rounds"
    [
      'the coach in a Safari tab on iPhone, above the rounds',
      [/Safari/, /iPhone/, /above the rounds/i],
    ],
    // outline:225 "(and iPad if available)"
    ['the coach on iPad', [/iPad/, /Safari|coach|card/i]],
    // outline:225 "its backup route"; outline:218-219 with words, Save a backup
    ['with words, the backup line and button', [/\bwords\b/i, /backup/i, /Safari|coach/i]],
    // outline:211-212 "never in the installed app"
    ['no coach in the Home Screen app', [/Home Screen app/i, /\bno\b[^.]{0,30}\b(coach|card)\b/i]],
    // outline:221 "Not now hides it"
    ['Not now hides it', [/Not now/, /hid/i]],
    // outline:222 "Dark mode"
    ['the coach in dark mode', [COACH, /dark/i]],
    // outline:222 "VoiceOver order (title, why, steps as a list, buttons)"
    ['VoiceOver reads title, why, steps, buttons', [/VoiceOver/, /title.*why.*steps.*buttons/i]],
    // Gate 1 for 17.4 (request.md:96-113), answer 9: a second icon would be a second, empty Ripple
    [
      'if Ripple is already on the Home Screen, tap Cancel at the Add sheet',
      [/already/i, /Home Screen/, /\bCancel\b/],
    ],
  ])('has an item for %s', (_, patterns) => {
    expect(items(...patterns)).not.toEqual([]);
  });
});
