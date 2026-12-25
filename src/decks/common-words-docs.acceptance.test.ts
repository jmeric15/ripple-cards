import { describe, expect, it } from 'vitest';

// Acceptance, M16 16.9 "Next 50 common Russian words", plan Step 3's docs/starter-decks.md
// section (moved here from 16.9b's docs test at the Gate 1 split, assertions unchanged).
// plan.md = .git/pr-cycle/feat__common-words/plan.md. Sources:
// - milestone plan ripple-m13-16-plan.md:185-186 "docs/starter-decks.md source and attribution",
//   :233-238 (Q2: "our own common-words list, like the starter decks, no attribution"), :269-271
//   (every part updates its README section and iPhone checks; "16.9 updates docs/starter-decks.md").
// - plan.md:114-119 (v1 Step 3), :127-128 (c2), :155-167 (v2 D1 approximate order written for
//   Ripple, D2 the cost of no stress marks, D3 the все/всё note), :209-213 (v2 Step 3 checklist).
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const flat = (s: string) => s.replace(/\s+/g, ' ').replace(/’/g, "'").trim();

describe('docs/starter-decks.md: a Common Russian words section (plan v1 Step 3, v2 D1-D3)', () => {
  const section = flat(
    read('../../docs/starter-decks.md')
      .split(/^## /m)
      .find((s) => /^Common Russian words\b/i.test(s)) ?? '',
  );

  it('has the section', () => {
    expect(section).not.toBe('');
  });

  it.each<[string, RegExp[]]>([
    // plan.md:155-160 (v2 D1) "our own list … approximate frequency order written for Ripple, not
    // computed from a corpus; docs/starter-decks.md says so"; milestone plan :237 "no attribution".
    [
      'the source: our own list, in an approximate order',
      [/\bwritten for Ripple\b|\bour own\b/i, /\bapproximate/i],
    ],
    // plan.md:116-117 "rules the checker holds"; :183 "250 rows … dictionary forms".
    [
      'the rules: 250 words in dictionary forms, unique fronts and backs',
      [/\b250\b/, /\bdictionary forms?\b/i, /\bunique\b/i],
    ],
    // plan.md:161-164 (v2 D2) "Cost (in the docs): no stress information without audio; Edit word
    // can add it".
    ['no stress marks, and Edit word can add them', [/\bstress\b/i, /\bEdit word\b/]],
    // plan.md:165-167 (v2 D3) "Docs note: a user's own "все" hides a listed "всё"".
    ['a word you have hides its list row: все hides всё', [/(?:^|[^а-яё])все(?:[^а-яё]|$)/, /всё/]],
  ])('says %s', (_, patterns) => {
    for (const pattern of patterns) expect(section).toMatch(pattern);
  });
});
