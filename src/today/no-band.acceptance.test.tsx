import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as history from '../progress/history';
import * as dayKeys from '../schedule/day';
import { decls, parse, values } from '../design/testReading';
import type { DayRecord, StoredCard } from '../storage/db';
import { deck, elements, keys, props, rowLeads, shown, stripVisuallyHidden } from './fixtures';
import { stylesheets, voiced } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, plan v2 Step 1 "The band goes, the Today line takes the streak" (Decisions 1-7).
// Q7 (ripple-m13-16-plan.md:249, approved): "The date band → the mock-up has none: drop it, streak
// pill onto the Today line". Milestone entry 14.4b (:111-112): "The streak pill moves onto the
// Today line; Day complete shows there." The approved mock-up (project/Main.dc.html): Words
// mastered card first, then "Today" with "36 cards left · 13 min" on the right, then the card of
// rows; no date, no band. Class names, the section's parts and their order are the plan's
// (Decisions 2-6); VoiceOver's order is Decision 6 and plan r1 C2/C3 (Testing).
type Ready = Extract<TodayState, { status: 'ready' }>;

const TODAY = '2026-12-23'; // a Wednesday: the band's example line "Wednesday 23 December · day 82"
const DUE = { due: 0, stability: 3, difficulty: 5, reps: 1, lapses: 0, lastReview: 0 };
// 11 Recognise reviews (a gap under 3 days), due every day, so a day not opened is a missed day.
const REVIEWS: StoredCard[] = deck(11).map((card) => ({ ...card, schedule: DUE }));
const NEW_KEYS = keys(14).slice(11); // k11-k13: 3 new words, never answered before today
const CARDS: StoredCard[] = [...REVIEWS, ...deck(14).slice(11)];

const right = (ks: string[]) => Object.fromEntries(ks.map((k) => [k, 'right' as const]));
const finished = (date: string): DayRecord => ({
  ...{ day: `2026-${date}`, reviews: ['k0'], newCards: [] },
  answered: right(['k0']),
});
// The first record, 3 October, makes today "day 82" (day-number.acceptance's hand count). 19 and
// 15 December missed: the 19th is forgiven, the 15th (and 14th) end the run, so the streak is 6
// (16, 17, 18, 20, 21, 22) with "1 missed day forgiven" (streak-freeze-band.acceptance's shape).
const FORGIVEN = ['10-03', '12-16', '12-17', '12-18', '12-20', '12-21', '12-22'].map(finished);
// Yesterday (22nd) missed, the 18th too: "Finish today and yesterday's miss is forgiven", streak 3.
const PENDING = ['12-19', '12-20', '12-21'].map(finished);
// 20-22 done, 18-19 missed (two in a row end it): a 3-day streak, nothing forgiven.
const NO_MISS = ['12-20', '12-21', '12-22'].map(finished);

const record = (extra: Partial<DayRecord> = {}): DayRecord => ({
  ...{ day: TODAY, reviews: keys(11), newCards: [], answered: {} },
  ...extra,
});
const state = (day: DayRecord, streak: number, past = FORGIVEN, extra: Partial<Ready> = {}) =>
  ({ status: 'ready', day, cards: CARDS, streak, days: [...past, day], ...extra }) as Ready;

// 11 reviews × 8 s (rounds.ts SECONDS.review) = 88 s → "11 cards left · 2 min" (today-line).
const OPEN = state(record(), 6);
const PART = state(record({ answered: right(keys(5)) }), 6);
// Every card answered: 11 reviews + 3 new words = "14 cards done"; "3 new words met today"
// (README's "3 new words met today"). Today finished, so the streak counts it: 6 + 1 = 7.
const DONE_DAY = record({ newCards: NEW_KEYS, answered: right([...keys(11), ...NEW_KEYS]) });
const COMPLETE = state(DONE_DAY, 7);
const NOTHING_DUE = state(record({ reviews: [] }), 6);
// Streak 0: a first day, no earlier records.
const fresh = (day: DayRecord) => state(day, 0, []);

const html = (s: TodayState, celebrate = false) =>
  renderToString(<TodayView {...props(s)} celebrate={celebrate} />);
