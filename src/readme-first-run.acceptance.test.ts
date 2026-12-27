import { describe, expect, it } from 'vitest';

// Acceptance, plan step 5 ("Docs"). request.md:60 the walkthrough "of rounds, stages and "done
// for today": a few screens, skippable, shown once". request.md:46 "add any new iPhone checks to
// docs/iphone-checklist.md".
// Acceptance, 15.5b-1 plan Step 2 (request.md below is 15.5b-1's): request.md:105-106 "the first
// run stops asking for New cards per day and drops its forecast line"; request.md:49-50 (answer
// 3: 5–10 → 15 min). The docs' wording is the plan's (Step 2).
// Acceptance, 15.6 plan Step 3 (feat/goal-first-run plan v1): the first run asks for the **Daily
// goal** again, as radio choices (design :43 "10, 15 or 20 minutes (default 15)"; milestone plan
// :142-144 the estimates and "How it works"; A12 at :223 "shown as estimates"), then three screens
// about rounds by level and the levels' games. The checklist's checks are plan Step 3's (Pip in
// the VoiceOver order: 15.5b-1 review F3). Input: handoff-15.5b/readme-first-run-cases.ts.txt.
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
// 15.6: "10, 15 or 20 minutes" (or min), in that order (readme-daily-goal's THREE_GOALS)
// IL2 (intensity ladder): the six levels, 5 to 45 minutes in that order (was 10, 15 or 20)
const SIX_GOALS = /\b5\b[^.]*\b10\b[^.]*\b15\b[^.]*\b20\b[^.]*\b30\b[^.]*\b45[- ]?min/i;

