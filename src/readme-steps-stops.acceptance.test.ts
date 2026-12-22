import { describe, expect, it } from 'vitest';

// Acceptance, plan.md Step 3 ("Docs"). README Today: a paragraph on steps (one per level a word
// reaches, each once, only by a right answer; archived count) and stops (the names and that they
// continue); the line. iPhone checklist Today: the line looks right in light and dark; after a
// round, "+N today" grows; a nothing-due day still shows it. request.md:64–68 (steps, stops),
// request.md:71 (the line).
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const raw = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
/** The text of the README section with this `## ` heading, up to the next one. */
const section = (heading: string) => {
  const start = raw.indexOf(`\n## ${heading}\n`);
  if (start < 0) return '';
  const end = raw.indexOf('\n## ', start + 1);
  return flat(raw.slice(start, end < 0 ? undefined : end));
};
/** The README Today paragraphs that mention steps. */
const stepsText = () =>
  section('Today')
    .split(/(?<=\.) (?=[A-Z*])/)
    .filter((sentence) => /\bsteps?\b/i.test(sentence))
    .join(' ');
const checklist = readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8');
/** The checklist's "## Today" items, each flattened to one line. */
const todayChecks = () => {
  const start = checklist.indexOf('\n## Today\n');
  const end = checklist.indexOf('\n## ', start + 1);
  return checklist
    .slice(start, end < 0 ? undefined : end)
    .split(/\n(?=- \[ \])/)
    .filter((item) => item.startsWith('- [ ]'))
    .map(flat);
};
const STOP_NAMES = [
  'Drop',
  'Puddle',
  'Stream',
  'Brook',
  'Pond',
  'Lake',
  'River',
  'Bay',
  'Sea',
  'Ocean',
];

describe('README Today: steps and stops (plan step 3)', () => {
  it('says a word earns a step for each level it reaches', () => {
    expect(stepsText()).toMatch(/step[^.]*(each|every|per|one)[^.]*level|level[^.]*\bstep/i);
  });

  it('says each level counts once', () => {
    expect(stepsText()).toMatch(/\bonce\b|only the first time|never twice/i);
  });

  it('says only a right answer earns a step', () => {
    expect(stepsText()).toMatch(/right answer|answer[^.]*right|wrong[^.]*(no|never|doesn)/i);
  });

  it('says archived words still count', () => {
    expect(stepsText()).toMatch(/archived[^.]*(count|keep)|count[^.]*archived/i);
  });

  it('names the stops in order and says they continue past Ocean', () => {
    const text = section('Today');
    const at = STOP_NAMES.map((name) => text.search(new RegExp(`\\b${name}\\b`)));
    for (const [i, name] of STOP_NAMES.entries())
      expect(at[i], `${name} missing`).toBeGreaterThan(-1);
    for (let i = 1; i < at.length; i++) expect(at[i]).toBeGreaterThan(at[i - 1]);
    expect(text).toMatch(/Ocean 2/);
  });

  it('describes the line on Today with "+N today"', () => {
    expect(section('Today')).toMatch(/reached · [^.]*\bsteps? to [^.]*· \+\w+ today/);
  });
});

describe('iPhone checklist Today: the journey line (plan step 3)', () => {
  const lineChecks = () => todayChecks().filter((c) => /steps? to|reached/i.test(c));

  it('checks the line looks right in light and dark', () => {
    expect(
      lineChecks().some((c) => /light and dark/i.test(c)),
      'no light/dark check',
    ).toBe(true);
  });

  it('checks "+N today" grows after a round', () => {
    const found = lineChecks().some(
      (c) => /\+N today/.test(c) && /round/i.test(c) && /grow|goes up|rises|more/i.test(c),
    );
    expect(found, 'no "+N today" grows after a round check').toBe(true);
  });

  it('checks a nothing-due day still shows the line', () => {
    expect(
      lineChecks().some((c) => /nothing (is )?due/i.test(c)),
      'no nothing-due check',
    ).toBe(true);
  });
});
