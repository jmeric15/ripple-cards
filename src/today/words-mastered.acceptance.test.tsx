import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decls, parse, type Rule } from '../design/testReading';
import { openCardsOf } from '../cards/reverse';
import { levelCounts } from '../stats/stats';
import type { DayRecord, StoredCard } from '../storage/db';
import {
  deck,
  elements,
  keys,
  props,
  shown,
  stripAriaHidden,
  stylesheets,
  voiced,
} from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan Step 1 "Words mastered card" (Decisions 1, 4, 5, 7). request.md:23 "make this
// new home screen with rounds and progress bar at top that shows number of words mastered".
// Milestone entry 14.4a: "WORDS MASTERED · 412 of 590 words", gold bar, "+21 this week" (active
// words, not `rev:`; mastered = Master level). Design (ripple-m13-16-design.md:30-38): "Top: Words
// mastered card: '412 of 590 words', gold bar, '+21 this week'". The approved mock-up: the kicker
// "Words mastered" (upper case), "+3 this week" on the right, "84 of 312 words" with the number
// large, a gold bar. Markup names (classes, ids, the `weekMastered` prop, `--mastered`) are the
// plan's (Decisions 3-4).
// LT3 (lean Today, Main board): "+N this week" moves onto the count line in success green, the gold
// bar becomes one bar of the five levels (Master's share is its segment's), VoiceOver hears one
// phrase with the level counts and Your journey ends the card; `countWeekMastered` counts any cards.
const DAY = 86_400_000;
const TODAY = '2026-03-10';
type Ready = Extract<TodayState, { status: 'ready' }>;
type ViewProps = Parameters<typeof TodayView>[0];

/** A word whose last answer left a gap of `gapDays` (21 or more: Master, level 5). */
const word = (key: string, gapDays?: number, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  ...(gapDays !== undefined && { schedule: gap(gapDays) }),
  ...extra,
});
const gap = (days: number) => ({
  ...{ due: days * DAY, lastReview: 0 },
  ...{ stability: 3, difficulty: 5, reps: 1, lapses: 0 },
});
const master = (n: number, prefix = 'm') => keys(n, prefix).map((k) => word(k, 30));
const recognise = (n: number, prefix = 'g') => keys(n, prefix).map((k) => word(k, 1));

/** A ready day over `cards` whose queue is `reviews` (none: Nothing due today). */
const dayOver = (cards: StoredCard[], reviews: string[], extra: Partial<Ready> = {}): Ready => ({
  ...{ status: 'ready', cards, streak: 0 },
  day: { day: TODAY, reviews, newCards: [], answered: {} },
  ...extra,
});
const html = (state: TodayState | undefined, extra: Partial<ViewProps> = {}) =>
  renderToString(<TodayView {...props(state as TodayState)} {...extra} />);

const cards = (markup: string) => elements(markup, 'mastered');
const card = (markup: string) => {
  const found = cards(markup);
  expect(found, 'one .mastered card').toHaveLength(1);
  return found[0];
};
const countLine = (markup: string) => {
  const found = elements(card(markup), 'mastered__count');
  expect(found, 'one .mastered__count').toHaveLength(1);
  return shown(found[0]);
};
/** Master's share of the bar: its segment's flex-grow over all the segments' (LT3). */
const fraction = (markup: string) => {
  const segments = [
    ...card(markup).matchAll(
      /class="[^"]*\bmastered__segment\b[^"]*level-swatch--(\w+)[^"]*"\s+style="flex-grow:\s*(\d+)/g,
    ),
  ];
  expect(segments.length, 'the bar has segments').toBeGreaterThan(0);
  const total = segments.reduce((sum, m) => sum + Number(m[2]), 0);
  return Number(segments.find((m) => m[1] === 'master')?.[2] ?? 0) / total;
};
const at = (markup: string, cls: string) => {
  const [found] = elements(markup, cls);
  expect(found, `.${cls}`).toBeDefined();
  return markup.indexOf(found);
};

// 412 Master of 590 (the milestone entry's example); one Recognise review keeps the day open.
const MILESTONE = dayOver([...master(412), ...recognise(178)], ['g0']);
// 84 Master of 312 (the mock-up's example), on a nothing-due day.
const MOCK_UP = dayOver([...master(84), ...recognise(228)], []);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 2, 10, 12));
});
afterEach(() => vi.useRealTimers());

