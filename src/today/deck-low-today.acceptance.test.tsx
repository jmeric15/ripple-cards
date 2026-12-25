import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import type { ComponentChildren, VNode } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GoalMinutes } from '../schedule/goal';
import type { Schedule } from '../schedule/scheduler';
import { getDb } from '../storage/connection';
import type { DayRecord, StoredCard } from '../storage/db';
import { props as todayProps } from './fixtures';
import { MoreWordsScreen } from './MoreWords';
import { buttons, byClass, classes, elements, text, type ElementNode } from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayScreen, TodayView } from './TodayScreen';

// Acceptance, M16 16.8 "A deck running low", plan Steps 1 and 2 end to end: the rule (cards to
// come, the goal's typical new words a day, running low, days left; moreWordsRules.ts and goal.ts,
// tested through Today as the plan asks) and Today (the New words row's line, the notice, Add
// words), through TodayScreen and fake-indexeddb with the real loadToday.
// plan.md = .git/pr-cycle/feat__deck-low/plan.r1.md. Sources:
// - design ripple-m13-16-design.md:66 "Three days before: the New words row says "8 left in Spanish
//   basics" and a notice offers **Add words**". Mock-up DayLow: the New words row "5 new words" over
//   "8 left in Spanish basics"; the notice "**Spanish basics** runs out of new words in 2 days." with
//   an outlined coral "Add words" button.
// - milestone plan ripple-m13-16-plan.md:178-180 "New words left in open decks ÷ the goal's typical
//   new words a day ≤ 3 → the row says "8 left in Spanish basics" and a notice offers **Add words**".
// - plan.md:46-50 (cards to come: waitingNew, new cards in either direction beyond today's lists,
//   plus one future back-to-front card per unmet active forward word in a reverseDecks deck);
//   :51-53 (typical new words a day 4 / 6 / 9 for 10 / 15 / 20 min); :54-56 (low when 0 < left ≤
//   3 × perDay; days = ceil(left / perDay), 1-3; not when out); :57-58 (the decks holding the cards
//   to come); :61-63 (the notice's line); :64-66 (the row's line, replacing "Fits your N-min goal"
//   when low); :67-68 (Add words opened from the low notice: its line + " Your reviews carry on
//   either way."); :74-78 (Step 2: one MoreWordsNote for out or low, the deck name in <strong>,
//   onMoreWords(line)); :12-19 (16.7 handoff F14: reuse 16.7's notice, one notice, not a second).
// Hand-worked numbers: perDay 4 / 6 / 9, so the low edges are 3 × 4 = 12, 3 × 6 = 18, 3 × 9 = 27;
// days by ceil: 4/4 = 1, 5/4 → 2, 6/6 = 1, 7/6 → 2, 8/6 → 2, 12/6 = 2, 13/6 → 3, 14/6 → 3, 18/6 = 3,
// 9/9 = 1, 10/9 → 2, 27/9 = 3.
// The plan's Unsettled 2 (catching up) and 4 (several decks) are not tested: see index.md.
// No DOM: TodayScreen and MoreWordsScreen are called as functions under a stand-in for preact/hooks
// that keeps each one's state in its own slots and runs TodayScreen's effects, cleanups first, after
// each render (as more-words-today.acceptance). Taps call onClick.
const hooks = vi.hoisted(() => ({
  ...{ slots: [] as { v: unknown }[], i: 0, owned: false, effectsOn: true },
  ...{ effects: [] as (() => void)[], cleanups: [] as (() => void)[] },
}));
vi.mock('preact/hooks', async (importOriginal) => {
  const real = await importOriginal<typeof import('preact/hooks')>();
  const slot = <T,>(make: () => T): { v: T } => {
    if (!hooks.owned) return { v: make() };
    const i = hooks.i++;
    if (!hooks.slots[i]) hooks.slots[i] = { v: make() };
    return hooks.slots[i] as { v: T };
  };
  const effect = (fn: () => void | (() => void), deps?: unknown[]) => {
    const s = slot(() => ({ deps: undefined as unknown[] | undefined, stop: () => {} }));
    if (!hooks.owned || !hooks.effectsOn) return;
    if (deps && s.v.deps?.every((d, i) => Object.is(d, deps[i]))) return;
    s.v.deps = deps;
    hooks.effects.push(() => {
      s.v.stop();
      const stop = fn();
      s.v.stop = typeof stop === 'function' ? stop : () => {};
      hooks.cleanups.push(() => s.v.stop());
    });
  };
  return {
    ...real,
    useState: (init: unknown) => {
      const s = slot(() => (typeof init === 'function' ? (init as () => unknown)() : init));
      const set = (next: unknown) => {
        s.v = typeof next === 'function' ? (next as (v: unknown) => unknown)(s.v) : next;
      };
      return [s.v, set];
    },
    useReducer: (reducer: (s: unknown, a: unknown) => unknown, init: unknown) => {
      const s = slot(() => init);
      return [s.v, (action: unknown) => void (s.v = reducer(s.v, action))];
    },
    useRef: (init: unknown) => slot(() => ({ current: init })).v,
    useMemo: (fn: () => unknown) => slot(fn).v,
    useCallback: (fn: unknown) => fn,
    useEffect: effect,
    useLayoutEffect: effect,
  };
});
vi.mock('../sound/sound', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../sound/sound')>()),
  ...{ playCue: vi.fn(), appAudio: vi.fn(() => ({})) },
}));
vi.mock('../design/focus', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../design/focus')>()),
  useFocusOnChange: vi.fn(),
}));
vi.mock('../design/haptics', () => ({ celebrateHaptic: vi.fn() }));