const decode = (s: string) => s.replace(/&#39;|&apos;|&#x27;/g, "'").replace(/&amp;/g, '&');
/** What the eye reads: visually-hidden words left out. */
const seen = (markup: string) => decode(shown(stripVisuallyHidden(markup)));
/** What VoiceOver reads. The pop's span splits "7" from "-day" only in shown()'s spacing. */
const heard = (markup: string) =>
  decode(voiced(markup)).replace(/\b(\d+) -day streak/, '$1-day streak');

const one = (markup: string, cls: string) => {
  const found = elements(markup, cls);
  expect(found, `one .${cls}`).toHaveLength(1);
  return found[0];
};
const section = (markup: string) => one(markup, 'today-job');
const openTag = (element: string) => element.slice(0, element.indexOf('>') + 1);
const at = (markup: string, cls: string) => {
  const [found] = elements(markup, cls);
  expect(found, `.${cls}`).toBeDefined();
  return markup.indexOf(found);
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 23, 12));
});
afterEach(() => vi.useRealTimers());

const DAY_TYPES: [string, Ready, boolean][] = [
  ['an open day', OPEN, false],
  ['a part-done day', PART, false],
  ['a complete day', COMPLETE, false],
  ['a complete day, celebrating', COMPLETE, true],
  ['a nothing-due day', NOTHING_DUE, false],
];

describe('the band goes (Decision 1; Q7; the mock-up: no date, no band)', () => {
  it.each(DAY_TYPES)('%s: no band', (_, s, celebrate) => {
    expect(html(s, celebrate)).not.toContain('today-band');
  });

  // The band's date line, "Wednesday 23 December · day 82", goes with it (Decision 1).
  it.each(DAY_TYPES)('%s: no date line and no "day N"', (_, s, celebrate) => {
    const text = shown(html(s, celebrate));
    expect(text).not.toContain('Wednesday');
    expect(text).not.toContain('23 December');
    expect(text).not.toMatch(/· day \d+/);
  });

  // Decision 2: the hidden h1 stays the screen's only "Today" heading. Passes at base too.
  it.each(DAY_TYPES)(
    '[guard] %s: the hidden h1 first, the one heading VoiceOver reads as "Today"',
    (_, s, celebrate) => {
      const markup = html(s, celebrate);
      expect(markup).toMatch(/^<h1 class="visually-hidden"[^>]*>Today<\/h1>/);
      const headings = [...markup.matchAll(/<(h[1-6])\b[^>]*>[\s\S]*?<\/\1>/g)].map((m) => m[0]);
      expect(headings.filter((h) => heard(h) === 'Today')).toHaveLength(1);
    },
  );
});

describe('Words mastered comes first (Decision 6; the mock-up)', () => {
  it.each(DAY_TYPES)('%s: the first element on Today is the Words mastered card', (_, s, c) => {
    const page = one(html(s, c), 'today');
    expect(page.slice(openTag(page).length)).toMatch(/^<section\b[^>]*class="card mastered"/);
  });

  it('VoiceOver reads the hidden "Today", then Words mastered, then "Today\'s job"', () => {
    const markup = html(OPEN);
    const mastered = heard(one(markup, 'mastered'));
    expect(heard(markup).startsWith(`Today ${mastered} Today's job `)).toBe(true);
  });
});

