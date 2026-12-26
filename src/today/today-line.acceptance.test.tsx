import { renderToString } from 'preact-render-to-string';
import { describe, expect, it } from 'vitest';
import { decls, parse, values } from '../design/testReading';
import type { Outcome } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { deck, elements, keys, props, ready, shown, stripVisuallyHidden } from './fixtures';
import { stylesheets, voiced } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan Step 2 "The Today line" (Decision 6). Milestone entry 14.4a: "Today · 36 cards
// left · 13 min". Design (ripple-m13-16-design.md:30-38): "'Today · 69 cards · 15 min'" above one
// row per round. The approved mock-up: a large "Today" with "36 cards left · 13 min" beside it,
// then a card of rows (the Today line outside the card's box). Decision 6: the hidden h1 stays the
// only Today heading VoiceOver hears; the job section becomes section.today-job (not a card) with
// an h2 whose visible "Today" is aria-hidden and whose hidden text stays "Today's job", the count,
// then div.card.today-job__card holding the catch-up line, the rows, best run and shortcuts.
// Count: "N cards left · M min" (M = the rows' minutes summed); a finished day "N cards done".
// Seconds a card (rounds.ts SECONDS): a review 8, typed 15; each row rounds up.
const html = (state: TodayState) => renderToString(<TodayView {...props(state)} />);
const DAY = '2026-03-10';
const decode = (s: string) => s.replace(/&#39;|&apos;|&#x27;/g, "'").replace(/&amp;/g, '&');
/** What the eye reads: visually-hidden words left out. */
const seen = (markup: string) => decode(shown(stripVisuallyHidden(markup)));
/** What VoiceOver reads: aria-hidden words left out. */
const heard = (markup: string) => decode(voiced(markup));

const one = (markup: string, cls: string) => {
  const found = elements(markup, cls);
  expect(found, `one .${cls}`).toHaveLength(1);
  return found[0];
};
const section = (markup: string) => one(markup, 'today-job');
const inner = (markup: string) => one(section(markup), 'today-job__card');
const title = (markup: string) => {
  const h2 = /<h2\b[^>]*>[\s\S]*?<\/h2>/.exec(section(markup))?.[0];
  expect(h2, 'an h2 in the Today section').toBeDefined();
  return h2!;
};
const countText = (markup: string) => decode(shown(one(section(markup), 'today-job__count')));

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

// One round of 11 reviews: 11 × 8 s = 88 s → 2 min (job-card.acceptance's "about 2 min").
const FRESH_11 = ready(deck(11));
// One round of 8, 5 answered right: 3 left, 3 × 8 s → 1 min; best run 5.
const PART_8 = ready(deck(8), keys(5));
// 7 of 8 answered: 1 left, 8 s → 1 min (never "0 min").
const ONE_LEFT = ready(deck(8), keys(7));
// Recognise 8 × 8 s = 64 s → 2 min; Master 5 typed × 15 s = 75 s → 2 min: 4, the rows' sum
// (row-text.acceptance; the day's 139 s rounded up once would be 3).
const TWO_ROUNDS = ready(deck(13), [], { typing: keys(13).slice(8) });
const ELEVEN = deck(11);
const MIXED = dayOf(ELEVEN, { ...all(keys(11), 'right'), k0: 'wrong', k1: 'wrong' });
// k0 archived after it was answered: 10 live cards.
const ARCHIVED_AFTER = dayOf(
  ELEVEN.map((c) => (c.key === 'k0' ? { ...c, archived: true } : c)),
  { ...all(keys(11), 'right'), k0: 'wrong', k1: 'wrong' },
);
const NOTHING_DUE: TodayState = {
  ...{ status: 'ready', cards: deck(3), streak: 0 },
  day: { day: DAY, reviews: [], newCards: [], answered: {} },
};
// After time away: 60 overdue cards, 50 of them in today's queue, 10 waiting (catch-up line).
const OVERDUE = deck(60).map((card, i) => ({
  ...card,
  schedule: { due: 1000 + i, stability: 3, difficulty: 5, reps: 1, lapses: 0, lastReview: 1 },
}));
const CATCHING_UP = dayOf(OVERDUE, {}, { reviews: OVERDUE.slice(0, 50).map((c) => c.key) });

describe('the Today line: section, head and rows card (plan Step 2, Decision 6)', () => {
  it.each([
    ['an open day', FRESH_11],
    ['a finished day', MIXED],
  ])('%s: section.today-job, not a card, labelled by h2#today-job-title', (_, state) => {
    const markup = html(state);
    const open = section(markup).slice(0, section(markup).indexOf('>') + 1);
    expect(open).toMatch(/^<section\b/);
    expect(open).toMatch(/\bclass="today-job"/);
    expect(open).toContain('aria-labelledby="today-job-title"');
    expect(title(markup)).toMatch(/^<h2\b[^>]*\bid="today-job-title"/);
    expect(title(markup)).toMatch(/^<h2\b[^>]*\bclass="today-job__title"/);
  });

  it.each([
    ['an open day', FRESH_11],
    ['a finished day', MIXED],
  ])('%s: the head (title, count) sits above div.card.today-job__card, outside it', (_, state) => {
    const markup = html(state);
    const card = inner(markup);
    expect(card).toMatch(/^<div\b[^>]*\bclass="card today-job__card"/);
    expect(card).not.toContain('today-job__title');
    expect(card).not.toContain('today-job__count');
    const body = section(markup);
    expect(body.indexOf('today-job__count')).toBeLessThan(body.indexOf(card));
    expect(body.endsWith(`${card}</section>`)).toBe(true);
  });

  // Decision 6: <span aria-hidden="true">Today</span><span class="visually-hidden">Today's job</span>
  it('the h2: the eye reads "Today"; VoiceOver reads "Today\'s job"', () => {
    const h2 = title(html(FRESH_11));
    expect(seen(h2)).toBe('Today');
    expect(heard(h2)).toMatch(/^Today['’]s job$/);
    expect(h2).toMatch(/<(\w+)\b[^>]*aria-hidden="true"[^>]*>\s*Today\s*<\/\1>/);
  });

  // Decision 6: "VoiceOver keeps 'Today's job, heading', then the count"
  it('VoiceOver reads "Today\'s job", then "11 cards left · 2 min", then the rows', () => {
    expect(heard(section(html(FRESH_11)))).toMatch(/^Today['’]s job 11 cards left · 2 min /);
  });

  it('the eye reads "Today", then "11 cards left · 2 min"', () => {
    expect(seen(section(html(FRESH_11)))).toMatch(/^Today 11 cards left · 2 min /);
  });

  // Decision 6: the hidden h1 stays the only Today heading VoiceOver hears (new-home.acceptance
  // :82-91). Guard: passes at base too (the h2 there reads "Today's job").
  it.each([
    ['an open day', FRESH_11],
    ['a finished day', MIXED],
  ])('[guard] %s: one heading VoiceOver reads as "Today", the hidden h1, first', (_, state) => {
    const markup = html(state);
    expect(markup).toMatch(/^<h1 class="visually-hidden"[^>]*>Today<\/h1>/);
    const headings = [...markup.matchAll(/<(h[1-6])\b[^>]*>[\s\S]*?<\/\1>/g)].map((m) => m[0]);
    const today = headings.filter((h) => !/^<h\d\b[^>]*aria-hidden="true"/.test(h));
    expect(today.filter((h) => heard(h) === 'Today')).toHaveLength(1);
  });
});

describe('the Today line count (plan Step 2, Decision 6)', () => {
  it.each([
    ['fresh, one round of 11', '11 cards left · 2 min', FRESH_11],
    ['5 of 8 answered', '3 cards left · 1 min', PART_8],
    ['7 of 8 answered', '1 card left · 1 min', ONE_LEFT],
    // 17.0 (plan gate Q1): 139 s rounded up once, not the rows' 2 + 2.
    ['two rounds of 2 min each', '13 cards left · 3 min', TWO_ROUNDS],
    ['finished, 11 cards', '11 cards done', MIXED],
    ['finished, one of 11 archived since', '10 cards done', ARCHIVED_AFTER],
  ])('%s: "%s", not aria-hidden', (_, expected, state) => {
    const markup = html(state);
    expect(countText(markup)).toBe(expected);
    const tag = /<\w+\b[^>]*class="today-job__count"[^>]*>/.exec(section(markup))![0];
    expect(tag).not.toContain('aria-hidden');
  });

  // M14 14.4b: a nothing-due day gets the Today line too (for the streak), with no count or rows.
  it('a nothing-due day: the Today line with no count and no rows card', () => {
    const markup = html(NOTHING_DUE);
    expect(elements(markup, 'today-job__count')).toEqual([]);
    expect(elements(markup, 'today-job__card')).toEqual([]);
    expect(shown(markup)).not.toMatch(/cards? left/);
  });
});

describe('the rows card (plan Step 2, Decision 6)', () => {
  it('holds the rows and the best run', () => {
    const card = inner(html(PART_8));
    expect(elements(card, 'round-list')).toHaveLength(1);
    expect(elements(card, 'today-job__run').map(shown)).toEqual(['Best run so far: 5']);
  });

  it.each([
    ['fresh', FRESH_11],
    ['part-done', PART_8],
    ['two rounds', TWO_ROUNDS],
    ['finished', MIXED],
  ])('%s: the shortcuts are last in today-job__card, after the rows', (_, state) => {
    const card = inner(html(state));
    const nav = one(card, 'today-shortcuts');
    expect(card.indexOf('round-list')).toBeLessThan(card.indexOf(nav));
    expect(card.endsWith(`${nav}</div>`)).toBe(true);
  });

  it('after time away: the catch-up line is in the rows card, before the rows', () => {
    const card = inner(html(CATCHING_UP));
    const line = one(card, 'today-job__catch-up');
    expect(shown(line)).toMatch(/^Catching up: 50 today, the rest over /);
    expect(card.indexOf(line)).toBeLessThan(card.indexOf('round-list'));
  });
});

// Decision 6 CSS: `.today-job` keeps align-self: stretch and text-align: start and is a flex column
// with a gap; the inner card takes the flex column and --space-3 gap; `.today-job__title` leaves
// the rule it shares with `.card-head__title` so only it grows to --text-2xl (800).
describe('the Today line CSS (plan Step 2, Decision 6)', () => {
  const rules = parse(stylesheets());
  const exact = (sel: string) => new Map(decls(rules, (s) => s === sel));

  it('the title: --text-2xl, 800', () => {
    expect(values(rules, '.today-job__title', 'font-size').at(-1)).toBe('var(--text-2xl)');
    expect(values(rules, '.today-job__title', 'font-weight').at(-1)).toBe('800');
  });

  it("[guard] the cards' head titles keep --text-lg", () => {
    expect(values(rules, '.card-head__title', 'font-size')).toEqual(['var(--text-lg)']);
  });

  it('[guard] .today-job: a stretched flex column with a gap, text from the start', () => {
    const d = exact('.today-job');
    expect([d.get('display'), d.get('flex-direction'), d.get('align-self')]).toEqual([
      ...['flex', 'column', 'stretch'],
    ]);
    expect(d.get('text-align')).toBe('start');
    expect(d.get('gap')).toBeDefined();
  });

  it('.today-job__card: a flex column with a --space-3 gap', () => {
    const d = exact('.today-job__card');
    expect([d.get('display'), d.get('flex-direction'), d.get('gap')]).toEqual([
      ...['flex', 'column', 'var(--space-3)'],
    ]);
  });
});
