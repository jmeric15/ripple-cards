import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import { contrast } from '../design/contrast';
import { decls, parse } from '../design/testReading';
import { palette } from '../design/tokens';
import type { Goal } from '../schedule/goal';
import type { ReviewGame } from '../schedule/stage';
import type { DayRecord, StoredCard } from '../storage/db';
import { elements, props, rowLeads, shown, stripVisuallyHidden, stylesheets } from './fixtures';
import { voiced } from './fixtures';
import { extraRoundAt, levelRounds, openCards, ROUND_NAMES, roundAt } from './rounds';
import { withKnownReplaced } from './rounds';
import { buttons, spoken } from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayView } from './TodayScreen';

// Acceptance, 14.3a-2 "Today plays rounds by level" (plan.md v2 step 1). request.md:20 "Do again
// but each round corresponds to each level"; :7 "Recognise, Build, Recall and Master Rounds";
// Gate 1 (request.md:85-87): the New words row is named "New words", the old look is kept (rows,
// numbered discs, coral ring, big button), short names unchanged. Status text is part 3's, so no
// test reads it. Each test's source line is in acceptance/index.md.
// 15.7 plan v2 Step 2 changes the New words row's name: "N new words" from the round's total
// (design ripple-m13-16-design.md:50-52 "5 new words · Fits your 15-min goal"; the approved
// mock-up DayNormal's first row '5 new words'), so the cases reading it are marked "15.7 changed".
// The round's own title stays "New words" (ROUND_NAMES unchanged, plan v2 Step 2).