describe('the Today section on a nothing-due day (Decision 2)', () => {
  it('one section.today-job labelled by its h2: "Today" to the eye, "Today\'s job" to VoiceOver', () => {
    const body = section(html(NOTHING_DUE));
    expect(openTag(body)).toMatch(/^<section\b[^>]*class="today-job"/);
    expect(openTag(body)).toContain('aria-labelledby="today-job-title"');
    const h2 = one(body, 'today-job__title');
    expect(h2).toMatch(/^<h2\b[^>]*\bid="today-job-title"/);
    expect([seen(h2), heard(h2)]).toEqual(['Today', "Today's job"]);
  });

  // Level practice LP2 changed (request: "On a day with nothing due, the rows show too"; G15):
  // still no count, but its 11 Recognise words give a card of level rows.
  it('no count; a card of the level rows, as its words have levels', () => {
    const body = section(html(NOTHING_DUE));
    expect(elements(body, 'today-job__count')).toEqual([]);
    for (const cls of ['today-job__card', 'round-list']) {
      expect(elements(body, cls), `.${cls}`).toHaveLength(1);
    }
    expect(shown(body)).not.toMatch(/cards? (left|done)/);
  });

  // Level practice LP2 changed (G15): the Nothing due card is followed by the card of rows.
  it('the Nothing due card, sleepy Pip and "Nothing due today", then the card of rows', () => {
    const body = section(html(NOTHING_DUE));
    const card = one(body, 'today-hero');
    expect(body.endsWith(`${card}${one(body, 'today-job__card')}</section>`)).toBe(true);
    expect(card).toContain('aria-label="Pip the brain, sleepy"');
    expect(shown(card)).toMatch(/^Nothing due today\b/);
  });

  // Plan Testing (r1 C3): at streak 0 the Today line holds only "Today": no pill, no forgiven line.
  it('streak 0: the Today line holds only "Today": no pill, no forgiven line', () => {
    const markup = html(fresh(record({ reviews: [] })));
    const body = section(markup);
    expect(seen(one(body, 'today-job__head'))).toBe('Today');
    for (const cls of ['today-job__streak', 'today-streak', 'today-job__forgiven']) {
      expect(elements(markup, cls), `.${cls}`).toEqual([]);
    }
    expect(shown(markup)).not.toMatch(/day streak|forgiven/);
  });

  // Decision 2 covers the rounds and nothing-due branches only. Passes at base too.
  it.each([
    ['no cards', state(record({ reviews: [] }), 6, FORGIVEN, { cards: [] })],
    ['every card archived', state(record(), 6, FORGIVEN, { cards: deck(3, { archived: true }) })],
  ])('[guard] %s: no Today section and no streak pill', (_, s) => {
    const markup = html(s);
    expect(elements(markup, 'today-job')).toEqual([]);
    expect(markup).not.toContain('today-streak');
  });
});

// Decisions 2, 3, 5, 6: the section's children, in order and nothing between them — the head, the
// streak row when the streak is above 0, the Day complete or Nothing due card, the card of rows.
describe("the Today section's parts, in order (Decisions 2, 3, 5, 6)", () => {
  const HEAD = 'today-job__head';
  const STREAK = 'today-job__streak';
  const HERO = 'today-hero';
  const ROWS = 'today-job__card';
  it.each([
    ['an open day, streak 6', OPEN, false, [HEAD, STREAK, ROWS]],
    ['a part-done day, streak 6', PART, false, [HEAD, STREAK, ROWS]],
    ['a complete day, streak 7', COMPLETE, false, [HEAD, STREAK, HERO, ROWS]],
    ['a complete day celebrating, streak 7', COMPLETE, true, [HEAD, STREAK, HERO, ROWS]],
    // Level practice LP2 changed (G15): a nothing-due day whose words have levels ends with rows.
    ['a nothing-due day, streak 6', NOTHING_DUE, false, [HEAD, STREAK, HERO, ROWS]],
    ['a complete day, streak 0', fresh(DONE_DAY), false, [HEAD, HERO, ROWS]],
    // Level practice LP2 changed (G15), as above.
    ['a nothing-due day, streak 0', fresh(record({ reviews: [] })), false, [HEAD, HERO, ROWS]],
    // Passes at base too: an open day without a streak already reads head, card of rows.
    ['[guard] an open day, streak 0', fresh(record()), false, [HEAD, ROWS]],
  ] as [string, Ready, boolean, string[]][])('%s', (_, s, celebrate, parts) => {
    const body = section(html(s, celebrate));
    const children = parts.map((cls) => one(body, cls));
    expect(body).toBe(`${openTag(body)}${children.join('')}</section>`);
  });
});

describe('the streak row (Decisions 2, 3, 4)', () => {
  it.each([
    ['a forgiven miss', state(record(), 6), '🔥 6-day streak', '1 missed day forgiven'],
    [
      'a pending miss',
      state(record(), 3, PENDING),
      '🔥 3-day streak',
      "Finish today and yesterday's miss is forgiven",
    ],
  ])('%s: div.today-job__streak holds the pill, then the forgiven line', (_, s, pill, line) => {
    const row = one(section(html(s)), 'today-job__streak');
    expect(openTag(row)).toMatch(/^<div\b[^>]*class="today-job__streak"/);
    const [p, f] = [one(row, 'today-streak'), one(row, 'today-job__forgiven')];
    expect(row).toBe(`${openTag(row)}${p}${f}</div>`);
    expect([seen(p), seen(f)]).toEqual([pill, line]);
  });

  it('a streak with nothing missed: the row holds the pill alone', () => {
    const markup = html(state(record(), 3, NO_MISS));
    const row = one(section(markup), 'today-job__streak');
    const pill = one(row, 'today-streak');
    expect(row).toBe(`${openTag(row)}${pill}</div>`);
    expect(shown(markup)).not.toMatch(/forgiven/);
  });

  // Decision 3: the head keeps the mock-up's two items, "Today" and the count. Passes at base too.
  it('[guard] the head holds "Today" and the count only, not the pill', () => {
    const head = one(section(html(OPEN)), 'today-job__head');
    expect(seen(head)).toBe('Today 11 cards left · 2 min');
    expect(head).not.toContain('today-streak');
  });
});

