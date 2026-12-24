import { describe, expect, it } from 'vitest';

// Acceptance, plan step 5 (docs): "README review list (Build words unscramble), the staged-rounds
// line, the Build level text (drop "Build words play as Recognise words do, for now"), an
// Unscramble game bullet; docs/iphone-checklist.md: unscramble at 320 pt …, light and dark, Reduce
// Motion (no pop, no shake), VoiceOver (letter labels, "Your answer so far" …), a wrong check
// shakes and shows the back." request.md roadmap 7.4 "Needs dark mode, Reduce Motion, VoiceOver";
// roadmap M9 "unscramble and hint typing count as known but hard".
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const flat = (s: string) => s.replace(/\s+/g, ' ');
const readme = flat(readFileSync(new URL('../README.md', import.meta.url), 'utf8'));
const checklist = readFileSync(new URL('../docs/iphone-checklist.md', import.meta.url), 'utf8');
const items = checklist
  .split(/^- /m)
  .slice(1)
  .map((item) => flat(item));
const bullets = readme.split(' - ');

describe('README (plan step 5)', () => {
  // M13 13.1 (design: Build right = Good) changed "known but hard" to "known".
  it('has an Unscramble game bullet: letter tiles, a right answer known', () => {
    const bullet = bullets.find((b) => b.startsWith('**Unscramble**')) ?? '';
    expect(bullet).toMatch(/tile/i);
    expect(bullet).toMatch(/right answer counts as known/);
    expect(bullet).not.toMatch(/known but hard/);
  });

  it('lists Build words (3 days or more) as reviewed by unscramble', () => {
    const review = bullets.filter((b) => b.startsWith('**Review'));
    expect(review.some((b) => /unscramble/i.test(b) && /3 days/.test(b))).toBe(true);
  });

  it('names the unscramble stage in the staged-rounds line', () => {
    const staged = readme.slice(readme.indexOf('Inside a round each game is a stage'));
    expect(staged.slice(0, 200)).toMatch(/unscramble/i);
  });

  it('no longer says Build words play as Recognise words do', () => {
    expect(readme).not.toContain('Build words play as Recognise words do, for now');
  });
});

describe('iPhone checklist (plan step 5)', () => {
  it.each([
    ['unscramble at 320 pt', /320/],
    ['unscramble in dark mode', /dark/i],
    ['unscramble under Reduce Motion', /Reduce Motion/],
    ['VoiceOver letter labels', /VoiceOver.*(Letter|Your answer so far)/],
    ['a wrong check shakes', /shake/i],
  ])('has an unticked item for %s', (_, b) => {
    const unscramble = items.filter((item) => /^\[ \]/.test(item) && /unscramble/i.test(item));
    expect(unscramble.some((item) => b.test(item))).toBe(true);
  });
});