// --- words and days ---------------------------------------------------------------------------
const DAY = '2026-03-10';
const DAY_MS = 86_400_000;
const TODAY_DUE = Date.UTC(2026, 2, 10, 6); // due today: in today's reviews
const LATER = Date.UTC(2026, 3, 20, 9); // due next month: not today, not ahead
const sched = (due: number): Schedule => ({
  ...{ due, lastReview: due - 30 * DAY_MS, stability: 30, difficulty: 5, reps: 3, lapses: 0 },
});
const SPANISH = 'Spanish basics';
/** A met word, due next month; `extra` overrides (a deck, a schedule). No deck = My words. */
const word = (key: string, front: string, back: string, extra: Partial<StoredCard> = {}) =>
  ({
    ...{ key: `id:${key}`, front, back, tags: [], archived: false, createdAt: 1 },
    ...{ schedule: sched(LATER), ...extra },
  }) as StoredCard;
/** A word never answered: a new word. */
const unmet = (key: string, front: string, back: string, extra: Partial<StoredCard> = {}) =>
  word(key, front, back, { schedule: undefined, createdAt: 2, ...extra });
/** `n` new words beyond today's lists, imported after today's own, in `deck` (none = My words). */
const beyond = (n: number, deck?: string, prefix = 's') =>
  Array.from({ length: n }, (_, i) =>
    unmet(`${prefix}${i}`, `${prefix} palabra ${i}`, `${prefix} word ${i}`, {
      createdAt: 10 + i,
      ...(deck === undefined ? {} : { deck }),
    }),
  );

// My words: R is today's one review, A is met. RS is a Spanish basics review (the out case).
const R = word('den', 'день', 'day', { schedule: sched(TODAY_DUE) });
const A = word('kot', 'кот', 'cat');
const RS = word('uno', 'uno', 'one', { deck: SPANISH, schedule: sched(TODAY_DUE) });
/** Today's own 5 new words, in today's lists: in Spanish basics, or (TODAY_MINE) in My words. */
const TODAY_NEW = Array.from({ length: 5 }, (_, i) =>
  unmet(`t${i}`, `nuevo ${i}`, `new ${i}`, { deck: SPANISH }),
);
const TODAY_MINE = Array.from({ length: 5 }, (_, i) => unmet(`m${i}`, `слово ${i}`, `term ${i}`));
/** Three met Spanish basics words whose back-to-front cards are unseen (no `reverse` progress). */
const MET_SPANISH = [
  word('dos', 'dos', 'two', { deck: SPANISH }),
  word('tres', 'tres', 'three', { deck: SPANISH }),
  word('cuatro', 'cuatro', 'four', { deck: SPANISH }),
];
/** Today's record: `reviews` to review, `newWords` as today's new words, nothing answered. */
const dayOf = (newWords: StoredCard[] = TODAY_NEW, reviews: StoredCard[] = [R]): DayRecord => ({
  ...{ day: DAY, reviews: reviews.map((c) => c.key), answered: {} },
  newCards: newWords.map((c) => c.key),
});

