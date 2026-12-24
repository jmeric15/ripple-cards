import { h } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { JourneyScreen } from './progress/JourneyScreen';
import { shown } from './today/fixtures';

// Acceptance, M13 13.7c-2 plan.md v3 step 2 "Docs" (sources per test in acceptance/index.md). Key
// phrases only, not the prose. Harness as pick-word-docs.acceptance.test.tsx.
const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const flat = (s: string) => s.replace(/\s+/g, ' ');

const bullets = read('../README.md')
  .split(/\n(?=- \*\*)/)
  .map(flat);
const bullet = (name: string) => bullets.find((b) => b.startsWith(`- **${name}**`)) ?? '';
/** The checklist's Milestone 13 items under a heading naming Swipe ("## Swipe true or false"). */
const swipeItems = read('../docs/iphone-checklist.md')
  .split(/\n(?=## )/)
  .filter((section) => /^## [^\n]*Swipe/.test(section))
  .flatMap((section) => flat(section).split('- [ ]'))
  .filter((item) => /Milestone 13\b/.test(item))
  .join(' ');
const page = shown(
  renderToString(h(JourneyScreen, { cards: [], day: undefined, onBack: () => {} })),
);

describe('README (plan.md step 2)', () => {
  it('the stage order names Swipe true or false after Pick the word and before Spell the word', () => {
    const order = flat(read('../README.md')).match(/[^.]*then Pick the word[^.]*\./)?.[0] ?? '';
    const at = (name: string) => order.indexOf(name);
    expect(at('Swipe true or false')).toBeGreaterThan(at('Pick the word'));
    expect(at('Spell the word')).toBeGreaterThan(at('Swipe true or false'));
  });

  it('the Recognise bullet says about half swipe, and a back-to-front card never does', () => {
    const recognise = bullet('Review, multiple choice');
    expect(recognise).toMatch(/half/i);
    expect(recognise).toMatch(/back-to-front[^.]*never swipes/i);
  });

  it.each([
    ['the True and False buttons', /\bTrue\b.*\bFalse\b/],
    ['each word asked twice', /twice/],
    ['both right: known but hard', /known but hard/],
    ['a miss waiting for Next', /\bNext\b/],
    ['no timer', /no timer/i],
  ])('a Swipe true or false bullet says %s', (_, phrase) => {
    expect(bullet('Swipe true or false')).toMatch(phrase);
  });

  it('gives no odds for a swipe guess (such as "1 in 4")', () => {
    const swipe = bullet('Swipe true or false') + bullet('Review, multiple choice');
    expect(swipe).toContain('Swipe');
    expect(swipe).not.toMatch(/\b1 in \d|\bone in (two|four)|\d+ ?%|\bodds\b/i);
  });
});

describe('Journey and the iPhone checklist (plan.md step 2)', () => {
  it('Journey level 2 names Swipe true or false beside Multiple choice and Pick the word', () => {
    const note = page.match(/Gap under 3 days · (.*?) 0 words/)?.[1] ?? '';
    expect(note).toMatch(/Multiple choice.*Pick the word.*Swipe true or false/);
  });

  it.each([
    ['the Next card or stage after Pick the word', /Pick the word/],
    ['dark mode', /\bdark\b/i],
    ['VoiceOver', /VoiceOver/],
    ['Reduce Motion', /Reduce Motion/],
    ['a back-to-front card never swiping', /back-to-front/],
    ['a miss waiting for Next', /\bNext\b/],
  ])('a Milestone 13 Swipe item covers %s', (_, phrase) => {
    expect(swipeItems).toMatch(phrase);
  });
});
