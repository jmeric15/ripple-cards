import { describe, expect, it } from 'vitest';

// Acceptance, plan step 5 ("Docs"). request.md:60 the walkthrough "of rounds, stages and "done
// for today": a few screens, skippable, shown once". request.md:46 "add any new iPhone checks to
// docs/iphone-checklist.md".
// Acceptance, 15.5b-1 plan Step 2 (request.md below is 15.5b-1's): request.md:105-106 "the first
// run stops asking for New cards per day and drops its forecast line"; request.md:49-50 (answer
// 3: 5–10 → 15 min). The docs' wording is the plan's (Step 2).
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const raw = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
/** The text under a `## heading`, up to the next `## `. */
const section = (markdown: string, heading: string) => {
  const start = markdown.indexOf(`\n## ${heading}\n`);
  if (start < 0) return '';
  const rest = markdown.slice(start + heading.length + 4);
  const end = rest.search(/\n## /);
  return end < 0 ? rest : rest.slice(0, end);
};
const FIFTEEN_MINUTES = /\b15[ -]minutes?\b/;

describe('README: First run (plan step 5; 15.5b-1 plan Step 2)', () => {
  // plan step 5: 'README "First run" paragraph (in ## Today)'
  const firstRun = () =>
    flat(
      section(raw('../README.md'), 'Today')
        .split(/\n\s*\n/)
        .find((p) => /First run/.test(p)) ?? '',
    );

  it('has a First run paragraph under ## Today', () => {
    expect(firstRun()).not.toBe('');
  });

  // Acceptance, 15.5b-1 plan Step 2: "step 1 says new words fit a goal of about 15 minutes,
  // changed in Settings; the walkthrough and "shown only once" stay"
  it('covers the 15-minute goal changed in Settings, and a skippable walkthrough shown once', () => {
    const text = firstRun();
    for (const pattern of [
      /goal/i,
      FIFTEEN_MINUTES,
      /Settings/,
      /rounds?/i,
      /stages?/i,
      /Skip/i,
      /once|only the first time|never again|not again/i,
    ])
      expect(text, String(pattern)).toMatch(pattern);
  });

  // Acceptance, 15.5b-1 plan Step 2: "no goal question and no forecast"
  it('no longer asks for New cards per day or gives a forecast', () => {
    const text = firstRun();
    for (const pattern of [/New cards per day/, /forecast/i, /rough guide/i, /reviews a day/i])
      expect(text, String(pattern)).not.toMatch(pattern);
  });
});

describe('iPhone checklist: First run (plan step 5; 15.5b-1 plan Step 2)', () => {
  const checks = () => flat(section(raw('../docs/iphone-checklist.md'), 'First run'));
  const check = (pattern: RegExp) =>
    checks()
      .split('- [ ]')
      .find((item) => pattern.test(item)) ?? '';

  it('has a ## First run section', () => {
    expect(checks()).toMatch(/- \[ \]/);
  });

  // plan step 5: light/dark each step; VoiceOver; Skip lands on the empty Today with focus on its
  // heading; not shown again after a reload; Settings. Acceptance, 15.5b-1 plan Step 2: the
  // 15-minute goal in place of the forecast
  it("covers each of the plan's First run checks", () => {
    const text = checks();
    for (const pattern of [
      /light and dark|light \/ dark|light\/dark/i,
      /VoiceOver/,
      FIFTEEN_MINUTES,
      /Skip/,
      /heading/i,
      /reload|reopen|relaunch/i,
      /Settings/,
    ])
      expect(text, String(pattern)).toMatch(pattern);
  });

  // Acceptance, 15.5b-1 plan Step 2: "the opening check names the goal line, not New cards per day"
  it('the opening check names the goal line, not New cards per day', () => {
    const opening = check(/Welcome to Ripple/);
    expect(opening).toMatch(/goal/i);
    expect(opening).not.toMatch(/New cards per day/);
  });

  // Acceptance, 15.5b-1 plan Step 2: "the VoiceOver check reads the goal line after the heading
  // (no Stepper, no forecast)"
  it('the VoiceOver check reads the goal line after the heading, with no Stepper or forecast', () => {
    const voiceOver = check(/VoiceOver/);
    expect(voiceOver).toMatch(/goal/i);
    expect(voiceOver).toMatch(/heading/i);
    expect(voiceOver).not.toMatch(/forecast|Stepper|[−+]/i);
  });

  // Acceptance, 15.5b-1 plan Step 2: "the first deck's day uses the 15-minute goal (Settings shows
  // New cards per day at 10)", replacing "the goal chosen in the welcome shows in Settings"
  it("the first deck's day uses the 15-minute goal, with Settings at 10", () => {
    const firstDeck = check(/first deck/i);
    expect(firstDeck).toMatch(FIFTEEN_MINUTES);
    expect(firstDeck).toMatch(/Settings/);
    expect(firstDeck).toMatch(/\b10\b/);
    expect(firstDeck).not.toMatch(/chosen in the welcome/i);
  });
});
