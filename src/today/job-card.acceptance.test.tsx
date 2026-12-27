import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import type { Outcome } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { deck, elements, keys, props, ready, shown } from './fixtures';
import { stripAriaHidden, stripVisuallyHidden } from './fixtures';
import { levelRounds } from './rounds';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan.md Step 2 "Today's job card and rows". request.md:116 "rounds as a job list
// showing '9 of 11 right' when done"; request.md:142-143 the mock's round list (tick / number,
// name, games, "9 of 11 right"), Start; request.md:155-158 the design: h2 "Today's job" with
// "11 of 21 cards" on the right, rows of a 32px mark (done: green disc with ✓; next: 3px coral
// ring with the number), name over games, "9 of 11 right" (done) or "10 cards" on the right, then
// the Start button inside the card; request.md:149 Keep going below Today's job; request.md:146-147
// empty states keep today's content; request.md:134 Reduce Motion; request.md:25 coral = the next
// action, all text WCAG AA; request.md:53/102 Q6 320 pt and large text (recommendation: nothing
// truncates). Names (classes, labels) are plan.md's.

const html = (state: TodayState) => renderToString(<TodayView {...props(state)} />);
const DAY = '2026-03-10';

/** A ready day over `cards` built directly, so answers can hold any outcome. */
const dayOf = (
  cards: StoredCard[],
  answered: Record<string, Outcome>,
  extra: Partial<DayRecord> = {},
): TodayState => ({
  status: 'ready',
  day: { day: DAY, reviews: cards.map((c) => c.key), newCards: [], answered, ...extra },
  cards,
  streak: 0,
});
const all = (ks: string[], outcome: Outcome) => Object.fromEntries(ks.map((k) => [k, outcome]));

