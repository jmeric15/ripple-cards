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
  // M13 13.1 (design: Build right = Good) changed "known but hard" to "known". M13 13.4: the game
  // is Spell the word (was Unscramble): the meaning shown, the word's letters dealt.
  it('has a Spell the word game bullet: letter tiles, a right answer known', () => {
    const bullet = bullets.find((b) => b.startsWith('**Spell the word**')) ?? '';
    expect(bullet).toMatch(/tile/i);
    expect(bullet).toMatch(/right answer counts as known/);
    expect(bullet).not.toMatch(/known but hard/);
    expect(bullets.some((b) => b.startsWith('**Unscramble**'))).toBe(false);
  });

  // M13 13.4 plan step 3: what the Spell the word bullet says.
  it.each([
    ['Build words, the meaning shown, the word’s letters dealt', [/Build/, /meaning/, /letter/]],
    ['an accented or stressed letter is one tile', [/accent/i, /stress/i, /one tile/]],
    ['a word with alternatives deals its first one', [/alternatives/, /first/]],
    [
      'over 20 letters or one letter repeated plays multiple choice',
      [/over 20 letters/, /one letter repeated/, /multiple choice/],
    ],
    [
      'a back-to-front card at Build plays multiple choice',
      [/multiple choice[^.]*back-to-front card at Build/],
    ],
  ])('the Spell the word bullet says %s', (_, patterns) => {
    const bullet = bullets.find((b) => b.startsWith('**Spell the word**')) ?? '';
    for (const pattern of patterns) expect(bullet).toMatch(pattern);
  });

  it('lists Build words (3 days or more) as reviewed by Spell the word', () => {
    const review = bullets.filter((b) => b.startsWith('**Review'));
    expect(review.some((b) => /Spell the word/.test(b) && /3 days/.test(b))).toBe(true);
  });

  it('names the Spell the word stage in the staged-rounds line', () => {
    const staged = readme.slice(readme.indexOf('Inside a round each game is a stage'));
    expect(staged.slice(0, 200)).toMatch(/Spell the word, then Sentence builder/);
    expect(readme).toContain('**Next: Spell the word**');
  });

  // M13 13.5: Sentence builder moved to Recall (2–8 words; the day's pick when Fill the gap fits too).
  it('lists Sentence builder under Recall, not Build', () => {
    const review = (name: string) => bullets.find((b) => b.startsWith(`**Review, ${name}**`)) ?? '';
    expect(review('Spell the word')).not.toMatch(/Sentence builder/);
    expect(review('typing with a hint')).toMatch(/holds its word plays Fill the gap/);
    expect(review('typing with a hint')).toMatch(/2–8 words .*Sentence builder/);
    expect(review('typing with a hint')).toMatch(/picked for the day/);
    const sentence = bullets.find((b) => b.startsWith('**Sentence builder**')) ?? '';
    expect(sentence).toMatch(
      /^\*\*Sentence builder\*\* \(Recall words whose example has 2–8 words\)/,
    );
    expect(sentence).toMatch(/play Fill the gap or the hint/);
    expect(readme).not.toContain('2–12');
  });

  // M13 13.4 plan step 3: every README place that named Unscramble now names Spell the word.
  it('no longer names Unscramble', () => {
    expect(readme).not.toMatch(/unscrambl/i);
  });

  it('no longer says Build words play as Recognise words do', () => {
    expect(readme).not.toContain('Build words play as Recognise words do, for now');
  });
});

describe('iPhone checklist (plan step 5)', () => {
  // M13 13.5: Sentence builder's items say Recall, 2–8 words.
  it('has Sentence builder at Recall, 2–8 words', () => {
    expect(checklist).not.toMatch(/2–12|Build word whose example/);
    expect(
      items.some((item) =>
        /Recall word whose example has 2–8 words plays \*\*Sentence builder\*\* before the hint stage/.test(
          item,
        ),
      ),
    ).toBe(true);
    expect(
      items.some((item) =>
        /^\[ \] Milestone 13: a Recall word .*Sentence builder.*Build word never/.test(item),
      ),
    ).toBe(true);
  });

  // M13 13.4 plan step 3: the section is renamed and gets Milestone 13 items.
  it('has a Spell the word section with Milestone 13 items', () => {
    expect(checklist).toMatch(/^## Spell the word$/m);
    expect(checklist).not.toMatch(/^## Unscramble$/m);
    const m13 = items.filter((item) => /^\[ \] Milestone 13: /.test(item));
    for (const pattern of [
      /meaning/,
      /one tile/,
      /back-to-front card at Build/,
      /VoiceOver.*Letter ж/,
    ]) {
      expect(m13.some((item) => pattern.test(item))).toBe(true);
    }
  });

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