describe('the Words mastered card (plan Step 1, Decisions 1, 4, 5)', () => {
  // Decision 4: <section class="card mastered" aria-labelledby="mastered-title"> headed by
  // <h2 id="mastered-title" class="mastered__title">Words mastered</h2>
  it('an open day: one section.card.mastered labelled by its h2 "Words mastered"', () => {
    const section = card(html(MILESTONE, { countWeekMastered: () => 21 }));
    const open = section.slice(0, section.indexOf('>') + 1);
    expect(open).toMatch(/^<section\b/);
    expect(open).toMatch(/\bclass="card mastered"/);
    expect(open).toContain('aria-labelledby="mastered-title"');
    const h2 = /<h2\b([^>]*)>([\s\S]*?)<\/h2>/.exec(section);
    expect(h2, 'an h2 in the card').not.toBeNull();
    expect(h2![1]).toContain('id="mastered-title"');
    expect(h2![1]).toContain('class="mastered__title"');
    expect(shown(h2![2])).toBe('Words mastered');
  });

  // Milestone entry "412 of 590 words", "+21 this week"; Decision 4 the number in its own span
  it('412 Master of 590 words, 21 this week: "412 of 590 words", the number large, "+21 this week"', () => {
    const markup = html(MILESTONE, { countWeekMastered: () => 21 });
    expect(countLine(markup)).toBe('412 of 590 words +21 this week');
    expect(elements(card(markup), 'mastered__number').map(shown)).toEqual(['412']);
    expect(shown(card(markup))).toContain('+21 this week');
  });

  // LT3 Main board: the kicker, then "84 of 312 words" with "+3 this week" on its line.
  it('the mock-up\'s day: "Words mastered", then "84 of 312 words +3 this week"', () => {
    const drawn = shown(stripAriaHidden(card(html(MOCK_UP, { countWeekMastered: () => 3 }))));
    expect(drawn).toMatch(/^Words mastered\b/);
    expect(countLine(html(MOCK_UP, { countWeekMastered: () => 3 }))).toBe(
      '84 of 312 words +3 this week',
    );
  });

  // LT3: VoiceOver reads the heading, then one phrase with the count, the week and the level
  // counts, then Your journey; the drawn count, bar and levels are aria-hidden.
  it('VoiceOver reads the heading, one phrase with the levels, then Your journey', () => {
    const section = card(html(MILESTONE, { countWeekMastered: () => 21 }));
    expect(voiced(section)).toBe(
      'Words mastered 412 of 590 words mastered, +21 this week: 0 Meet, 178 Recognise, 0 Build, 0 Recall, 412 Master Your journey',
    );
    expect(section).toContain('mastered__segment');
    expect(stripAriaHidden(section)).not.toContain('mastered__segment');
  });

  // Decision 1: levelCounts over the stored `cards` (every deck, paused included), never `open`
  // (paused decks left out, reverses added). Stored: m0, m1, s0 Master; g0 Recognise; s1 Meet →
  // "3 of 5 words". Read from `open` it would be m0, m1, g0 and their 3 reverses: "4 of 6 words".
  it('counts the stored words: a back-to-front deck and a paused deck give "3 of 5 words"', () => {
    const both = { reverse: { schedule: gap(30) } };
    const stored = [
      ...[word('m0', 30, both), word('m1', 30, both), word('g0', 1)],
      ...[word('s0', 30, { deck: 'Spanish' }), word('s1', undefined, { deck: 'Spanish' })],
    ];
    const state = dayOver(stored, ['g0'], { paused: ['Spanish'], reverseDecks: ['My words'] });
    const markup = html(state);
    // Guard: read from the open day's cards, the count would differ (4 Master of 6).
    const open = levelCounts(openCardsOf(stored, ['Spanish'], ['My words']));
    expect([open.at(-1), open.reduce((a, b) => a + b)]).toEqual([4, 6]);
    expect(countLine(markup)).toBe('3 of 5 words');
    expect(fraction(markup)).toBeCloseTo(0.6, 6);
  });

  // Decision 1 "archived left out"
  it('an archived Master word is left out of both numbers: "2 of 3 words"', () => {
    const stored = [...master(2), word('n0'), word('x0', 30, { archived: true })];
    expect(countLine(html(dayOver(stored, ['n0'])))).toBe('2 of 3 words');
  });

  // Decision 4: the fill's width is the fraction, inline as --mastered
  it.each([
    ['none mastered', '0 of 5 words', 0, deck(5)],
    ['every word mastered', '4 of 4 words', 1, master(4)],
  ])('%s: "%s", the bar at %d', (_, line, filled, stored) => {
    const markup = html(dayOver(stored, [stored[0].key]));
    expect(countLine(markup)).toBe(line);
    expect(fraction(markup)).toBeCloseTo(filled, 6);
  });

  // Decision 1 "'of 1 word' singular"
  it('one word, mastered: "1 of 1 word"', () => {
    expect(countLine(html(dayOver(master(1), [])))).toBe('1 of 1 word');
  });

  // Decision 1: count() formats "1,206"
  it('1,206 Master of 2,000: "1,206 of 2,000 words"', () => {
    const stored = [...master(1206), ...deck(794)];
    expect(countLine(html(dayOver(stored, [])))).toBe('1,206 of 2,000 words');
  });

  // Decision 2: "Hidden when 0 (no '+0') and until read"
  it.each([
    ['not read yet (unset)', {}],
    ['0 this week', { countWeekMastered: () => 0 }],
  ])('%s: no "+N this week"', (_, extra) => {
    const section = card(html(MILESTONE, extra));
    expect(shown(section)).not.toContain('this week');
    expect(shown(section)).not.toContain('+');
  });

  it('1 this week: "+1 this week"', () => {
    expect(shown(card(html(MILESTONE, { countWeekMastered: () => 1 })))).toContain('+1 this week');
  });

  // Gate 1 Unsettled 5: the usual number format (code review r1 c1).
  it('1,206 this week: "+1,206 this week"', () => {
    expect(shown(card(html(MILESTONE, { countWeekMastered: () => 1206 })))).toContain(
      '+1,206 this week',
    );
  });

  // Decision 3: "the last number stays shown while it is [re-read] (no flicker)": the day shown
  // while Today reloads keeps the card and its "+N".
  it('while Today reloads (the previous day kept on screen): the card keeps "+21 this week"', () => {
    const section = card(html(undefined, { previous: MILESTONE, countWeekMastered: () => 21 }));
    expect(shown(section)).toContain('412 of 590 words');
    expect(shown(section)).toContain('+21 this week');
  });
});