// The lines (plan.md:61-66, mock-up DayLow): one deck other than My words, My words alone.
const lowLine = (deck: string, days: string) => `${deck} runs out of new words in ${days}.`;
const mineLowLine = (days: string) => `You run out of new words in ${days}.`;
/** An edge case's expected days, or this when the deck isn't low. */
const NOT_LOW = 'not low';
const CARRY_ON = 'Your reviews carry on either way.';
// 16.7's out line for one open deck other than My words (outLine; plan.md:56, :68 "unchanged").
const SPANISH_OUT = 'Spanish basics has no new words left.';
const fits = (minutes: GoalMinutes) => `Fits your ${minutes}-min goal`;

let settings: Record<string, unknown> = {};
const seed = async (cards: StoredCard[], day: DayRecord) => {
  const db = await getDb();
  for (const card of cards) await db.put('cards', card);
  await db.put('days', day);
};

// --- driving TodayScreen ----------------------------------------------------------------------
type Shown = VNode<Record<string, unknown>>;
let screenSlots: { v: unknown }[] = [];
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const renderScreen = () => {
  Object.assign(hooks, { slots: screenSlots, i: 0, owned: true });
  let tree: Shown;
  try {
    tree = (TodayScreen as () => Shown)();
  } finally {
    hooks.owned = false;
  }
  hooks.effects.splice(0).forEach((run) => run());
  return { key: tree.props.name as string, screen: tree.props.children as Shown };
};
/** Renders until Today shows a loaded day (or another screen shows). */
const settle = async () => {
  for (let n = 0; n < 200; n += 1) {
    const now = renderScreen();
    const state = now.screen.props.state as TodayState | undefined;
    if (now.key !== 'today' || state?.status === 'ready') return renderScreen();
    await tick();
  }
  throw new Error('Today never loaded');
};
/** Today loaded, the log's reads after it landed, and Today drawn again. */
const openToday = async () => {
  const { key } = await settle();
  expect(key).toBe('today');
  for (let n = 0; n < 3; n += 1) await tick();
  return renderScreen().screen;
};
/** Seeds `cards` and `day` under `more` settings, then opens Today. */
const openWith = async (
  cards: StoredCard[],
  more: Record<string, unknown> = {},
  day: DayRecord = dayOf(),
) => {
  settings = { ...settings, ...more };
  await seed(cards, day);
  return openToday();
};
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
const notices = (today: ComponentChildren) => byClass(today, 'more-words-note');
/** The notice's words (its line, then "Add words"); fails when Today shows no notice. */
const noticeText = (today: ComponentChildren): string => {
  const [notice] = notices(today);
  expect(notice, 'the notice').toBeDefined();
  return flat(text(notice));
};
const partOf = (el: ElementNode, cls: string) => {
  const [found] = byClass(el, cls);
  return found === undefined ? undefined : flat(text(found));
};
/** Each round row's [name, meta line], in order. */
const rows = (today: ComponentChildren) =>
  byClass(today, 'round-row').map((li) => [
    partOf(li, 'round-row__name'),
    partOf(li, 'round-row__meta'),
  ]);
/** The meta line of the row named `name` (the New words row is "5 new words"). */
const metaOf = (today: ComponentChildren, name = '5 new words') =>
  rows(today).find(([shown]) => shown === name)?.[1];
const addWordsButton = (today: ComponentChildren) =>
  buttons(notices(today)[0]).find((b) => flat(text(b)) === 'Add words');