type Ready = Extract<TodayState, { status: 'ready' }>;
// Keys: r* Recognise, b* Build, c* Recall, m* Master reviews (by stored game), n* new words.
const STORED: Record<string, ReviewGame> = { r: 'choice', b: 'unscramble', c: 'hint', m: 'typing' };
const ks = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i}`);

/** A ready day of `counts` cards by key prefix, `answered` right, and Keep going's `extra` list. */
function today(counts: Record<string, number>, answered: string[] = [], extra?: string[]): Ready {
  const reviews = Object.keys(STORED).flatMap((prefix) => ks(prefix, counts[prefix] ?? 0));
  const newCards = ks('n', counts.n ?? 0);
  // A shared meaning gives no word a false one, so none swipes (as level-rounds.acceptance).
  const cards = [...reviews, ...newCards, ...(extra ?? [])].map((key): StoredCard => ({
    ...{ key, front: key, back: `back ${key}; shared`, tags: [], archived: false, createdAt: 1 },
  }));
  const day: DayRecord = {
    ...{ day: '2026-10-05', reviews, newCards, ...(extra && { extraRounds: [extra] }) },
    games: Object.fromEntries(reviews.map((key) => [key, STORED[key[0]]])),
    answered: Object.fromEntries(answered.map((key) => [key, 'right' as const])),
  };
  return { status: 'ready', day, cards, streak: 0 };
}

const FIVE = ['New words', 'Recognise', 'Build', 'Recall', 'Master'];
// 15.7 changed: the rows' names; FULL's 5 new words fit (its 500 s of reviews leave 400 s of 900).
const ROWS = ['5 new words', 'Recognise', 'Build', 'Recall', 'Master'];
const FULL = today({ n: 5, r: 10, b: 10, c: 10, m: 10 });
// New words done, 2 of 10 Recognise answered, Build fresh.
const MID = today({ n: 5, r: 10, b: 10 }, [...ks('n', 5), 'r0', 'r1']);

const html = (state: TodayState) => renderToString(<TodayView {...props(state)} />);
const rowsOf = (state: TodayState) =>
  elements(html(state), 'round-row').filter((row) => row.startsWith('<li'));
const part = (cls: string) => (row: string) => shown(elements(row, cls)[0] ?? '');
// M14 14.3b-3: a row is one button named by its content, led by "Start <level> — ".
const labels = rowLeads;
const ringed = (markup: string) => rowLeads(elements(markup, 'round-row__button--now').join(''));

describe("Today's rows are the level rounds (plan step 1)", () => {
  // 15.7 changed (plan v2 Step 2; design :51; mock-up DayNormal): the first row is "5 new words".
  it("names each row by its level (New words by its count), easiest first, with its level's mark", () => {
    const rows = rowsOf(FULL);
    expect(rows.map(part('round-row__name'))).toEqual(ROWS);
    expect(rows.map(part('round-row__circle'))).toEqual(['1', '2', '3', '4', '5']);
  });

  // M14 14.3b-3: a mark is its level's, not the row's place, so the rows after a gap keep theirs.
  // Level practice LP1b changed (request: "lists Recognise, Build, Recall and Master every day";
  // "A level with no words shows a grey 'No words here yet' row"): Build keeps its place, grey.
  it("a level whose cards are all archived keeps its place as a grey row, with its level's mark", () => {
    const cards = FULL.cards.map((card) => ({ ...card, archived: card.key.startsWith('b') }));
    const rows = rowsOf({ ...FULL, cards });
    // 15.7 changed (plan v2 Step 2): ROWS, the first named "5 new words".
    expect(rows.map(part('round-row__name'))).toEqual(ROWS);
    expect(rows.map(part('round-row__circle'))).toEqual(['1', '2', '3', '4', '5']);
    expect(rows[2]).toContain('round-row--off');
    expect(part('round-row__meta')(rows[2])).toBe('No words here yet');
  });

  it('ROUND_NAMES gives each level its name', () => {
    expect(ROUND_NAMES).toEqual({
      ...{ new: 'New words', recognise: 'Recognise', sort: 'Sort' },
      ...{ build: 'Build', recall: 'Recall', master: 'Master' },
    });
  });

  // 15.7 changed (plan v2 Step 2): "Start 5 new words", the row's name.
  it('row buttons lead "Start <row name>", "Continue <level>" part-done, none once done', () => {
    expect(labels(html(FULL))).toEqual(ROWS.map((name) => `Start ${name}`));
    expect(labels(html(MID))).toEqual(['Continue Recognise', 'Start Build']);
  });

  // 15.7 changed (plan v2 Step 2; mock-up DayNormal 'Start ›' on '5 new words'): 'Start 5 new words'.
  it.each([
    ['a fresh day with new words', 'Start 5 new words', FULL],
    ['New words done, Recognise part-done', 'Continue Recognise', MID],
  ])(
    '%s: the coral-ringed row leads "%s" (M14 14.3b-2: the big button went)',
    (_, expected, state) => {
      expect(ringed(html(state))).toEqual([expected]);
    },
  );

  // 15.7 changed (plan v2 Step 2: "Its meta line is "Fits your N-min goal" … when newWordsWhy is
  // 'fits', else its game's short name as now"; r1 F1; Accepted limits "A goal lowered mid-day over
  // kept words shows the games line"). 80 choice reviews are 640 s: over a 10-min goal's 600 s, so
  // the day's words are kept ones and the row lists its game, as before.
  it.each([
    [4, '4 new words', 'Matching'],
    [3, '3 new words', 'Choice'],
  ])('%i new words kept under a lowered goal: the row lists its game', (n, name, game) => {
    const markup = renderToString(
      <TodayView {...props(today({ n, r: 80 }))} goal={{ minutes: 10 }} />,
    );
    const [row] = elements(markup, 'round-row').filter((li) => li.startsWith('<li'));
    expect([part('round-row__name')(row), part('round-row__meta')(row)]).toEqual([name, game]);
  });

  it("tapping a row starts that row's round: Build is index 2", () => {
    const onStart = vi.fn();
    const found = buttons(TodayView({ ...props(FULL), onStart })).filter((button) =>
      spoken(button).startsWith('Start Build — '),
    );
    expect(found).toHaveLength(1);
    found[0].props.onClick?.();
    expect(onStart.mock.calls).toEqual([[2]]);
    expect(roundAt(FULL, 2)?.title).toBe('Build');
  });
});

describe('the round Today runs (plan step 1)', () => {
  it("roundAt(state, i) runs levelRounds' round i, titled with its level's name", () => {
    const list = levelRounds(FULL.day!, openCards(FULL));
    expect(list).toHaveLength(FIVE.length);
    list.forEach((round, i) => {
      expect(roundAt(FULL, i)).toMatchObject({ day: FULL.day, round, title: FIVE[i] });
    });
  });

  it('a Keep going round has no title (its result keeps "Round done"); the day\'s has', () => {
    const state = today({ r: 4 }, ks('r', 4), ks('x', 4));
    expect(extraRoundAt(state, 0)?.round.cards).toHaveLength(4);
    expect([roundAt(state, 0)?.title, extraRoundAt(state, 0)?.title]).toEqual([
      'Recognise',
      undefined,
    ]);
  });
});

// ---------------------------------------------------------------------------------------------
// Acceptance, 15.7 "The New words row says why" (plan v2 Step 2: the rows). Every case below is
// new. Sources:
// - design ripple-m13-16-design.md:50-52: "No new words when reviews alone fill the goal, or while
//   catching up after a break … The New words row always says why: "5 new words · Fits your 15-min
//   goal", "No new words today · Reviews fill your 15-min goal", "New words wait until you've
//   caught up"". Milestone plan ripple-m13-16-plan.md:145-147.
// - the approved mock-ups' Today rows: DayNormal ('5 new words', mark '1', sub 'Fits your 15-min
//   goal', side 'Start ›', the round to do now), then ('Recognise', '2', …); DayFull ('No new words
//   today', '1', 'Reviews fill your 15-min goal', no side, inactive: grey #eceef3 circle, grey mark
//   and name, grey ring), then the review rows.
// - plan v2 Step 2 (todayRow's name and meta; whyRow; .round-row--off) with r1 F1, F2, F3, F5, F6 i.
// Seconds by hand from REVIEW_SECONDS (goal.ts) as literals: choice review 8 s, unscramble 12 s;
// new words 20 s each, 5 to a 100 s batch, at most 10 a day.

type Minutes = Goal['minutes'];
const OVERDUE = Date.UTC(2025, 0, 1); // before 2026-10-05 began in any zone
const NOT_DUE = Date.UTC(2027, 0, 1);
const schedule = (due: number) => ({
  ...{ due, stability: 3, difficulty: 5, reps: 1, lapses: 0, lastReview: 1 },
});
const unseenCard = (key: string, createdAt = 2): StoredCard => ({
  ...{ key, front: key, back: `back ${key}; shared`, tags: [], archived: false, createdAt },
});
/** `today(counts, answered, extra)` plus `waiting` unseen words w0… outside the day, and `held`
 * overdue cards o0… outside it (a catch-up share waits for them). */
function withWaiting(state: Ready, waiting: number, held = 0): Ready {
  const words = Array.from({ length: waiting }, (_, i) => unseenCard(`w${i}`, 2 + i));
  const overdue = Array.from({ length: held }, (_, i) => ({
    ...unseenCard(`o${i}`),
    schedule: schedule(OVERDUE),
  }));
  return { ...state, cards: [...state.cards, ...words, ...overdue] };
}
const view = (state: TodayState, minutes: Minutes = 15) =>
  renderToString(<TodayView {...props(state)} goal={{ minutes }} />);
const lis = (markup: string) =>
  elements(markup, 'round-row').filter((row) => row.startsWith('<li'));
// Level practice LP1b: a level with no words is grey too; the off row here is New words'.
const offRows = (markup: string) =>
  elements(markup, 'round-row--off').filter((row) => row.includes('No new words today'));
const seen = (markup: string) => shown(stripVisuallyHidden(markup));
const decode = (text: string) => text.replace(/&#39;|&apos;|&#x27;/g, "'").replace(/&amp;/g, '&');
// What VoiceOver reads for a row; a trailing pause comma (roundRow's hidden ",") is not words.
const heard = (markup: string) => decode(voiced(markup)).replace(/,$/, '');

// 120 choice reviews (960 s) fill a 10 or a 15-min goal; 5 words wait to be learnt.
const REVIEWS_FILL = withWaiting(today({ r: 120 }), 5);
// 10 choice reviews (80 s) leave room, but an overdue card waits for a later day's catch-up.
const CATCHING_UP = withWaiting(today({ r: 10 }), 5, 1);

describe('the New words row: its count and "Fits your N-min goal" (15.7 plan v2 Step 2)', () => {
  // plan v2 Step 2: name "N new words" ("1 new word") from the round's total; meta "Fits your
  // N-min goal" (N = goal.minutes) when newWordsWhy is 'fits'. design :51. 10 choice reviews (80 s)
  // leave room for new words on every goal (520 s of 600 at the least).
  it.each<[number, Minutes, string, string]>([
    [1, 15, '1 new word', 'Fits your 15-min goal'],
    [5, 15, '5 new words', 'Fits your 15-min goal'],
    [10, 15, '10 new words', 'Fits your 15-min goal'],
    [5, 10, '5 new words', 'Fits your 10-min goal'],
    [5, 20, '5 new words', 'Fits your 20-min goal'],
    [10, 20, '10 new words', 'Fits your 20-min goal'],
  ])('%i new word(s) on a %i-min goal: "%s" over "%s"', (n, minutes, name, meta) => {
    const [row] = lis(view(today({ n, r: 10 }), minutes));
    expect([part('round-row__name')(row), part('round-row__meta')(row)]).toEqual([name, meta]);
  });

  // mock-up DayNormal: ('5 new words', mark '1', sub 'Fits your 15-min goal', side 'Start ›', the
  // round to do now), then ('Recognise', '2', …); no off row on such a day.
  it("DayNormal: the first row's circle '1', name, why and 'Start ›', then Recognise", () => {
    const markup = view(today({ n: 5, r: 10 }));
    const [first, second] = lis(markup);
    expect(seen(first)).toBe('1 5 new words Fits your 15-min goal Start ›');
    expect(part('round-row__name')(second)).toBe('Recognise');
    expect(part('round-row__circle')(second)).toBe('2');
    expect(rowLeads(elements(markup, 'round-row__button--now').join(''))).toEqual([
      'Start 5 new words',
    ]);
    expect(offRows(markup)).toEqual([]);
  });

  // plan v2 Step 2 "Circle, mark, status and done state as now": VoiceOver reads the button as one
  // phrase led by its name (roundRow's hidden dash): 5 new words at 20 s are 100 s, so "2 min".
  it('VoiceOver reads the row as one button: "Start 5 new words — Fits your 15-min goal, …"', () => {
    const [row] = lis(view(today({ n: 5, r: 10 })));
    expect(heard(row)).toBe('Start 5 new words — Fits your 15-min goal, 5 cards · 2 min, up next');
  });

  // plan v2 Step 2 "done state as now": a finished New words round keeps its name and why.
  it('a finished New words row keeps "5 new words" and its why beside the green ✓', () => {
    const [row] = lis(view(MID));
    expect(part('round-row__circle')(row)).toBe('✓');
    expect([part('round-row__name')(row), part('round-row__meta')(row)]).toEqual([
      '5 new words',
      'Fits your 15-min goal',
    ]);
  });

  // r1 F6 i: "after a Test it first replacement, 5 → "6 new words"". plan v2 Step 2: the name counts
  // every new card in the round, Test it first's replacements included (withKnownReplaced appends
  // to day.newCards); 15.2b handoff "the row's count can grow by the replacements during a day".
  it('after Test it first frees a place, 5 new words become "6 new words"', () => {
    // 20 waiting: more than 3 days of new words, so the row keeps its why (16.8: low → what's left).
    const start = withWaiting(today({ n: 5, r: 10 }), 20);
    const known: DayRecord = { ...start.day!, answered: { n0: 'alreadyKnown' } };
    const replaced = withKnownReplaced(known, 'n0', start.cards);
    expect(replaced.newCards).toHaveLength(6); // fixture guard: w0 took n0's place
    const [row] = lis(view({ ...start, day: replaced }));
    expect([part('round-row__name')(row), part('round-row__meta')(row)]).toEqual([
      '6 new words',
      'Fits your 15-min goal',
    ]);
    expect(rowLeads(row)).toEqual(['Continue 6 new words']);
  });

  // r1 F2: "a mixed day with new reverse cards counts the round's cards" (plan v2 Step 2: "any new
  // reverse card, as the round itself does"). m0 and m1 are met words; with My words listed for
  // Back to front their reverse cards are the day's too, so the round holds 5 cards; unlisted, 3.
  it.each<[string, string, string[] | undefined]>([
    ['listed for Back to front', '5 new words', ['My words']],
    ['no longer listed', '3 new words', undefined],
  ])('3 new words and 2 new reverse cards, the deck %s: the row says %j', (_, name, decks) => {
    const base = today({ n: 3, r: 10 });
    const met = ['m0', 'm1'].map((key) => ({ ...unseenCard(key, 1), schedule: schedule(NOT_DUE) }));
    const day: DayRecord = { ...base.day!, newCards: [...base.day!.newCards, 'rev:m0', 'rev:m1'] };
    const state: Ready = {
      ...base,
      day,
      cards: [...base.cards, ...met],
      ...(decks && { reverseDecks: decks }),
    };
    expect(part('round-row__name')(lis(view(state))[0])).toBe(name);
  });

  // r1 F1: "a lowered goal shows the games line" (plan v2 Accepted limits). 90 choice reviews are
  // 720 s: room for 5 at 15 min (180 s left), none at 10 (600 s).
  it.each<[Minutes, string]>([
    [15, 'Fits your 15-min goal'],
    [10, 'Matching'],
  ])('5 new words over 90 choice reviews on a %i-min goal: the row says %j', (minutes, meta) => {
    const [row] = lis(view(today({ n: 5, r: 90 }), minutes));
    expect([part('round-row__name')(row), part('round-row__meta')(row)]).toEqual([
      '5 new words',
      meta,
    ]);
  });
});

describe('the off row: "No new words today" and why (15.7 plan v2 Step 2; mock-up DayFull)', () => {
  // mock-up DayFull: ('No new words today', '1', 'Reviews fill your 15-min goal', no side,
  // inactive), then the review rows. plan v2 Step 2: "an <li class="round-row round-row--off">,
  // not a button, with a circle "1" (aria-hidden), name "No new words today", meta "Reviews fill
  // your N-min goal" or NEW_WORDS_WAIT".
  it("DayFull: an inactive first row, circle '1', 'No new words today' over 'Reviews fill your 15-min goal', no side", () => {
    const markup = view(REVIEWS_FILL);
    const rows = lis(markup);
    const [off] = offRows(markup);
    expect(rows[0]).toBe(off);
    expect(/^<li\b[^>]*\bclass="([^"]*)"/.exec(off)?.[1].split(/\s+/)).toEqual(
      expect.arrayContaining(['round-row', 'round-row--off']),
    );
    const circle = elements(off, 'round-row__circle')[0] ?? '';
    expect(circle).toMatch(/^<\w+\b[^>]*\baria-hidden="true"/);
    expect(shown(circle)).toBe('1');
    expect(seen(off)).toBe('1 No new words today Reviews fill your 15-min goal');
    // Level practice LP1b: then Build, Recall and Master, grey (only Recognise has words).
    expect(rows.slice(1).map(part('round-row__name'))).toEqual(FIVE.slice(1));
  });

  // plan v2 Step 2: "not a button"; "never "now"".
  it('the off row is not a button and never the round to do now', () => {
    const [off] = offRows(view(REVIEWS_FILL));
    expect(off).not.toMatch(/<button\b/);
    expect(off).not.toContain('round-row__button');
    const ringed = elements(view(REVIEWS_FILL), 'round-row__button--now');
    expect(rowLeads(ringed.join(''))).toEqual(['Start Recognise']);
  });

  // plan v2 Step 2: 'VoiceOver reads "No new words today — Reviews fill your 15-min goal" (the
  // hidden dash as in roundRow)'.
  it('VoiceOver reads it as one phrase: "No new words today — Reviews fill your 15-min goal"', () => {
    const [off] = offRows(view(REVIEWS_FILL));
    expect(heard(off)).toBe('No new words today — Reviews fill your 15-min goal');
  });

  // design :51 "Reviews fill your 15-min goal", N = goal.minutes (plan v2 Step 2). 150 choice
  // reviews are 1,200 s: they fill a 10, 15 and 20-min goal alike.
  it.each<[Minutes]>([[10], [15], [20]])(
    'on a %i-min goal it says "Reviews fill your N-min goal"',
    (minutes) => {
      const [off] = offRows(view(withWaiting(today({ r: 150 }), 5), minutes));
      expect(part('round-row__meta')(off ?? '')).toBe(`Reviews fill your ${minutes}-min goal`);
    },
  );

  // design :52 "New words wait until you've caught up" (NEW_WORDS_WAIT, plan v2 Step 1 branch 4).
  it('while catching up it says "New words wait until you\'ve caught up"', () => {
    const markup = view(CATCHING_UP);
    const [off] = offRows(markup);
    expect(lis(markup)[0]).toBe(off);
    expect(decode(part('round-row__name')(off ?? ''))).toBe('No new words today');
    expect(decode(part('round-row__meta')(off ?? ''))).toBe(
      "New words wait until you've caught up",
    );
    expect(heard(off ?? '')).toBe("No new words today — New words wait until you've caught up");
  });

  // r1 F6 ii (catch-up wins over reviews-fill), as the row shows it.
  it('reviews filling the goal while catching up: the row gives the catch-up reason', () => {
    const [off] = offRows(view(withWaiting(today({ r: 120 }), 5, 1)));
    expect(decode(part('round-row__meta')(off ?? ''))).toBe(
      "New words wait until you've caught up",
    );
  });

  // plan v2 Step 2: "Not a round: not counted in the Today line". 120 choice reviews at 8 s are
  // 960 s, 16 min.
  it('is not counted: the Today line says "120 cards left · 16 min"', () => {
    const count = elements(view(REVIEWS_FILL), 'today-job__count')[0] ?? '';
    expect(shown(count)).toBe('120 cards left · 16 min');
  });

  // plan v2 Step 2 "Not a round": the rounds keep their indexes. 100 choice + 10 unscramble reviews
  // are 920 s, over 900: the off row shows, and Build is still round 1.
  it("tapping Build starts round 1, Build: the off row isn't one of the rounds", () => {
    const state = withWaiting(today({ r: 100, b: 10 }), 5);
    expect(offRows(view(state))).toHaveLength(1); // fixture guard: the off row shows
    const onStart = vi.fn();
    const found = buttons(TodayView({ ...props(state), onStart })).filter((button) =>
      spoken(button).startsWith('Start Build — '),
    );
    expect(found).toHaveLength(1);
    found[0].props.onClick?.();
    expect(onStart.mock.calls).toEqual([[1]]);
    expect(roundAt(state, 1)?.title).toBe('Build');
  });

  // r1 F3: "no off row with an extra round" ("More new words" shows below). The day's 120 reviews
  // are done and a Keep going round of 5 is open; more words wait.
  it('no off row on a day with a Keep going round', () => {
    const state = withWaiting(today({ r: 120 }, ks('r', 120), ks('x', 5)), 5);
    const markup = view(state);
    expect(offRows(markup)).toEqual([]);
    // Level practice LP1b: Build, Recall and Master listed too, grey (only Recognise has words).
    expect(lis(markup).map(part('round-row__name'))).toEqual([...FIVE.slice(1), 'More new words']);
  });

  // plan v2 Step 1 branch 3 "nothing waits → undefined (running out is M16's)".
  it('no off row when no new word waits', () => {
    const markup = view(today({ r: 120 }));
    expect(offRows(markup)).toEqual([]);
    expect(decode(shown(markup))).not.toContain('No new words today');
  });

  // plan v2 Step 2 tests: "no off row … on a nothing-due day". The day's 120 reviews were archived
  // since it was built, so it has no rounds, though its stored reviews would fill the goal.
  it('no off row on a nothing-due day', () => {
    const state = REVIEWS_FILL;
    const cards = state.cards.map((card) => ({ ...card, archived: card.key.startsWith('r') }));
    const markup = view({ ...state, cards });
    expect(shown(markup)).toContain('Nothing due today');
    expect(offRows(markup)).toEqual([]);
    expect(decode(shown(markup))).not.toContain('No new words today');
  });
});

describe('the off row looks inactive (15.7 plan v2 Step 2, r1 F5; mock-up DayFull)', () => {
  // mock-up DayFull: "grey #eceef3 circle, grey mark and name, grey ring". plan v2 Step 2:
  // ".round-row--off — circle on --color-track with a 3px --color-border ring (… the border 3:1:
  // r1 F5) and a --color-text-muted mark; name in --color-text-muted".
  const rules = parse(stylesheets());
  const offDecls = (cls: string) =>
    decls(rules, (selector) =>
      new RegExp(String.raw`\.round-row--off\b.*\.${cls}\b`).test(selector),
    );
  const last = (cls: string, property: string) =>
    offDecls(cls)
      .filter(([p]) => p === property)
      .at(-1)?.[1]
      .replace(/\s+/g, ' ');

  it('the circle is filled with --color-track (#eceef3 light) and its mark is --color-text-muted', () => {
    expect(
      last('round-row__circle', 'background') ?? last('round-row__circle', 'background-color'),
    ).toBe('var(--color-track)');
    expect(last('round-row__circle', 'color')).toBe('var(--color-text-muted)');
    expect(palette.light.track).toBe('#eceef3'); // guard: the mock-up's grey
  });

  // r1 F5: "a CSS check that the off circle has the --color-border ring".
  it('the circle has a 3px --color-border ring', () => {
    const ring = offDecls('round-row__circle').filter(
      ([p, v]) =>
        ['box-shadow', 'border', 'outline'].includes(p) &&
        /(^|\s)3px\b/.test(v) &&
        v.includes('var(--color-border)'),
    );
    expect(ring).not.toEqual([]);
  });

  it('the name is --color-text-muted', () => {
    expect(last('round-row__name', 'color')).toBe('var(--color-text-muted)');
  });

  // Guards (pass before the change): r1 F5's reason, the ring 3:1 on the card; the grey mark
  // (20 px bold, large text) 3:1 on the track; the grey name 4.5:1 on the card (WCAG 2.2 1.4.3,
  // 1.4.11).
  it.each(['light', 'dark'] as const)(
    '%s: the ring, mark and name pass their contrast minimums',
    (theme) => {
      const c = palette[theme];
      expect(contrast(c.border, c.surface)).toBeGreaterThanOrEqual(3);
      expect(contrast(c.textMuted, c.track)).toBeGreaterThanOrEqual(3);
      expect(contrast(c.textMuted, c.surface)).toBeGreaterThanOrEqual(4.5);
    },
  );
});