describe('where the card shows (plan Step 1, Decisions 1, 7)', () => {
  // Decision 1 "Shown in the job-card branch and the nothing-due branch"
  // M14 14.4b: first on Today (the band went); the Today line, then the shortcuts, follow it.
  it('a nothing-due day: the card shows first; the Today line follows it directly', () => {
    const markup = html(dayOver(deck(3), []), { countWeekMastered: () => 2 });
    expect(shown(markup)).toContain('Nothing due today'); // guard: the nothing-due branch
    expect(countLine(markup)).toBe('0 of 3 words +2 this week');
    expect(markup).not.toContain('today-band');
    const after = markup.slice(markup.indexOf(card(markup)) + card(markup).length);
    expect(after).toMatch(/^<section\b[^>]*class="[^"]*\btoday-job\b/);
  });

  // Decision 1 "never when every card is archived or there are none". Guards: pass at base too.
  it.each([
    ['every card archived', deck(4, { archived: true })],
    ['no cards', []],
  ])('[guard] %s: no card', (_, stored) => {
    expect(cards(html(dayOver(stored, []), { countWeekMastered: () => 3 }))).toEqual([]);
  });
});

// Decision 7, the job-card branch: band, Words mastered, Today line + rows card, paused line, Keep
// going, Since you started, Today so far, This week, Tomorrow. request.md:23 "progress bar at top
// ... Each round the different levels"; plan "What the user gets": the bar is followed directly by
// the day's rounds (the mock-up has nothing between them).
const right = (ks: string[]) => Object.fromEntries(ks.map((k) => [k, 'right' as const]));
// A complete day of 11 met words with 4 new words left over, a paused deck with a
// word in it (the paused line), and day records from 1 March (Since you started, This week).
const COMPLETE: DayRecord = {
  day: TODAY,
  reviews: keys(11),
  newCards: [],
  answered: right(keys(11)),
};
const EARLIER: DayRecord = {
  day: '2026-03-01',
  reviews: [],
  newCards: [],
  answered: right(['k0']),
};
const FULL_DAY: Ready = {
  ...{ status: 'ready', streak: 2, paused: ['Spanish'], day: COMPLETE, days: [EARLIER, COMPLETE] },
  cards: [
    ...recognise(11, 'k'),
    ...keys(4, 'n').map((k) => word(k)),
    word('s0', 30, { deck: 'Spanish' }),
  ],
};
const withDay = (day: Partial<DayRecord>): Ready => ({ ...FULL_DAY, day: { ...COMPLETE, ...day } });
// LT1: Since you started, Today so far and This week went. LT2b: Keep going went.
const JOB_ORDER = ['mastered', 'today-job', 'today-paused'];

