import { describe, expect, it } from 'vitest';

// Acceptance, plan.md Step 2 (docs). request.md:36 "docs/iphone-checklist.md: new iPhone checks
// get added there"; request.md:39 the stops on the path, the journey line and the duplicate
// "+N today" removed; request.md:56-57 "Brook / Stop 4 · 21 steps to go", walked line green.
// Plan Step 2: README Today says the path starts at the last stop reached (a gold ✓) and ends at
// the next (a flag, "Stop 4 · 21 steps to go"); "+N steps today" stays. Checklist: the three
// journey-line checks become stops in light and dark; VoiceOver "Brook — Stop 4 · 21 steps to go";
// a nothing-due day's short path; a finished day's line green through to the flag.
const fs = (await import('node:fs' as string)) as { readFileSync: (p: URL, e: 'utf8') => string };
const doc = (path: string) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const flat = (s: string) => s.replace(/\s+/g, ' ');

const today = () => {
  const readme = doc('../../README.md');
  const start = readme.indexOf('\n## Today\n');
  const end = readme.indexOf('\n## ', start + 1);
  return flat(readme.slice(start, end < 0 ? undefined : end));
};
/** The checklist's "## Today" items, each flattened to one line. */
const todayChecks = () => {
  const list = doc('../../docs/iphone-checklist.md');
  const start = list.indexOf('\n## Today\n');
  const end = list.indexOf('\n## ', start + 1);
  return list
    .slice(start, end < 0 ? undefined : end)
    .split(/\n(?=- \[ \])/)
    .filter((item) => item.startsWith('- [ ]'))
    .map(flat);
};
const has = (...res: RegExp[]) => todayChecks().filter((c) => res.every((re) => re.test(c)));

describe('README Today: stops on the path (plan Step 2)', () => {
  it('says the path starts at the last stop reached, with a gold ✓', () => {
    expect(today()).toMatch(
      /last stop[^.]*reached[^.]*gold[^.]*✓|gold ✓[^.]*last stop[^.]*reached/i,
    );
  });

  it('says the path ends at the next stop, a flag with "Stop 4 · 21 steps to go"', () => {
    expect(today()).toMatch(/flag/i);
    expect(today()).toContain('Stop 4 · 21 steps to go');
  });

  // M7 T1.5a-1: the steps gained today moved off Today's card; Your journey shows them.
  it('no longer puts "+N steps today" on the card', () => {
    expect(today()).not.toMatch(/\+14 steps today/);
  });

  it('no longer describes the journey line or its "+N today"', () => {
    expect(today()).not.toMatch(/one line tracks your journey|The line reads like/i);
    expect(today()).not.toMatch(/reached · [^.]*steps? to [^.]*· \+\w+ today/);
    expect(today()).not.toMatch(/"\+N today"/);
  });
});

describe('iPhone checklist Today: stops on the path (plan Step 2)', () => {
  it('checks the stops in light and dark: a gold ✓ at the start, a flag with steps to go', () => {
    expect(has(/light and dark/i, /✓/, /flag/i, /steps? to go/i)).not.toEqual([]);
  });

  it('checks VoiceOver reads "Brook — Stop 4 · 21 steps to go"', () => {
    expect(has(/VoiceOver/, /Brook — Stop 4 · 21 steps to go/)).not.toEqual([]);
  });

  it('checks a nothing-due day shows the short path', () => {
    expect(has(/nothing (is )?due/i, /\bpath\b/i)).not.toEqual([]);
  });

  it("checks a finished day's line is green through to the flag", () => {
    expect(has(/finished|complete|done/i, /green/i, /flag/i)).not.toEqual([]);
  });

  it('drops the journey-line checks', () => {
    expect(has(/journey line/i)).toEqual([]);
    expect(has(/Your words card still shows the line/i)).toEqual([]);
    expect(has(/· \+N today/)).toEqual([]);
  });
});
