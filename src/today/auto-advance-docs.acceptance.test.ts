import { describe, expect, it } from 'vitest';

// Acceptance, PR 6.9 plan Step 2 (docs). Loose, keyword-level checks of README.md and
// docs/iphone-checklist.md. request.md "The user's spec in this run":
//   L1 "a right answer (including a typo) moves on after about 1 s;"
//   L2 "a wrong answer waits for Next;"
//   L3 "a tap on the panel during the pause stops it, so Edit word stays reachable;"
//   L4 "with VoiceOver on, it waits for Next."
// The switch's name "Move on after a right answer" is plan Design's.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const readme = flat(readFileSync(new URL('../../README.md', import.meta.url), 'utf8'));
const checklist = readFileSync(new URL('../../docs/iphone-checklist.md', import.meta.url), 'utf8');
const items = checklist.split(/^\s*- \[[ x]\] /m).map(flat);
const SWITCH = 'Move on after a right answer';

describe('README (plan Step 2)', () => {
  const settings =
    readFileSync(new URL('../../README.md', import.meta.url), 'utf8')
      .split(/^## /m)
      .find((s) => s.startsWith('Settings')) ?? '';

  // request.md L1; plan Step 2 "a right answer moves on after a moment"
  it('says a right answer moves on by itself', () => {
    expect(readme).toMatch(/\bright answer\b[^.]*\bmoves? on\b/i);
  });

  // request.md L2
  it('says a wrong answer waits for Next', () => {
    expect(readme).toMatch(/\bwrong answer\b[^.]*\bwaits?\b/i);
  });

  // request.md L3; plan Step 2 "tap the panel to stay"
  it('says a tap on the panel holds it', () => {
    expect(readme).toMatch(/\btap\b[^.]*\bpanel\b/i);
  });

  // request.md L4; plan Step 2 "the Settings paragraph (the switch, and the VoiceOver advice)"
  it('the Settings section names the switch and gives the VoiceOver advice', () => {
    const s = flat(settings);
    expect(s).toContain(SWITCH);
    expect(s).toMatch(/VoiceOver/);
  });
});

describe('iPhone checklist (plan Step 2)', () => {
  // request.md L1 "about 1 s"; plan Step 2 "right pick/typo moves on after about a second"
  it('checks that a right pick or typo moves on after about a second', () => {
    expect(items.some((i) => /about (a|one|1) ?s(econd)?\b/i.test(i) && /\btypo\b/i.test(i))).toBe(
      true,
    );
  });

  // request.md L2
  it('checks that a wrong answer waits', () => {
    expect(items.some((i) => /\bwrong\b/i.test(i) && /\bwaits?\b/i.test(i))).toBe(true);
  });

  // request.md L3
  it('checks that a tap on the panel holds it and Edit word works', () => {
    expect(
      items.some((i) => /\btap\b/i.test(i) && /\bpanel\b/i.test(i) && /Edit word/.test(i)),
    ).toBe(true);
  });

  // request.md L4; plan Step 2 "VoiceOver: with the switch off, Next is read with the result"
  it('checks VoiceOver with the switch off', () => {
    expect(items.some((i) => /VoiceOver/.test(i) && /\boff\b/i.test(i) && /\bNext\b/.test(i))).toBe(
      true,
    );
  });
});