describe('README: First run (plan step 5; 15.5b-1 plan Step 2; 15.6 plan Step 3)', () => {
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
  // Acceptance, 15.6 plan Step 3: "Settings can change it later … three short screens: rounds by
  // level, the levels' games, "done for today"; Skip on the first two" (was: "about 15 minutes"
  // and "stages"; the goal is now one of three, default 15, and the screens name levels)
  it('covers the goal changed in Settings later, and a skippable walkthrough shown once', () => {
    const text = firstRun();
    for (const pattern of [
      /goal/i,
      /Settings/,
      /rounds?/i,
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

  // Acceptance, 15.6 plan Step 3: "hello, then a **Daily goal** of 10, 15 or 20 minutes (default
  // 15)"; design :43; handoff-15.5b/readme-first-run-cases.ts.txt (first case)
  it('asks for a **Daily goal** of 5 to 45 minutes, default 15', () => {
    const text = firstRun();
    expect(text).toContain('**Daily goal**');
    expect(text).toMatch(SIX_GOALS);
    expect(text).toMatch(/\bdefault\b[^.;)]*\b15\b/i);
  });

  // Acceptance, 15.6 plan Step 3: "each with its estimate (new words a day, words in 6 months:
  // estimates from a model learner)"; design :44-45, :59 ("a model learner"); milestone A12
  it('gives each goal its estimate of new words a day and words in 6 months, from a model learner', () => {
    const text = firstRun();
    for (const pattern of [
      /new words a day/i,
      /\b(6|six) months\b/i,
      /estimate/i,
      /model learner|simulat/i,
    ])
      expect(text, String(pattern)).toMatch(pattern);
  });

  // Acceptance, 15.6 plan Step 3 "… and How it works"; milestone plan :143 "'How it works'"
  it('names How it works', () => {
    expect(firstRun()).toMatch(/How it works/);
  });

  // Acceptance, 15.6 plan Step 3 "three short screens: rounds by level, the levels' games, "done
  // for today""; milestone plan :144
  it('then three short screens: rounds by level, the levels\' games and "done for today"', () => {
    const text = firstRun();
    for (const pattern of [/\bthree\b/i, /\blevels?\b/i, /\bgames?\b/i, /done for today/i])
      expect(text, String(pattern)).toMatch(pattern);
  });
});

describe('iPhone checklist: First run (plan step 5; 15.5b-1 plan Step 2; 15.6 plan Step 3)', () => {
  const checks = () => flat(section(raw('../docs/iphone-checklist.md'), 'First run'));
  const check = (pattern: RegExp) =>
    checks()
      .split('- [ ]')
      .find((item) => pattern.test(item)) ?? '';
  // 15.6: the first item matching every pattern ('' if none)
  const checkWith = (...patterns: RegExp[]) =>
    checks()
      .split('- [ ]')
      .slice(1)
      .find((item) => patterns.every((p) => p.test(item))) ?? '';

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
  // Acceptance, 15.6 plan Step 3: "the opening check (5 steps, light and dark)"; step 1 has no
  // goal line now (plan Step 1), so the opening check is the section's first (was: the item naming
  // "Welcome to Ripple", which named the goal line)
  it('the opening check names 5 steps in light and dark, not New cards per day', () => {
    const opening = checks().split('- [ ]')[1] ?? '';
    expect(opening).toMatch(/\b(5|five) steps\b/i);
    expect(opening).toMatch(/light and dark|light \/ dark|light\/dark/i);
    expect(opening).not.toMatch(/New cards per day/);
  });

  // Acceptance, 15.5b-1 plan Step 2: "the VoiceOver check reads the goal line after the heading
  // (no Stepper, no forecast)"
  // Acceptance, 15.6 plan Step 3: "VoiceOver step 1 reads heading, "1 of 5", Pip ("Pip the brain,
  // happy": 15.5b-1 F3), the intro" (was: the goal line after the heading; step 1 has none now)
  it('the step 1 VoiceOver check reads the heading, "1 of 5", Pip, then the intro', () => {
    const voiceOver = checkWith(/VoiceOver/, /1 of 5/);
    expect(voiceOver, 'a VoiceOver check naming "1 of 5"').not.toBe('');
    const order = [/heading/i, /1 of 5/, /Pip the brain, happy/, /intro/i].map((p) =>
      voiceOver.search(p),
    );
    expect(
      order.every((at) => at > -1),
      `all four found: ${order.join(', ')}`,
    ).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(voiceOver).not.toMatch(/forecast|Stepper|[−+]/i);
  });

  // Acceptance, 15.6 plan Step 3: "step 2 reads each goal as a radio button with its estimate, 15
  // minutes selected, then How it works"
  // Acceptance, 15.6 plan v2 Step 3 and Assumptions (r1 F7): "15 minutes announced as chosen"
  // ("selected" or "checked"), so any of the three words passes (was: "selected" only)
  it('the step 2 VoiceOver check reads each goal as a radio button with its estimate, 15 chosen, then How it works', () => {
    const voiceOver = checkWith(/VoiceOver/, /radio button/i);
    expect(voiceOver, 'a VoiceOver check naming radio buttons').not.toBe('');
    expect(voiceOver).toMatch(/estimate/i);
    expect(voiceOver).toMatch(
      /\b15 minutes\b[^.;]*\b(chosen|selected|checked)\b|\b(chosen|selected|checked)\b[^.;]*\b15 minutes\b/i,
    );
    expect(voiceOver.search(/How it works/)).toBeGreaterThan(voiceOver.search(/radio button/i));
  });

  // Acceptance, 15.6 plan Step 3: "a 320pt check that the three cards and How it works fit with no
  // clipped text"
  it('a 320-point check: the six goal cards and How it works fit with no clipped text', () => {
    const narrow = checkWith(/\b320\b/);
    expect(narrow, 'a check at 320').not.toBe('');
    expect(narrow).toMatch(/How it works/);
    expect(narrow).toMatch(/\b(six|6)\b/i); // IL2: six goal cards (was three)
    expect(narrow).toMatch(/clip/i);
  });

  // Acceptance, 15.6 plan Step 3: "choosing 20 minutes then finishing → Settings shows Daily goal
  // 20 min"
  it('choosing 20 minutes, then finishing, shows Daily goal 20 min in Settings', () => {
    const chosen = checkWith(/\b20 minutes\b/, /Settings/);
    expect(chosen, 'a check choosing 20 minutes').not.toBe('');
    expect(chosen).toMatch(/Daily goal/);
    expect(chosen).toMatch(/\b20 min\b/);
  });

  // Acceptance, 15.6 plan Step 1 ("N of 5"), Step 3 ("5 steps"): no check counts four steps
  it('no check says 4 steps or "1 of 4"', () => {
    expect(checks()).not.toMatch(/1 of 4|\b(4|four) steps\b/i);
  });

  // Acceptance, 15.5b-1 plan Step 2: "the first deck's day uses the 15-minute goal (Settings shows
  // New cards per day at 10)", replacing "the goal chosen in the welcome shows in Settings"
  // (15.6 plan Step 3: "the existing default check stays")
  it("the first deck's day uses the 15-minute goal, with Settings at 10", () => {
    const firstDeck = check(/first deck/i);
    expect(firstDeck).toMatch(FIFTEEN_MINUTES);
    expect(firstDeck).toMatch(/Settings/);
    expect(firstDeck).toMatch(/\b10\b/);
    expect(firstDeck).not.toMatch(/chosen in the welcome/i);
  });
});
