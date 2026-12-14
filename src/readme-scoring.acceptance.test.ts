import { describe, expect, it } from 'vitest';

// Acceptance, plan.md step 4: "README: Multiple choice/Matching say a right pick/match counts as
// known but hard (recognising is easier than recalling); typing right counts as known; drop the
// 10-second rule"; "After plan round 1" item 4: "README Stats line ('Slow and one-slip answers
// count as right') updated too"; step 4: checklist gains "a right pick's next date is sooner than
// a typed one's" under Multiple choice.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const readme = read('../README.md');
const paragraphs = readme
  .split(/\n\s*\n|\n- /)
  .map((p) => p.replace(/\s+/g, ' ').replace(/^- /, ''));
const bullet = (name: string) => paragraphs.find((p) => p.startsWith(`**${name}**`)) ?? '';

describe('README scoring by game (plan.md step 4)', () => {
  it('drops the 10-second rule', () => {
    expect(readme.replace(/\s+/g, ' ')).not.toMatch(/10 seconds/i);
  });

  it.each(['Multiple choice', 'Matching pairs'])(
    'the %s bullet says a right answer counts as known but hard',
    (name) => {
      expect(bullet(name), `the ${name} bullet`).not.toBe('');
      expect(bullet(name)).toMatch(/\bhard\b/i);
    },
  );

  it('the Stats line no longer says slow answers count', () => {
    expect(readme).not.toMatch(/Slow and one-slip answers/);
  });
});

describe('iPhone checklist (plan.md step 4)', () => {
  it("the Multiple choice section checks a right pick's next date is sooner than a typed one's", () => {
    const list = read('../docs/iphone-checklist.md');
    const section = list.split(/\n## /).find((s) => s.startsWith('Multiple choice')) ?? '';
    expect(section).toMatch(/(sooner|earlier)[^\n]*typ/i);
  });
});
