import { describe, expect, it } from 'vitest';

// Acceptance, 17.1 plan v3 Step 8 (Docs); lands with Step 8. Only the words that step names:
// plan.md:94 "README Settings section (the row, the permission, the number, when it changes)";
// plan.md:95-99 the docs/iphone-checklist.md Milestone 17 items (quoted per test below).
// request.md:69-75 (gate answers 2 and 3): today's cards left, behind iPhone's notification prompt,
// though Ripple never sends any. Loose on wording the plan doesn't fix, exact on what it quotes.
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
const BADGE = /badge|app icon/i;

describe('README Settings: Count on the app icon (plan Step 8)', () => {
  // plan.md:94 "the row" (ripple-m17-20-plan.md:148 its name), "the permission" (request.md:73
  // "'Allow notifications' prompt, though Ripple never sends any"), "the number" (request.md:69-72
  // "cards left today"), "when it changes" (Step 5 hint :75 "It changes while Ripple is open.")
  it.each<[string, RegExp]>([
    ['the row', /Count on the app icon/],
    ['the notification permission', /notification/i],
    ['that Ripple never sends any', /never sends/i],
    ["the number: today's cards left", /cards left/i],
    ['that it changes only while Ripple is open', /(chang|updat)[^.]*\bopen\b/i],
  ])('names %s', (_, pattern) => {
    expect(readme).toMatch(pattern);
  });
});

describe('iPhone checklist: Milestone 17 badge items (plan Step 8)', () => {
  it.each<[string, RegExp[]]>([
    // plan.md:95-97 "with cards left on Today, the switch → the reason → the iPhone prompt → Allow →
    // leave the app: the number on the icon equals the Today line's 'N cards left' (Badges on, no Focus)"
    [
      'switch on → Allow → the number equals "N cards left" (Badges on, no Focus)',
      [BADGE, /\bAllow\b/, /cards left/i, /Badges/, /Focus/],
    ],
    ['answer one and leave: one fewer', [BADGE, /one fewer/i]], // plan.md:97
    ['finish the day: no number', [BADGE, /finish/i, /no number/i]], // plan.md:97
    ['off: no number', [BADGE, /\boff\b/i, /no number/i]], // plan.md:97-98
    // plan.md:98 "Don't Allow: the switch stays off and the hint names Settings → Notifications → Ripple"
    [
      "Don't Allow: stays off, Settings → Notifications → Ripple",
      [/Don.t Allow/i, /stays off/i, /Settings → Notifications → Ripple/],
    ],
    // plan.md:99 "in a Safari tab the row says 'Works in the Home Screen app.'"
    [
      'a Safari tab: "Works in the Home Screen app."',
      [/Safari tab/i, /Works in the Home Screen app\./],
    ],
  ])('has an item for %s', (_, patterns) => {
    expect(items(...patterns)).not.toEqual([]);
  });
});
