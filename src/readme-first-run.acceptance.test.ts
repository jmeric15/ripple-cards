import { describe, expect, it } from 'vitest';

// Acceptance, plan step 5 ("Docs"). request.md:57 "A daily goal chosen up front: new words a day,
// the same setting as Settings"; request.md:58-59 the forecast line, "a rough guide";
// request.md:60 the walkthrough "of rounds, stages and "done for today": a few screens,
// skippable, shown once". request.md:46 "add any new iPhone checks to docs/iphone-checklist.md".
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

describe('README: First run (plan step 5)', () => {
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

  it('covers the goal, the forecast, and a skippable walkthrough shown once', () => {
    const text = firstRun();
    for (const pattern of [
      /New cards per day/,
      /Settings/,
      /rough guide/i,
      /rounds?/i,
      /stages?/i,
      /Skip/i,
      /once|only the first time|never again|not again/i,
    ])
      expect(text, String(pattern)).toMatch(pattern);
  });
});

describe('iPhone checklist: First run (plan step 5)', () => {
  const checks = () => flat(section(raw('../docs/iphone-checklist.md'), 'First run'));

  it('has a ## First run section', () => {
    expect(checks()).toMatch(/- \[ \]/);
  });

  // plan step 5: light/dark each step; VoiceOver on the Stepper and the forecast; Skip lands on
  // the empty Today with focus on its heading; not shown again after a reload; the goal shows in
  // Settings
  it("covers each of the plan's First run checks", () => {
    const text = checks();
    for (const pattern of [
      /light and dark|light \/ dark|light\/dark/i,
      /VoiceOver/,
      /forecast/i,
      /Skip/,
      /heading/i,
      /reload|reopen|relaunch/i,
      /Settings/,
    ])
      expect(text, String(pattern)).toMatch(pattern);
  });
});
