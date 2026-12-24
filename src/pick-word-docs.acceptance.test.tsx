import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { JourneyScreen } from './progress/JourneyScreen';
import { shown } from './today/fixtures';

// Acceptance, M13 13.6b plan.md step 2 "Docs": "Journey level 2 "Multiple choice or Pick the word"
// (re-pin `journey-screen.acceptance.test.tsx:134`); README: the Review, multiple choice bullet says
// which cards play Pick the word, and a **Pick the word** bullet beside Multiple choice's; checklist
// Milestone 13 items (sentence with a blank, VoiceOver reads "blank", dark mode, a miss, a deck under
// 4 words never plays Pick the word)". Milestone plan "README, docs": "Every part updates the README
// section it changes and adds its iPhone checks to `docs/iphone-checklist.md`"; Q8 "iPhone checks …
// after M13: Swipe, Spell, Pick". Only what the plan states is pinned; the wording is the author's.
// Harness as journey-recall and readme-backup-v7.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const flat = (s: string) => s.replace(/\s+/g, ' ');

const page = shown(renderToString(<JourneyScreen cards={[]} day={undefined} onBack={() => {}} />));
/** A level's note after its days: with no cards, each level's count "0 words" follows it. */
const noteAfter = (days: string) => page.match(new RegExp(`${days} · (.*?) 0 words`))?.[1];

/** The README's bullets (each with any text up to the next bullet), whitespace flattened. */
const bullets = read('../README.md')
  .split(/\n(?=- \*\*)/)
  .map(flat);
const bulletAt = (name: string) => bullets.findIndex((b) => b.startsWith(`- **${name}**`));

/** The checklist's Milestone 13 items that name Pick the word. */
const pickItems = flat(read('../docs/iphone-checklist.md'))
  .split('- [ ]')
  .filter((item) => /Milestone 13\b/.test(item) && /Pick the word/.test(item));
const milestone13 = pickItems.join(' ');

describe('Journey (plan.md step 2)', () => {
  // plan step 2 "Journey level 2 "Multiple choice or Pick the word""; design "2 Recognise |
  // Multiple choice; Pick the word that fits …"
  // M13 13.7c-2: Swipe true or false joins Recognise.
  it('Recognise reads "Gap under 3 days · Multiple choice, Pick the word or Swipe true or false"', () => {
    expect(noteAfter('Gap under 3 days')).toBe(
      'Multiple choice, Pick the word or Swipe true or false',
    );
  });
});

describe('README (plan.md step 2)', () => {
  // plan step 2 "the Review, multiple choice bullet says which cards play Pick the word"
  it('the Review, multiple choice bullet names Pick the word', () => {
    const at = bulletAt('Review, multiple choice');
    expect(at, 'a Review, multiple choice bullet').toBeGreaterThanOrEqual(0);
    expect(bullets[at]).toContain('Pick the word');
  });

  // plan step 2 "a **Pick the word** bullet beside Multiple choice's"
  it('has a Pick the word bullet next to Multiple choice’s', () => {
    const pick = bulletAt('Pick the word');
    expect(pick, 'a **Pick the word** bullet').toBeGreaterThanOrEqual(0);
    expect(Math.abs(pick - bulletAt('Multiple choice'))).toBe(1);
  });

  // design "Pick the word that fits (example with a blank, 4 words from the same deck …) | Hard";
  // milestone 13.6b "right = Hard, wrong = Again". "known but hard" is the README's name for Hard
  // (Multiple choice's bullet: "A right pick counts as known but hard"; 13.2 note: "counts as
  // known" means Good).
  it('the Pick the word bullet says the example shows a blank and a right pick is known but hard', () => {
    const bullet = bullets[bulletAt('Pick the word')] ?? '';
    expect(bullet).toMatch(/blank/i);
    expect(bullet).toContain('known but hard');
  });
});

describe('iPhone checklist, Milestone 13 (plan.md step 2)', () => {
  // plan step 2 "checklist Milestone 13 items (sentence with a blank, VoiceOver reads "blank",
  // dark mode, a miss, a deck under 4 words never plays Pick the word)"; P2-2 "checklist "never
  // plays Pick the word""
  it.each([
    ['the sentence with a blank', /blank/],
    ['VoiceOver reading "blank"', /VoiceOver.{0,200}?["“]blank["”]/],
    ['dark mode', /\bdark\b/i],
    ['a miss', /\bmiss|\bwrong\b/i],
  ])('a Milestone 13 Pick the word item covers %s', (_, pattern) => {
    expect(milestone13, 'a Milestone 13 item naming Pick the word').not.toBe('');
    expect(milestone13).toMatch(pattern);
  });

  it('one item says a deck under 4 words never plays Pick the word', () => {
    const item = pickItems.find((text) => text.includes('never plays Pick the word'));
    expect(item, 'an item saying "never plays Pick the word"').toBeDefined();
    expect(item).toMatch(/\b(?:3|4|three|four)\b/i);
  });
});