const decode = (s: string) =>
  s
    .replace(/&#39;|&apos;|&#x27;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"');
const text = (markup: string) => decode(shown(markup));

const jobCards = (markup: string) => elements(markup, 'today-job');
const jobCard = (markup: string) => {
  const cards = jobCards(markup);
  expect(cards, 'one .today-job').toHaveLength(1);
  return cards[0];
};
const rowsOf = (markup: string) => elements(markup, 'round-row').filter((r) => r.startsWith('<li'));
const countText = (markup: string) => {
  const found = elements(jobCard(markup), 'today-job__count');
  expect(found, 'one .today-job__count').toHaveLength(1);
  return text(found[0]);
};

// --- Fixtures -------------------------------------------------------------------------------
// One round of 11 multiple-choice reviews (rounds are about 10 or more, so 11 stay one round);
// a review is guessed at 8 s, so 11 left are "about 2 min".
const ELEVEN = deck(11);
const FRESH_11 = ready(ELEVEN);
// One round of 8; 5 answered → "3 of 8 left", 3 × 8 s → "about 1 min".
const PART_8 = ready(deck(8), keys(5));

// Three rounds over 32 cards (M14 14.3a-2: by level): New words 8, Recognise 16 and Master 8.
const THREE = deck(32);
const slice = (from: number, n = 8) => THREE.slice(from, from + n).map((c) => c.key);
const GROUPS = { typing: slice(16), newCards: slice(24) };
const threeDay = (answered: Record<string, Outcome>): TodayState => {
  const state = ready(THREE, [], GROUPS) as Extract<TodayState, { status: 'ready' }>;
  return { ...state, day: { ...state.day!, answered } };
};
const roundKeys = (i: number) =>
  levelRounds((threeDay({}) as { day: DayRecord }).day, THREE)[i].cards.map((c) => c.key);
const R1 = roundKeys(0);
const R2 = roundKeys(1);
// New words done with 2 wrong; 6 of Recognise answered (14 in all).
const OPEN_THREE = threeDay({
  ...all(R1, 'right'),
  ...all(R1.slice(0, 2), 'wrong'),
  ...all(R2.slice(0, 6), 'right'),
});

// Complete days, one round of 11, each answered.
const MIXED = dayOf(ELEVEN, { ...all(keys(11), 'right'), k0: 'wrong', k1: 'wrong' });
// k0 (answered wrong) archived after answering: 10 live cards, 1 of them wrong.
const ARCHIVED_AFTER = dayOf(
  ELEVEN.map((c) => (c.key === 'k0' ? { ...c, archived: true } : c)),
  { ...all(keys(11), 'right'), k0: 'wrong', k1: 'wrong' },
);
// A complete day of 11 over a deck of 15: 4 words left over, so Keep going offers them.
const COMPLETE_WITH_MORE: TodayState = {
  status: 'ready',
  day: { day: DAY, reviews: keys(11), newCards: [], answered: all(keys(11), 'right') },
  cards: deck(15),
  streak: 1,
};

const NO_DAY: DayRecord = { day: DAY, reviews: [], newCards: [], answered: {} };
const NOTHING_DUE: TodayState = { status: 'ready', day: NO_DAY, cards: deck(6), streak: 0 };
const EMPTY: TodayState = { status: 'ready', day: NO_DAY, cards: [], streak: 0 };
const ALL_ARCHIVED: TodayState = {
  ...{ status: 'ready', day: NO_DAY, cards: deck(6, { archived: true }) },
  streak: 0,
};

// --- The card -------------------------------------------------------------------------------
describe("the Today's job card (plan Step 2)", () => {
  // M14 14.4a: the Today line over a card of rows; "Today" is seen, "Today's job" heard.
  it.each([
    ['an open day', FRESH_11],
    ['a complete day', MIXED],
  ])(
    '%s: one section.today-job labelled by its h2, seen "Today", heard "Today\'s job"',
    (_, state) => {
      const card = jobCard(html(state));
      const open = card.slice(0, card.indexOf('>') + 1);
      expect(open).toMatch(/^<section\b/);
      expect(open).toMatch(/\bclass="today-job"/);
      expect(open).toContain('aria-labelledby="today-job-title"');
      const h2 = /<h2\b([^>]*)>([\s\S]*?)<\/h2>/.exec(card);
      expect(h2, 'an h2 in the card').not.toBeNull();
      expect(h2![1]).toContain('id="today-job-title"');
      expect(h2![1]).toContain('class="today-job__title"');
      expect(text(stripAriaHidden(h2![2]))).toMatch(/^Today['’]s job$/);
      expect(text(stripVisuallyHidden(h2![2]))).toBe('Today');
    },
  );

  // M14 14.4b: a nothing-due day has the Today line (for the streak) but no card of rows.
  it.each([
    ['a nothing-due day', NOTHING_DUE],
    ['an empty deck', EMPTY],
    ['every card archived', ALL_ARCHIVED],
  ])('%s: no job card', (_, state) => {
    expect(elements(html(state), 'today-job__card')).toEqual([]);
  });

  it.each([
    // M14 14.4a: "36 cards left · 13 min"; a finished day "11 cards done".
    ['fresh, one round of 11', FRESH_11, '11 cards left · 2 min'],
    ['5 of 8 answered', PART_8, '3 cards left · 1 min'],
    ['complete, 11 cards', MIXED, '11 cards done'],
    ['complete, one of 11 archived since', ARCHIVED_AFTER, '10 cards done'],
  ])('count, %s: the expected text, not aria-hidden', (_, state, expected) => {
    const markup = html(state);
    expect(countText(markup)).toBe(expected);
    const tag = /<\w+\b[^>]*class="today-job__count"[^>]*>/.exec(jobCard(markup))![0];
    expect(tag).not.toContain('aria-hidden');
  });

  it('three rounds, 14 answered: "18 cards left · N min"', () => {
    expect(countText(html(OPEN_THREE))).toMatch(/^18 cards left · \d+ min$/);
  });

  // M14 14.3b-2: the big Start button went (no-start-button.acceptance pins its absence); the
  // shortcuts row (Words, Add, Stats) stays the card's last element.
  it.each([
    ['fresh', FRESH_11],
    ['part-done Recognise', PART_8],
    ['New words done, Recognise begun', OPEN_THREE],
  ])("%s: the shortcuts end the card's day", (_, state) => {
    // M14 14.4a: the card of rows under the Today line.
    expect(elements(jobCard(html(state)), 'today-job__card')[0]).toMatch(
      /class="round-list"[^]*<nav class="today-shortcuts"[^]*<\/nav><\/div>$/,
    );
  });

  it.each([
    ['open', FRESH_11],
    ['part-done', OPEN_THREE],
    // M14 14.4b: no band; the job card follows Words mastered, with no hero card between.
  ])('%s day: no band and no hero card; the job card follows Words mastered', (_, state) => {
    const markup = html(state);
    expect(markup).not.toContain('today-band');
    expect(markup).not.toContain('today-hero');
    expect(markup.indexOf(jobCard(markup))).toBeGreaterThan(
      markup.indexOf('class="card mastered"'),
    );
  });

  it('complete day: the job card keeps "Day complete!" (M14 14.4b: under the Today line)', () => {
    expect(text(elements(jobCard(html(MIXED)), 'today-hero')[0] ?? '')).toContain('Day complete!');
  });

  it('complete day: Keep going comes after the job card', () => {
    const markup = html(COMPLETE_WITH_MORE);
    const card = jobCard(markup);
    const keepGoing = markup.indexOf('class="card keep-going"');
    expect(keepGoing, 'Keep going shows').toBeGreaterThan(-1);
    expect(keepGoing).toBeGreaterThan(markup.indexOf(card) + card.length - 1);
  });

  it('the round list sits inside the job card', () => {
    const card = jobCard(html(OPEN_THREE));
    expect(elements(card, 'round-list')).toHaveLength(1);
    // Level practice LP1b: 3 rounds, then grey Build and Recall rows (these cards have no schedule).
    expect(rowsOf(card)).toHaveLength(5);
  });
});
