import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import type { ComponentChildren, VNode } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schedule } from '../schedule/scheduler';
import { getDb } from '../storage/connection';
import type { DayRecord, StoredCard } from '../storage/db';
import { props as todayProps } from './fixtures';
import { MoreWordsScreen } from './MoreWords';
import {
  buttons,
  byClass,
  classes,
  elements,
  text,
  type ButtonNode,
  type ElementNode,
} from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayScreen, TodayView } from './TodayScreen';

// Acceptance, M16 16.7 "Add words screen", plan Steps 1 and 3 end to end: when the open decks are
// out of new words (moreWords.ts, tested through Today as the plan asks), Today's notice, Add words,
// each row's screen and back, through TodayScreen and fake-indexeddb with the real loadToday.
// plan.md = .git/pr-cycle/feat__add-words/plan.r3.md. Sources:
// - milestone plan ripple-m13-16-plan.md:173-177 "<deck> has no new words left. Your reviews carry
//   on either way." Rows: Back to front (opens Decks), Import or paste a list, Starter decks, Add with
//   AI …; design ripple-m13-16-design.md:66-71 "Empty: **Add words** screen …".
// - plan.md:36-40 (the deviation, adopted: 16.7 adds Today's notice for the empty case, ""<deck> has
//   no new words left." + **Add words**"); :44-49 (v1 Step 1: out = "the open day has an active
//   forward word and no new card (either direction, as the day draws them: `waitingNew`) waits
//   beyond today's lists"; unmet reverses are new cards; outLine; paused decks hold none the day can
//   draw); :75-79 (v1 Step 3: the mode, the fallback to Today, the notice under the level rows, each
//   row's mode, "Back → Today (no reload needed)"); :107-108 with :163-164 (Unsettled 2 taken, v2
//   F15: the notice shows beside today's own last, unanswered new words); :114-116 (v2 F2: the
//   nothing-due day shows it under its hero); :117-119 (v2 F3 names); :149-154 (v2 F6 (i), the tests
//   asked for); :177 (v3 N3 My words' line); :178-182 (v3 N4 the states: out, not out, no notice);
//   :200-204 (the notice's markup, the mode, screenFor and the screen's props).
// No DOM: TodayScreen and MoreWordsScreen are called as functions under a stand-in for preact/hooks
// that keeps each one's state in its own slots and runs TodayScreen's effects, cleanups first, after
// each render (as mix-ups-today.acceptance). Taps call onClick.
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
const OVERDUE = Date.UTC(2026, 1, 1, 9); // before today began
const sched = (due: number): Schedule => ({
  ...{ due, lastReview: due - 30 * DAY_MS, stability: 30, difficulty: 5, reps: 3, lapses: 0 },
});
/** A met word, due next month; `extra` overrides (a deck, a schedule, archived). */
const word = (key: string, front: string, back: string, extra: Partial<StoredCard> = {}) =>
  ({
    ...{ key: `id:${key}`, front, back, tags: [], archived: false, createdAt: 1 },
    ...{ schedule: sched(LATER), ...extra },
  }) as StoredCard;
/** A word never answered: a new word, imported after the met ones. */
const unmet = (key: string, front: string, back: string, extra: Partial<StoredCard> = {}) =>
  word(key, front, back, { schedule: undefined, createdAt: 2, ...extra });
/** `card` with its back-to-front direction met too (its reverse progress, due next month). */
const bothWays = (card: StoredCard): StoredCard => ({
  ...card,
  reverse: { schedule: sched(LATER) },
});