describe('VoiceOver in the Today section (Decision 6; plan r1 C2)', () => {
  it('a streak and a forgiven miss: "Today\'s job", the count, "6-day streak", the forgiven line, then the rows', () => {
    const body = section(html(OPEN));
    const rows = heard(one(body, 'today-job__card'));
    expect(rowLeads(body)[0]).toBe('Start Recognise'); // guard: the rows follow
    expect(heard(body)).toBe(
      `Today's job 11 cards left · 2 min 6-day streak 1 missed day forgiven ${rows}`,
    );
  });

  it('the flame is seen, not heard', () => {
    const body = section(html(OPEN));
    expect(seen(one(body, 'today-job__streak'))).toContain('🔥');
    expect(heard(body)).not.toContain('🔥');
  });

  it('a complete day, celebrating: … the forgiven line, "Day complete!" and its note, then the rows', () => {
    const body = section(html(COMPLETE, true));
    const rows = heard(one(body, 'today-job__card'));
    // LT1: tomorrow's count follows the met count on the one line.
    const note = heard(one(body, 'today-complete__note'));
    expect(note).toMatch(/^3 new words met today · (about \d+ cards?|nothing due) tomorrow$/);
    expect(heard(body)).toBe(
      `Today's job 14 cards done 7-day streak 1 missed day forgiven Day complete! ${note} ${rows}`,
    );
  });

  it('a nothing-due day: "Today\'s job", the streak, then "Nothing due today"', () => {
    expect(heard(section(html(NOTHING_DUE)))).toMatch(
      /^Today's job 6-day streak 1 missed day forgiven Nothing due today /,
    );
  });
});

describe('Day complete in the Today section (Decision 5; milestone "Day complete shows there")', () => {
  it('celebrating: "Day complete!", its note and the confetti are in .today-hero, in the section', () => {
    const markup = html(COMPLETE, true);
    const card = one(section(markup), 'today-hero');
    expect(shown(one(card, 'today-complete'))).toBe('Day complete!');
    expect(shown(one(card, 'today-complete__note'))).toMatch(/^3 new words met today · /);
    expect(elements(card, 'confetti')).toHaveLength(1);
    expect(elements(markup, 'confetti')).toHaveLength(1);
  });

  // "the streak number still pops when celebrating" (plan "What the user gets").
  it('celebrating: the streak count pops, in the streak row', () => {
    const row = one(section(html(COMPLETE, true)), 'today-job__streak');
    const count = one(row, 'today-streak__count');
    expect(openTag(count)).toMatch(/class="[^"]*\bmotion-pop\b/);
    expect(shown(count)).toBe('7');
  });

  it('not celebrating: the card in the section, no confetti, no pop', () => {
    const markup = html(COMPLETE);
    const body = section(markup);
    expect(shown(one(body, 'today-hero'))).toContain('Day complete!');
    expect(elements(markup, 'confetti')).toEqual([]);
    expect(one(body, 'today-job__streak')).not.toContain('motion-pop');
  });
});

// Decision 6. A paused deck with a word gives the paused line.
const PAUSED = { paused: ['Spanish'] };
const withSpanish = (s: Ready): Ready => ({
  ...s,
  ...PAUSED,
  cards: [...s.cards, { ...deck(1)[0], key: 's0', front: 's0', deck: 'Spanish' }],
});