describe('the order on Today (plan Step 1, Decision 7)', () => {
  it('[guard] the complete day shows every section the order names', () => {
    const markup = html(FULL_DAY);
    for (const cls of JOB_ORDER) expect(elements(markup, cls), `.${cls}`).not.toEqual([]);
  });

  // M14 14.4b: the band went; Words mastered leads.
  it('a complete day: Words mastered, Today, paused line', () => {
    const markup = html(FULL_DAY);
    const places = JOB_ORDER.map((cls) => at(markup, cls));
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });

  it('an open day with history: the Today section directly follows the Words mastered card', () => {
    const markup = html(withDay({ answered: right(keys(3)) }));
    const after = markup.slice(markup.indexOf(card(markup)) + card(markup).length);
    expect(after).toMatch(/^<section\b[^>]*class="[^"]*\btoday-job\b/);
  });

  // Decision 7, nothing-due branch (M14 14.4b: no band; the Today line after Words mastered)
  it('a nothing-due day: Words mastered, Today, paused line, shortcuts', () => {
    const markup = html(withDay({ reviews: [], answered: {} }));
    expect(shown(markup)).toContain('Nothing due today'); // guard: the nothing-due branch
    const order = ['mastered', 'today-job', 'today-paused', 'today-shortcuts'];
    const places = order.map((cls) => at(markup, cls));
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });
});

// Decision 4 (tokens only): the kicker --text-sm 800 upper case 0.08em muted; "+N this week"
// --text-sm 800 gold ink; the number --text-3xl 900 in --color-text; a 12 px --color-track track
// (radius the pill token, 999px) holding a --color-level-master fill whose width is calc(var(--mastered) * 100%);
// no motion. The design and mock-up: a gold bar.
describe('the Words mastered card CSS (plan Step 1, Decision 4)', () => {
  const rules = parse(stylesheets());
  const exact = (sel: string) => new Map(decls(rules, (s) => s === sel));
  const own: Rule[] = rules.filter((r) => r.selectors.some((s) => s.startsWith('.mastered')));
  const all = decls(own, () => true);
  const has = (property: string, value: RegExp) =>
    all.some(([p, v]) => p === property && value.test(v));
  const fill = (value: RegExp) => has('background', value) || has('background-color', value);

  it('the kicker: small, 800, upper case, 0.08em, muted', () => {
    const d = exact('.mastered__title');
    expect([d.get('font-size'), d.get('font-weight'), d.get('text-transform')]).toEqual([
      ...['var(--text-sm)', '800', 'uppercase'],
    ]);
    expect([d.get('letter-spacing'), d.get('color')]).toEqual([
      ...['0.08em', 'var(--color-text-muted)'],
    ]);
  });

  it('the number: --text-3xl, 900, in --color-text', () => {
    const d = exact('.mastered__number');
    expect([d.get('font-size'), d.get('font-weight'), d.get('color')]).toEqual([
      ...['var(--text-3xl)', '900', 'var(--color-text)'],
    ]);
  });

  // LT3 Main board: "+3 this week" in the success green.
  it('"+N this week" in success ink', () => {
    expect(exact('.mastered__week').get('color')).toBe('var(--color-success)');
  });

  // LT3: the gold fill became one segment per level, each in its level colour (.level-swatch--*).
  it('a 12px round --color-track bar of level segments', () => {
    const bar = exact('.mastered__bar');
    expect([bar.get('height'), bar.get('border-radius'), bar.get('background')]).toEqual([
      ...['12px', 'var(--radius-pill)', 'var(--color-track)'],
    ]);
    expect(fill(/var\(--color-level-master\)/)).toBe(false);
  });

  // Guard: passes at base too (no .mastered rules yet).
  it('[guard] no motion on the card', () => {
    expect(all.filter(([p]) => /^(transition|animation)/.test(p))).toEqual([]);
  });

  // today-layout.test: `.today` centres its children, so a card that doesn't stretch shrinks to
  // its text; the mock-up's card spans the page like the band and the rows.
  it('.mastered stretches to the full width', () => {
    expect(exact('.mastered').get('align-self')).toBe('stretch');
  });
});
