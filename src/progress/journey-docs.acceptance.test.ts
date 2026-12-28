import { describe, expect, it } from 'vitest';

// Acceptance, plan.md Step 2 (docs) with r1 C2/N2: README gains a Journey paragraph (the flag on
// Today's path opens it); docs/iphone-checklist.md gains "## Journey" (opens from the flag, Back
// returns to Today's top, light and dark, VoiceOver order) and drops "the stops are not buttons".
// request.md roadmap 6.8: "README + docs/iphone-checklist M6 section".
const fs = (await import('node:fs' as string)) as { readFileSync: (p: URL, e: 'utf8') => string };
const doc = (path: string) => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const flat = (s: string) => s.replace(/\s+/g, ' ');
const LIST = doc('../../docs/iphone-checklist.md');
const start = LIST.indexOf('\n## Journey\n');
const JOURNEY = start < 0 ? '' : flat(LIST.slice(start, LIST.indexOf('\n## ', start + 1)));
const PARAGRAPHS = doc('../../README.md')
  .split(/\n\s*\n/)
  .map(flat);

describe('docs (plan Step 2; r1 C2, N2)', () => {
  it.each([
    // M7 T1.5a-2: the Your journey button on the Your words card replaced the path's flag.
    ['README: the button opens the Journey screen', /button[^.]*\bopens?\b[^.]*journey/i],
    [
      'README: it shows steps, word levels and stops',
      /journey[^.]*steps[\s\S]*levels[\s\S]*stops/i,
    ],
  ])('%s (one paragraph)', (_, re) => {
    expect(PARAGRAPHS.filter((p) => re.test(p))).not.toEqual([]);
  });

  it.each([
    // LT3: Your words went; Your journey › sits on Words mastered.
    ['opens from Words mastered', /Words mastered[^.]*open|open[^.]*Words mastered/i],
    ["Back returns to Today's top", /Back[^.]*Today/],
    ['light and dark', /light and dark/i],
    ['VoiceOver order', /VoiceOver[^.]*title[^.]*steps[^.]*levels[^.]*stops[^.]*Back/i],
  ])('checklist "## Journey" checks %s', (_, re) => {
    expect(JOURNEY).toMatch(re);
  });

  it('checklist no longer says the stops are not buttons', () => {
    expect(/the stops are not buttons/i.test(flat(LIST))).toBe(false);
  });
});
