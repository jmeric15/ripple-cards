import { describe, expect, it } from 'vitest';

// Acceptance, 15.2 plan Step 4 "Docs". Keyword-level checks of README.md and
// docs/iphone-checklist.md. Sources:
// - milestone plan (.git/ripple-m13-16-plan.md:121-127, 15.2): "… type its meaning, or "Show me,
//   it's new" … Words shown are stored per day … New reverse cards skip the test. README, VoiceOver,
//   iPhone keyboard."; :268-270 "Every part updates the README section it changes and adds its
//   iPhone checks to docs/iphone-checklist.md"; Q8 (:251-252) "after M15: Test it first, goal".
// - design (.git/ripple-m13-16-design.md:11, row "1 Meet"): "typed right first try: **Easy** …; one
//   slip: **Good**; Show me / wrong: intro + Matching as now"; :48-49 "Words known in Test it first
//   don't take a place (the next word is tested instead)"; D3 (plan :259-260) "at most 10 known
//   words replaced a day; new reverse cards skip it; Keep going's new words are tested too".
// - README's own words for the grades (README:204-206, :476): Easy is "knew it already", Good
//   "counts as known", Hard "known but hard".
// Where it's written (the New words bullet, Keep going's paragraph, the checklist) is the plan's.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const raw = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');
const readme = flat(raw);
const checklistRaw = readFileSync(
  new URL('../../docs/iphone-checklist.md', import.meta.url),
  'utf8',
);
// README's bullet for new words ("- **New words, …**"), up to the next bullet or blank line.
const bulletOf = (markdown: string, start: string) => {
  const from = markdown.indexOf(start);
  if (from < 0) return '';
  const rest = markdown.slice(from);
  const end = rest.search(/\n(?:- |\s*\n)/);
  return flat(end < 0 ? rest : rest.slice(0, end));
};
const newWordsBullet = bulletOf(raw, '- **New words');
const keepGoing = flat(raw.split(/\n\s*\n/).find((p) => p.startsWith('**Keep going**')) ?? '');
// The checklist's Test it first checks: a section headed for it, and any item naming it.
const sectionOf = (markdown: string, heading: RegExp) => {
  const sections = markdown.split(/\n(?=#+ )/);
  return sections.filter((section) => heading.test(section.split('\n')[0])).join('\n');
};
const checklistItems = (markdown: string) =>
  markdown.split(/\n(?=- \[ \])/).filter((item) => /Test it first/.test(item));
const testFirstChecks = flat(
  [sectionOf(checklistRaw, /Test it first/), ...checklistItems(checklistRaw)].join('\n'),
);

describe('README: Test it first (plan Step 4)', () => {
  // design :11 "Test it first: type the meaning, or tap "Show me, it's new""
  it("the New words bullet starts with Test it first: type the meaning, or Show me, it's new", () => {
    expect(newWordsBullet).toContain('Test it first');
    expect(newWordsBullet).toMatch(/type (its|the) meaning/i);
    expect(newWordsBullet).toContain("Show me, it's new");
  });

  // design :11 "typed right first try: **Easy** …; one slip: **Good**; Show me / wrong: intro +
  // Matching as now", in README's words (knew it already / counts as known).
  it('says a word typed right first try is "knew it already", one slip counts as known, the rest are taught', () => {
    expect(newWordsBullet).toMatch(/knew it already/i);
    expect(newWordsBullet).toMatch(/slip[^.]*counts as known(?! but hard)/i);
    expect(newWordsBullet).toMatch(/introduc|taught|shows each word/i);
  });

  // design :48-49 "the next word is tested instead"; D3 "at most 10 known words replaced a day"
  it("says a known word's place goes to the next new word, up to 10 a day", () => {
    expect(newWordsBullet).toMatch(/next (new )?word/i);
    expect(newWordsBullet).toMatch(/\b10\b|\bten\b/i);
  });

  // milestone plan :124-126 shown words are kept per day, so they aren't asked again today
  it("says a word whose meaning was shown isn't asked again that day", () => {
    expect(newWordsBullet).toMatch(/(isn't|is not|aren't|are not|not) (tested|asked) again/i);
    expect(newWordsBullet).toMatch(/today|that day|the same day/i);
  });

  // milestone plan :127 "New reverse cards skip the test"; D3 :259
  it('says back-to-front cards skip Test it first', () => {
    expect(newWordsBullet).toMatch(/back.to.front/i);
  });

  // D3 (:260) "Keep going's new words are tested too"
  it("says Keep going's new words start with Test it first", () => {
    expect(keepGoing).toContain('Test it first');
  });

  // Guard (passes at base on purpose): the README still has its New words bullet and Keep going.
  it('still has the New words bullet and the Keep going paragraph', () => {
    expect(readme).toMatch(/ - \*\*New words/);
    expect(keepGoing).not.toBe('');
  });
});

describe('iPhone checklist: Test it first (plan Step 4)', () => {
  // Q8 (:251-252) "after M15: Test it first"; :268-270 each part adds its iPhone checks
  it('has checks for Test it first, with Show me', () => {
    expect(testFirstChecks).toContain('Test it first');
    expect(testFirstChecks).toContain("Show me, it's new");
  });

  // milestone plan :127 "iPhone keyboard": no capitals, no autocorrect, a Done key
  it('checks the iPhone keyboard: no capitals, no autocorrect, Done', () => {
    expect(testFirstChecks).toMatch(/capital/i);
    expect(testFirstChecks).toMatch(/autocorrect/i);
    expect(testFirstChecks).toMatch(/\bDone\b/);
  });

  // milestone plan :127 "VoiceOver"
  it('checks VoiceOver', () => {
    expect(testFirstChecks).toContain('VoiceOver');
  });

  // milestone plan :124-126 "so a reload after the intro doesn't test them again"
  it('checks a reload mid-test', () => {
    expect(testFirstChecks).toMatch(/reload/i);
  });

  // D3 (:260) "Keep going's new words are tested too"
  it("checks Keep going's round", () => {
    expect(testFirstChecks).toContain('Keep going');
  });
});