// My words: R is today's one review; A and B are met; N1, N2 are new.
const R = word('den', 'день', 'day', { schedule: sched(TODAY_DUE) });
const [A, B] = [word('kot', 'кот', 'cat'), word('dom', 'дом', 'house')];
const [N1, N2] = [unmet('les', 'лес', 'forest'), unmet('mir', 'мир', 'peace', { createdAt: 3 })];
// Spanish: RS is today's one review, AS is met. Russian holds one new word. Old holds a met word.
const RS = word('uno', 'uno', 'one', { deck: 'Spanish', schedule: sched(TODAY_DUE) });
const AS = word('dos', 'dos', 'two', { deck: 'Spanish' });
const P1 = unmet('sok', 'сок', 'juice', { deck: 'Russian' });
const OLD_WORD = word('viejo', 'viejo', 'old', { deck: 'Old' });
/** Today's record: R to review, nothing answered, no new words; `extra` overrides. */
const dayOf = (extra: Partial<DayRecord> = {}): DayRecord => ({
  ...{ day: DAY, reviews: [R.key], newCards: [], answered: {} },
  ...extra,
});

// The line's three forms: plan.md:177 (v3 N3) My words; :48-49 and :138-140 one other deck, several.
const MINE_LINE = 'You have no new words left.';
const SPANISH_LINE = 'Spanish has no new words left.';
const DECKS_LINE = 'Your decks have no new words left.';
const CARRY_ON = 'Your reviews carry on either way.';
const askLine = (n: number) =>
  `Ask your ${n} words the other way round: see the meaning, give the word.`;

let settings: Record<string, unknown> = {};
const seed = async (cards: StoredCard[], day?: DayRecord) => {
  const db = await getDb();
  for (const card of cards) await db.put('cards', card);
  if (day) await db.put('days', day);
};

// --- driving TodayScreen ----------------------------------------------------------------------
type Shown = VNode<Record<string, unknown>>;
type Ready = Extract<TodayState, { status: 'ready' }>;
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
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
const isNotice = (el: ElementNode) => classes(el).includes('more-words-note');
const noticeOf = (today: ComponentChildren) => byClass(today, 'more-words-note')[0];
const labelOf = (b: ButtonNode) => flat(text(b));
const addWordsButton = (today: ComponentChildren) =>
  buttons(noticeOf(today)).find((b) => labelOf(b) === 'Add words');