/** Today's notice, its Add words tapped: the screen shown next. */
const tapAddWords = (today: ComponentChildren) => {
  const add = addWordsButton(today);
  expect(add, "the notice's Add words button").toBeDefined();
  add!.props.onClick?.();
  return renderScreen();
};
/** Renders a MoreWordsScreen element with its own hook slots (its effects don't run). */
const mount = (element: Shown): ComponentChildren => {
  expect(element.type).toBe(MoreWordsScreen);
  Object.assign(hooks, { slots: [], i: 0, owned: true, effectsOn: false });
  try {
    return (element.type as (p: object) => ComponentChildren)(element.props);
  } finally {
    Object.assign(hooks, { owned: false, effectsOn: true });
  }
};

beforeEach(() => {
  vi.stubEnv('TZ', 'UTC');
  vi.useFakeTimers({ now: Date.UTC(2026, 2, 10, 12), toFake: ['Date'] });
  vi.stubGlobal('indexedDB', new IDBFactory());
  settings = { autoAdvance: false, welcomed: true };
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => (key === 'ripple.settings' ? JSON.stringify(settings) : null),
    setItem: () => {},
    removeItem: () => {},
  });
  const doc = { addEventListener() {}, removeEventListener() {}, querySelector: () => null };
  vi.stubGlobal('document', { ...doc, visibilityState: 'visible' });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  screenSlots = [];
});
afterEach(async () => {
  hooks.cleanups.splice(0).forEach((stop) => stop());
  for (let n = 0; n < 3; n += 1) await tick();
  vi.clearAllMocks();
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('the mock-up DayLow day (design :66; plan.md:41-43, :61-68)', () => {
  // My words: день (today's review), кот (met): none to come. Spanish basics: today's 5 new words
  // and 8 more beyond today's lists. Default goal, 15 min: perDay 6, 0 < 8 ≤ 18, ceil(8 / 6) = 2.
  // plan.md:57-58 names the decks holding the cards to come: Spanish basics alone, though My words
  // is open too.
  const DAY_LOW = [R, A, ...TODAY_NEW, ...beyond(8, SPANISH)];

  it('the New words row says "8 left in Spanish basics" and one notice says it runs out in 2 days', async () => {
    const today = await openWith(DAY_LOW);
    // mock-up DayLow's row; plan.md:64-65 the row's line replaces "Fits your 15-min goal".
    expect(metaOf(today)).toBe('8 left in Spanish basics');
    // plan.md:64 "replaces … only on the New words row": no other row's line says what's left.
    const others = rows(today).filter(([name]) => name !== '5 new words');
    expect(others.length, 'the review row').toBeGreaterThan(0);
    expect(others.map(([, meta]) => meta).filter((meta) => meta?.includes(' left'))).toEqual([]);
    // plan.md:12-19 (F14) one notice, not a second beside it; plan.md:61-62 the line.
    const shown = noticeText(today);
    expect(notices(today)).toHaveLength(1);
    expect(shown).toContain(lowLine(SPANISH, '2 days'));
    expect(shown).not.toContain('no new words left');
    expect(addWordsButton(today), 'its Add words button').toBeDefined();
  });

  // Mock-up DayLow "**Spanish basics** runs out of new words in 2 days."; plan.md:61, :75 "the deck
  // name in <strong>". Only the deck name is bold.
  it("bolds only the deck's name in the notice, and shows the notice under the rows", async () => {
    const today = await openWith(DAY_LOW);
    const [notice] = notices(today);
    expect(notice, 'the notice').toBeDefined();
    const bold = elements(notice).filter((el) => el.type === 'strong');
    expect(bold.map((el) => flat(text(el)))).toEqual([SPANISH]);
    // 16.7's place for the notice (plan.md:12-19 reuse it): after the last level row.
    const all = elements(today);
    const lastRow = all.map((el) => classes(el).includes('round-row')).lastIndexOf(true);
    expect(lastRow, 'a level row').toBeGreaterThanOrEqual(0);
    const at = all.findIndex((el) => classes(el).includes('more-words-note'));
    expect(at).toBeGreaterThan(lastRow);
  });

  // plan.md:67-68 "Add words screen, opened from the low notice: the notice's line, then " Your
  // reviews carry on either way.""; :76-78 onMoreWords(line) carries it into the mode.
  it("Add words opens the Add words screen with the notice's line and the reviews line", async () => {
    const next = tapAddWords(await openWith(DAY_LOW));
    expect(next.key).toBe('moreWords');
    const shown = flat(text(mount(next.screen)));
    expect(shown).toContain('Add words');
    expect(shown).toContain(`${lowLine(SPANISH, '2 days')} ${CARRY_ON}`);
    expect(shown).not.toContain('no new words left');
  });

  // plan.md:76 "`onMoreWords(line)` carries the line"; TodayView's onMoreWords?: (line: string) =>
  // void. The line as plain text (the bold is markup, not words). Default goal 15 min.
  it("TodayView's notice calls onMoreWords with its line", () => {
    const onMoreWords = vi.fn<(line: string) => void>();
    const state: TodayState = { status: 'ready', day: dayOf(), cards: DAY_LOW, streak: 0 };
    const view = TodayView({ ...todayProps(state), onMoreWords });
    addWordsButton(view)?.props.onClick?.();
    expect(onMoreWords.mock.calls).toEqual([[lowLine(SPANISH, '2 days')]]);
  });
});

describe('the edges of running low, per goal (plan.md:51-56)', () => {
  // Today: день (My words) to review, Spanish basics' 5 new words, and `left` more beyond today's
  // lists. Low: the row says "<left> left in Spanish basics" and the notice "… in <days>". Not low
  // (left = 3 × perDay + 1): the row keeps "Fits your N-min goal" (plan.md:64 "when low") and there
  // is no notice. 1 review leaves room for 10 new words on every goal, so 5 fit.
  it.each<[GoalMinutes, number, string]>([
    [10, 4, '1 day'], // 4 / 4 = 1
    [10, 5, '2 days'], // ceil(5 / 4) = 2
    [10, 12, '3 days'], // 3 × 4 = 12: low
    [10, 13, NOT_LOW], // 13 > 12
    [15, 1, '1 day'], // "1 left in …", "in 1 day" (plan.md:63, :65-66)
    [15, 6, '1 day'], // 6 / 6 = 1
    [15, 7, '2 days'], // ceil(7 / 6) = 2
    [15, 12, '2 days'], // 12 / 6 = 2
    [15, 13, '3 days'], // ceil(13 / 6) = 3
    [15, 18, '3 days'], // 3 × 6 = 18: low
    [15, 19, NOT_LOW], // 19 > 18
    [20, 9, '1 day'], // 9 / 9 = 1
    [20, 10, '2 days'], // ceil(10 / 9) = 2
    [20, 27, '3 days'], // 3 × 9 = 27: low
    [20, 28, NOT_LOW], // 28 > 27
  ])('%i-min goal, %i left beyond today: %s', async (minutes, left, days) => {
    const today = await openWith([R, ...TODAY_NEW, ...beyond(left, SPANISH)], {
      dailyGoal: { minutes },
    });
    if (days === NOT_LOW) {
      expect(metaOf(today)).toBe(fits(minutes));
      expect(notices(today)).toEqual([]);
      return;
    }
    expect(metaOf(today)).toBe(`${left} left in Spanish basics`);
    expect(noticeText(today)).toContain(lowLine(SPANISH, days));
  });
});

describe('what counts as left (plan.md:46-50, :57-58)', () => {
  // plan.md:46-47 "beyond today's lists": today's 5 new words don't count. 14 beyond: 0 < 14 ≤ 18,
  // ceil(14 / 6) = 3. Counting today's own would make 19 > 18: no notice at all.
  it("today's own new words don't count, only those beyond today's lists", async () => {
    const today = await openWith([R, ...TODAY_NEW, ...beyond(14, SPANISH)]);
    expect(metaOf(today)).toBe('14 left in Spanish basics');
    expect(noticeText(today)).toContain(lowLine(SPANISH, '3 days'));
  });

  // milestone plan :178 "New words left in open decks"; plan.md:46 `open`. Old holds 30 new words.
  // Paused: 8 left (Spanish basics alone), 2 days. Open: 8 + 30 = 38 > 18, not low.
  it.each<[string, Record<string, unknown>, string, string]>([
    [
      "paused, its words don't count",
      { pausedDecks: ['Old'] },
      '8 left in Spanish basics',
      '2 days',
    ],
    ['open, its words count', {}, fits(15), NOT_LOW],
  ])('a deck of 30 new words %s', async (_, more, meta, days) => {
    const cards = [R, ...TODAY_NEW, ...beyond(8, SPANISH), ...beyond(30, 'Old', 'o')];
    const today = await openWith(cards, more);
    expect(metaOf(today)).toBe(meta);
    if (days === NOT_LOW) {
      expect(notices(today)).toEqual([]);
      return;
    }
    expect(noticeText(today)).toContain(lowLine(SPANISH, days));
    expect(noticeText(today)).not.toContain('Old');
  });

  // plan.md:46-49: new cards in either direction beyond today's lists (a met word's unseen
  // back-to-front card counts once), plus one future back-to-front card per unmet word in a Back to
  // front deck (so an unmet word counts twice). Today's 5 new words are My words' (Back to front
  // off), so only Spanish basics holds cards to come. 15-min goal, perDay 6.
  it.each<[string, StoredCard[], string[], string, string]>([
    // on: 4 + 4 = 8, ceil(8 / 6) = 2
    ['4 unmet words, Back to front on', beyond(4, SPANISH), [SPANISH], '8 left', '2 days'],
    // off: 4, 4 / 6 → 1
    ['4 unmet words, Back to front off', beyond(4, SPANISH), [], '4 left', '1 day'],
    // on: 3 unseen reverses + 2 × 2 = 7, ceil(7 / 6) = 2
    [
      '3 met words and 2 unmet words, Back to front on',
      [...MET_SPANISH, ...beyond(2, SPANISH)],
      [SPANISH],
      '7 left',
      '2 days',
    ],
    // off: the 2 unmet words, 2 / 6 → 1
    [
      '3 met words and 2 unmet words, Back to front off',
      [...MET_SPANISH, ...beyond(2, SPANISH)],
      [],
      '2 left',
      '1 day',
    ],
  ])('Spanish basics with %s', async (_, spanish, reverseDecks, left, days) => {
    const today = await openWith(
      [R, ...TODAY_MINE, ...spanish],
      { reverseDecks },
      dayOf(TODAY_MINE),
    );
    expect(metaOf(today)).toBe(`${left} in Spanish basics`);
    expect(noticeText(today)).toContain(lowLine(SPANISH, days));
  });
});

describe('My words alone (plan.md:62, :65-66)', () => {
  // Every word is My words': день to review, today's 5 new words, and `left` beyond. 15-min goal:
  // 8 → ceil(8 / 6) = 2; 1 → 1.
  it.each<[number, string, string]>([
    [8, '8 new words left', mineLowLine('2 days')],
    [1, '1 new word left', mineLowLine('1 day')],
  ])('%i left: the row says "%s" and the notice "%s"', async (left, meta, line) => {
    const today = await openWith([R, ...TODAY_MINE, ...beyond(left)], {}, dayOf(TODAY_MINE));
    expect(metaOf(today)).toBe(meta);
    expect(noticeText(today)).toContain(line);
  });
});

describe("out keeps 16.7's line (plan.md:12-19, :56, :68)", () => {
  // Spanish basics alone: uno to review and today's 5 new words, the last. 0 left: not low
  // (plan.md:54 "0 < left"), so 16.7's notice and screen say it has no new words left.
  it('says Spanish basics has no new words left, on Today and on Add words', async () => {
    const today = await openWith([RS, ...TODAY_NEW], {}, dayOf(TODAY_NEW, [RS]));
    expect(notices(today)).toHaveLength(1);
    expect(noticeText(today)).toContain(SPANISH_OUT);
    expect(noticeText(today)).not.toContain('runs out');
    const next = tapAddWords(today);
    expect(next.key).toBe('moreWords');
    expect(flat(text(mount(next.screen)))).toContain(`${SPANISH_OUT} ${CARRY_ON}`);
  });
});
