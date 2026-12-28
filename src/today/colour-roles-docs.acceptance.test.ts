import { describe, expect, it } from 'vitest';

// Acceptance, plan step 4 "Docs" (with P1-2, P1-3, P1-7/8). request.md:125 "no coloured band";
// request.md:123 "page background #f6f7fb"; request.md:117 "Recolour today's Today elements to
// their roles". Docs keep the word "band" (P1-3); only "teal" goes from Today's band.

const { readFileSync } = (await import('node:fs' as string)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};
const doc = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\s+/g, ' ');
const readme = doc('../../README.md');
const checklist = doc('../../docs/iphone-checklist.md');

/** The README's `## Today` section, up to the next `## ` heading. */
const todaySection = () => {
  const start = readme.indexOf('## Today');
  const end = readme.indexOf(' ## ', start + 1);
  return readme.slice(start, end === -1 ? undefined : end);
};
/** Every `- [ ]` checklist item, whitespace collapsed. */
const items = checklist.split('- [ ]').slice(1);
const someItem = (...patterns: RegExp[]) => items.some((i) => patterns.every((p) => p.test(i)));

// The stop-reached moment (Round done, "You reached …", Pip in a gold circle) keeps its own teal
// band (app.css "A stop reached: a teal band"); it is not Today's band and stays out of scope.
const STOP_REACHED = /You reached|Pip cheering/;

describe('README (plan step 4, P1-3)', () => {
  it("the Today section no longer calls Today's band teal", () => {
    const sentences = todaySection().split(/(?<=[.!?])\s/);
    const teal = sentences.filter((s) => /teal band/.test(s) && !STOP_REACHED.test(s));
    expect(teal).toEqual([]);
  });
});

describe('checklist (plan step 4, P1-2, P1-7/8)', () => {
  // request.md:125 "no coloured band"; request.md:123 the light grey page. M14 14.4b: the band went;
  // the Today line sits plain on the page instead.
  it('has an item for the Today line, plain on the light grey page, in light and dark', () => {
    expect(someItem(/Today line/, /grey/i, /page/i, /light and dark/)).toBe(true);
  });

  // P1-7 "light-mode status-bar strip vs the grey page".
  it('has an item for the light-mode status-bar area matching the page', () => {
    expect(someItem(/status.bar/i, /light/i, /page/i, /match|same/i)).toBe(true);
  });

  // Plan step 3/4: the deck buttons, Today and Import (P1-2), outlined. LT2a: Practise weak words'
  // outlined tile went with it, and its checklist item.
  it.each([
    ['the starter decks on Today', [/deck/i, /Today/]],
    ['the starter decks on Import', [/deck/i, /Import/]],
  ] as [string, RegExp[]][])('has an item for %s as outlined (ghost) buttons', (_, patterns) => {
    expect(someItem(...patterns, /outlined|ghost/i)).toBe(true);
  });

  // P1-8 "the Day complete card's ledge on the grey page; confetti over the page".
  it('has an item for the Day complete card and confetti on the grey page', () => {
    expect(someItem(/Day complete/, /confetti/, /grey/i, /page/i)).toBe(true);
  });

  it.each([
    ['teal band', /teal band/],
    ['teal **Practise', /teal \*\*Practise/],
    ['three teal buttons', /three teal buttons/],
  ])('no item says "%s" about Today', (_, phrase) => {
    expect(items.filter((i) => phrase.test(i) && !STOP_REACHED.test(i))).toEqual([]);
  });
});