/** Today's notice, its Add words tapped: the screen shown next. */
const tapAddWords = (today: ComponentChildren) => {
  const add = addWordsButton(today);
  expect(add, "the notice's Add words button").toBeDefined();
  add!.props.onClick?.();
  return renderScreen();
};
/** Mounts a MoreWordsScreen element with its own hook slots (its effects don't run). */
const mount = (element: Shown) => {
  expect(element.type).toBe(MoreWordsScreen);
  const slots: { v: unknown }[] = [];
  return (): ComponentChildren => {
    Object.assign(hooks, { slots, i: 0, owned: true, effectsOn: false });
    try {
      return (element.type as (p: object) => ComponentChildren)(element.props);
    } finally {
      Object.assign(hooks, { owned: false, effectsOn: true });
    }
  };
};
type Render = ReturnType<typeof mount>;
/** Taps the button on Add words whose text is `label` (or, with `row`, starts with it). */
const tapOn = (render: Render, label: string, row = false) => {
  const found = buttons(render()).find((b) =>
    row ? labelOf(b).startsWith(label) : labelOf(b) === label,
  );
  expect(found, `a ${label} button`).toBeDefined();
  found!.props.onClick?.();
};
/** Opens Today over `cards` and `day`, taps Add words, and mounts the screen it opens. */
const openMoreWords = async (cards: StoredCard[], day?: DayRecord) => {
  await seed(cards, day);
  const next = tapAddWords(await openToday());
  expect(next.key).toBe('moreWords');
  return mount(next.screen);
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

describe('out: the notice shows, naming the open decks (plan v1 Step 1, v3 N4 "out")', () => {
  // plan.md:44-47 the rule; :178-179 (v3 N4) out: "every open new word scheduled; a Keep going round
  // holds the last new words; a paused deck holds the only unscheduled words"; :107-108, :163-164
  // (Unsettled 2 taken, v2 F15) today's own last new words, unanswered, leave nothing beyond today;
  // :44 "active" (an archived word is no new word the day can draw); :45-47 reverses met → none new.
  // The line: :177 (v3 N3), :48-49 and :138-140, and :49 "paused decks hold none the day can draw".
  it.each<[string, StoredCard[], DayRecord, Record<string, unknown>, string]>([
    ['every open word is met', [R, A, B], dayOf(), {}, MINE_LINE],
    [
      'a Keep going round holds the last new words',
      [R, A, N1, N2],
      dayOf({ answered: { [R.key]: 'right' }, complete: true, extraRounds: [[N1.key, N2.key]] }),
      {},
      MINE_LINE,
    ],
    [
      "today's own new words are the last, still unanswered",
      [R, A, N1],
      dayOf({ newCards: [N1.key] }),
      {},
      MINE_LINE,
    ],
    [
      'a paused deck holds the only unmet word',
      [RS, AS, P1],
      dayOf({ reviews: [RS.key] }),
      { pausedDecks: ['Russian'] },
      SPANISH_LINE,
    ],
    ['the only unmet word is archived', [R, A, { ...N1, archived: true }], dayOf(), {}, MINE_LINE],
    [
      'Back to front is on and every word is met both ways',
      [bothWays(RS), bothWays(AS)],
      dayOf({ reviews: [RS.key] }),
      { reverseDecks: ['Spanish'] },
      SPANISH_LINE,
    ],
    ['two open decks, every word met', [R, A, AS], dayOf(), {}, DECKS_LINE],
  ])('when %s', async (_, cards, day, more, line) => {
    settings = { ...settings, ...more };
    await seed(cards, day);
    const notice = noticeOf(await openToday());
    expect(notice, 'the notice').toBeDefined();
    expect(flat(text(notice))).toContain(line);
  });
});

/** Whether Today says the decks have no new words left (16.7's line, not 16.8's running low). */
const saysOut = (today: ComponentChildren) => flat(text(today)).includes('no new words left');

// 16.8: a word or two waiting beyond today now shows the running-low notice, so "not out" here means
// no "no new words left" line rather than no notice at all.
describe('not out: no out notice while a new card waits beyond today (plan v3 N4 "not out")', () => {
  // plan.md:180-181 (v3 N4) "a new forward word waits; a new reverse card waits (Back to front on,
  // word met, reverse unseen)"; :45-47 "a deck with Back to front on and unmet reverses isn't out".
  // Each differs from an "out" case above by one thing: лес outside today's lists (not in its new
  // words); the reverses unseen (not met); Russian open (not paused).
  it.each<[string, StoredCard[], DayRecord, Record<string, unknown>]>([
    ["a new word waits beyond today's lists", [R, A, N1], dayOf(), {}],
    [
      'a back-to-front card waits (Back to front on, word met, reverse unseen)',
      [RS, AS],
      dayOf({ reviews: [RS.key] }),
      { reverseDecks: ['Spanish'] },
    ],
    ['an open deck holds an unmet word', [RS, AS, P1], dayOf({ reviews: [RS.key] }), {}],
  ])('when %s', async (_, cards, day, more) => {
    settings = { ...settings, ...more };
    await seed(cards, day);
    expect(saysOut(await openToday())).toBe(false);
  });

  // plan.md:181 (v3 N4) "words imported after the day was built (they wait beyond today's lists)";
  // README Today: "Cards imported later that day wait until tomorrow". лес arrives (as from another
  // tab) after Today showed the notice; the reload keeps the day's lists and drops the notice.
  it('drops the out notice once words imported after the day was built wait for tomorrow', async () => {
    await seed([R, A, B], dayOf());
    const before = await openToday();
    expect(saysOut(before), 'the notice before the import').toBe(true);
    await (await getDb()).put('cards', { ...N1, createdAt: Date.now() });
    (before.props.onRetry as () => void)();
    const after = await openToday();
    const state = after.props.state as Ready;
    expect(state.cards.map((c) => c.key)).toContain(N1.key);
    expect([state.day?.reviews, state.day?.newCards]).toEqual([[R.key], []]);
    expect(saysOut(after)).toBe(false);
  });

  // plan.md:181 (v3 N4) "catch-up with words waiting" is not out; :44-45 the rule counts every new
  // card left beyond today's lists, so with none left a catch-up day is out like any other.
  // 52 overdue words: the day takes 50 and no new word (README: "While any wait, no new words come").
  const OVERDUE_WORDS = Array.from({ length: 52 }, (_, i) =>
    word(`o${String(i).padStart(2, '0')}`, `слово ${i}`, `word ${i}`, {
      schedule: sched(OVERDUE + i * 60_000),
    }),
  );
  it.each<[string, StoredCard[], boolean]>([
    ['a new word waits: no notice', [...OVERDUE_WORDS, N1], false],
    ['no new word is left: the notice', OVERDUE_WORDS, true],
  ])('while catching up, %s', async (_, cards, shows) => {
    await seed(cards);
    const today = await openToday();
    expect(flat(text(today))).toContain('Catching up: 50 today');
    expect(noticeOf(today) !== undefined).toBe(shows);
  });
});

describe('no notice without an active word or a day (plan v3 N4 "No notice also")', () => {
  // plan.md:182 "no active card (TodayEmpty)": every word archived (the load builds no day); and no
  // words at all (plan.md:55 "no cards").
  it.each<[string, StoredCard[], string]>([
    [
      'every word is archived',
      [
        { ...A, archived: true },
        { ...B, archived: true },
      ],
      'All your cards are archived',
    ],
    ['there are no words', [], 'Add some words to start'],
  ])('when %s', async (_, cards, says) => {
    await seed(cards);
    const today = await openToday();
    expect(flat(text(today))).toContain(says);
    expect(noticeOf(today)).toBeUndefined();
  });

  // plan.md:182 "`day` undefined"; :185 newWordsOut(day: DayRecord | undefined, …). A state with
  // met words and no day record, given to TodayView directly.
  it('when the state has no day', () => {
    const state: TodayState = { status: 'ready', day: undefined, cards: [A, B], streak: 0 };
    const view = TodayView({ ...todayProps(state), onMoreWords: vi.fn() });
    expect(flat(text(view))).toContain('Nothing due today');
    expect(noticeOf(view)).toBeUndefined();
  });
});

describe("Today's notice (plan v2 F2; Interfaces)", () => {
  // plan.md:200-201 "the notice is `<div class="card more-words-note" role="note">` with the line and
  // a `<button>` "Add words""; :76-78 under the level rows; TodayView gets onMoreWords.
  it('is a note card under the rows, with the line and an Add words button calling onMoreWords', () => {
    const onMoreWords = vi.fn();
    const state: TodayState = { status: 'ready', day: dayOf(), cards: [R, A, B], streak: 0 };
    const view = TodayView({ ...todayProps(state), onMoreWords });
    const notice = noticeOf(view);
    expect(notice, 'the notice').toBeDefined();
    expect([notice.type, notice.props.role, classes(notice).includes('card')]).toEqual([
      'div',
      'note',
      true,
    ]);
    expect(flat(text(notice))).toContain(MINE_LINE);
    const all = elements(view);
    const lastRow = all.map((el) => classes(el).includes('round-row')).lastIndexOf(true);
    expect(lastRow, 'a level row').toBeGreaterThanOrEqual(0);
    expect(all.findIndex(isNotice)).toBeGreaterThan(lastRow);
    addWordsButton(view)?.props.onClick?.();
    expect(onMoreWords).toHaveBeenCalledOnce();
  });

  // plan.md:114-116 (v2 F2) "The notice shows in that branch too (under its hero) … Test the
  // nothing-due day"; :179 (v3 N4) "the nothing-due day (out)". Every word due next month and none
  // new: the load builds a day with nothing in it.
  it('shows on a day with nothing due, under its hero, and opens Add words', async () => {
    await seed([A, B]);
    const today = await openToday();
    expect(flat(text(today))).toContain('Nothing due today');
    const notice = noticeOf(today);
    expect(notice, 'the notice').toBeDefined();
    expect(flat(text(notice))).toContain(MINE_LINE);
    const all = elements(today);
    const hero = all.findIndex((el) => flat(text(el)) === 'Nothing due today');
    expect(hero, 'the hero').toBeGreaterThanOrEqual(0);
    expect(all.findIndex(isNotice)).toBeGreaterThan(hero);
    expect(tapAddWords(today).key).toBe('moreWords');
  });
});

describe('Add words and back (plan v1 Step 3, v2 F6 (i), Interfaces)', () => {
  // Today over R, A, B (My words) and Old's met word, Old paused: the open decks are out.
  const FLOW = [R, A, B, OLD_WORD];
  beforeEach(() => {
    settings = { ...settings, pausedDecks: ['Old'] };
  });

  // plan.md:202-203 screenFor returns { name: 'moreWords', cards, paused, reverseDecks } when ready;
  // :205 the title and line; :143-144 (v2 F12) N: день, кот, дом (Old is paused) = 3.
  it('opens the Add words screen over the loaded words, paused decks and Back to front decks', async () => {
    await seed(FLOW, dayOf());
    const next = tapAddWords(await openToday());
    expect(next.key).toBe('moreWords');
    const { cards, paused, reverseDecks } = next.screen.props as unknown as {
      cards: StoredCard[];
      paused: string[];
      reverseDecks: string[];
    };
    expect(cards.map((c) => c.key).sort()).toEqual(FLOW.map((c) => c.key).sort());
    expect([paused, reverseDecks]).toEqual([['Old'], []]);
    const shown = flat(text(mount(next.screen)()));
    expect(shown).toContain('Add words');
    expect(shown).toContain(`${MINE_LINE} ${CARRY_ON}`);
    expect(shown).toContain(askLine(3));
  });

  // plan.md:78-79, :150-151 (v2 F6) "Back to front → words+decks; Import, Starter decks, Import the
  // file → import"; :203-204 onDecks → { screen: 'words', decks: true }, onImport → { screen:
  // 'import' }. The Decks screen is the Word list opened on Decks (startOnDecks).
  it.each<[string, boolean, string, boolean]>([
    ['Back to front', false, 'words', true],
    ['Import or paste a list', false, 'import', false],
    ['Starter decks', false, 'import', false],
    ['Import the file', true, 'import', false],
  ])('%s opens its screen', async (label, inAi, key, onDecks) => {
    const render = await openMoreWords(FLOW, dayOf());
    if (inAi) tapOn(render, 'Add with AI', true);
    tapOn(render, label, !inAi);
    const next = renderScreen();
    expect(next.key).toBe(key);
    expect(next.screen.props.startOnDecks === true).toBe(onDecks);
  });

  // plan.md:79 "Back → Today (no reload needed)"; :204 onBack → { screen: 'today' }: Today shows at
  // once with the day it had (not cleared for a reload), notice and all.
  it('goes back to Today at once with Back, the day still loaded', async () => {
    const render = await openMoreWords(FLOW, dayOf());
    tapOn(render, 'Back');
    const back = renderScreen();
    expect(back.key).toBe('today');
    expect((back.screen.props.state as TodayState | undefined)?.status).toBe('ready');
    expect(noticeOf(back.screen)).toBeDefined();
  });

  // plan.md:75-76 "screenFor gives it once the state is ready (else Today, and the existing effect
  // resets the mode)"; 16.6 handoff (plan.md:14-16). Add words asked while the day reloads stays on
  // Today, and the reload landing doesn't open it unasked.
  it('stays on Today when Add words is asked while the day reloads', async () => {
    await seed(FLOW, dayOf());
    const today = await openToday();
    (today.props.onRetry as () => void)();
    const reloading = renderScreen();
    expect(reloading.screen.props.state).toBeUndefined();
    (reloading.screen.props.onMoreWords as () => void)();
    expect(renderScreen().key).toBe('today');
    expect((await settle()).key).toBe('today');
  });
});