describe('the order on Today (Decision 6)', () => {
  // Passes at base too (the band isn't in the list): the rest of the order stays.
  it('[guard] a complete day: Words mastered, Today, paused line, Keep going, Since you started, Today so far, This week', () => {
    const markup = html(withSpanish(COMPLETE));
    const order = ['mastered', 'today-job', 'today-paused', 'keep-going', 'since'];
    const places = [...order, 'today-so-far', 'week'].map((c) => at(markup, c));
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });

  it('a nothing-due day: Words mastered, the Today section, paused line, Since you started, shortcuts', () => {
    const markup = html(withSpanish(NOTHING_DUE));
    const order = ['mastered', 'today-job', 'today-paused', 'since', 'today-shortcuts'];
    const places = order.map((cls) => at(markup, cls));
    expect(places).toEqual([...places].sort((a, b) => a - b));
    const mastered = one(markup, 'mastered');
    const after = markup.slice(markup.indexOf(mastered) + mastered.length);
    expect(after).toMatch(/^<section\b[^>]*class="today-job"/);
  });
});

describe('the CSS (Decisions 1, 3, 4, 5, 7)', () => {
  const rules = parse(stylesheets());
  const exact = (sel: string) => new Map(decls(rules, (s) => s === sel));

  // Decision 3: "flex, wrap, centred, gap --space-1 --space-3, start-aligned"; the forgiven line
  // beside the pill (a row, not a column), wrapping under it on a narrow phone.
  it('.today-job__streak: a wrapping flex row, centred, gap --space-1 --space-3, from the start', () => {
    const d = exact('.today-job__streak');
    expect([d.get('display'), d.get('flex-wrap'), d.get('align-items')]).toEqual([
      ...['flex', 'wrap', 'center'],
    ]);
    expect(d.get('gap')).toBe('var(--space-1) var(--space-3)');
    expect(d.get('flex-direction') ?? 'row').toBe('row');
    expect(d.get('justify-content') ?? 'flex-start').toMatch(/^(flex-start|start|normal|left)$/);
  });

  // Decision 4: "small, muted, no margin" (it was end-aligned under the band's pill).
  it('.today-job__forgiven: small, muted, no margin', () => {
    const d = exact('.today-job__forgiven');
    expect([d.get('font-size'), d.get('color'), d.get('margin')]).toEqual([
      ...['var(--text-sm)', 'var(--color-text-muted)', '0'],
    ]);
    expect(d.get('text-align') ?? 'start').not.toMatch(/^(end|right)$/);
  });

  // Decision 5 (plan r1 A2): the 6 px ledge would nearly touch the rows card at the 8 px gap.
  it('.today-hero + .today-job__card: margin-top --space-2', () => {
    const d = exact('.today-hero + .today-job__card');
    expect(d.get('margin-top') ?? d.get('margin-block-start')).toBe('var(--space-2)');
  });

  // Decision 5 (plan r1 C1): nothing between the hero and the page clips. Passes at base too.
  it('[guard] nothing clips the confetti: .today-job and .today-hero set no overflow but visible', () => {
    for (const sel of ['.today-job', '.today-hero']) {
      const clips = decls(rules, (s) => s === sel).filter(
        ([p, v]) => /^overflow(-x|-y)?$/.test(p) && v !== 'visible',
      );
      expect(clips, sel).toEqual([]);
    }
  });

  it('no .today-band rules are left', () => {
    const band = rules.filter((r) => r.selectors.some((s) => s.includes('.today-band')));
    expect(band.map((r) => r.selectors.join(', '))).toEqual([]);
  });

  // Decision 7 (b3): the token, not a literal 999px.
  it('.mastered__track: border-radius var(--radius-pill)', () => {
    expect(values(rules, '.mastered__track', 'border-radius')).toEqual(['var(--radius-pill)']);
  });

  // Decision 3 "The pill keeps its look" and B6: its own rule, no fallback to the band's colour.
  it('[guard] the pill: ink on the card colour, by its own rule', () => {
    expect(values(rules, '.today-streak', 'color').at(-1)).toBe('var(--color-text)');
    expect(values(rules, '.today-streak', 'background').at(-1)).toBe('var(--color-surface)');
  });
});

describe('the date helpers go (Decision 1, B1)', () => {
  it('schedule/day no longer exports todayDate', () => {
    expect(Object.keys(dayKeys)).not.toContain('todayDate');
  });

  it('progress/history no longer exports dayNumber', () => {
    expect(Object.keys(history)).not.toContain('dayNumber');
  });

  // B2: startDay still dates Since you started. Passes at base too.
  it('[guard] progress/history still exports startDay', () => {
    expect(Object.keys(history)).toContain('startDay');
  });
});
