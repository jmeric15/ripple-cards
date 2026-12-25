import { Fragment, type ComponentChildren, type VNode } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KeyValueStore } from '../storage/keyValue';
import type { DayRecord, StoredCard } from '../storage/db';
import { stagedSession, type Stage } from './session';
import { TestFirst } from './TestFirstScreen';
import { markShown } from './testFirst';
import { buttons, byClass, text, type ButtonNode } from './testVnodes';
import { addExtraRound, undoAnswer, type TodayState } from './todayActions';
import { screenFor, throughTest, TodayScreen, TodayView } from './TodayScreen';
import { trackWeekMastered } from '../stats/statsActions';

// Acceptance, 15.2 plan Step 3 "Today goes through the test". Sources:
// - milestone plan (.git/ripple-m13-16-plan.md:121-127, 15.2): "Before a New words round (and a Keep
//   going one), a Today mode … asks each new word … The Round then opens over the words still
//   unanswered: intro + Matching … Words shown are stored per day in localStorage … so a reload after
//   the intro doesn't test them again and grade a just-seen word Easy. … No Undo (as matching)."
// - D3 (:259-260): "Keep going's new words are tested too".
// - design (.git/ripple-m13-16-design.md:11, row "1 Meet"): "Then (only for words not known) intro +
//   Matching pairs, as now".
// - as now (README "Finishing the round that completes the day shows "Day complete!""; Keep going
//   "leaving the round doesn't celebrate again"): how leaving a day round or a Keep going round ends.
// Names and seams (the `test` Mode with `then`, throughTest, screenFor's 'test') are the plan's.
// The component's file is TestFirstScreen.tsx, not the plan's TestFirst.tsx: beside testFirst.ts that
// name differs only in case, and on macOS (case-insensitive) './TestFirst' resolves to testFirst.ts
// (seen in a scratch copy: vitest loads the engine; tsc TS1261). See index.md, Unsettled.
//
// Harness: keep-going-today.acceptance.test.tsx (TodayScreen called as a function under a
// preact/hooks stand-in that keeps its state and runs its effects; loadToday mocked). The screens it
// shows (TestFirst, Round) aren't called: their props are read and their callbacks fired as they
// would fire them. Node has no localStorage: a store is stubbed (readShown reads it).
const hooks = vi.hoisted(() => ({
  slots: [] as { v: unknown }[],
  i: 0,
  owned: false,
  effects: [] as (() => void)[],
  cleanups: [] as (() => void)[],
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
    if (!hooks.owned || (deps && s.v.deps?.every((d, i) => Object.is(d, deps[i])))) return;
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
    useRef: (init: unknown) => slot(() => ({ current: init })).v,
    useMemo: (fn: () => unknown) => slot(fn).v,
    useCallback: (fn: unknown) => fn,
    useEffect: effect,
    useLayoutEffect: effect,
  };
});
vi.mock('./todayActions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./todayActions')>()),
  loadToday: vi.fn(async () => loaded),
  addExtraRound: vi.fn(),
  undoAnswer: vi.fn(),
}));
vi.mock('../stats/statsActions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../stats/statsActions')>()),
  trackWeekMastered: vi.fn(() => () => {}),
}));
vi.mock('../design/haptics', () => ({ celebrateHaptic: vi.fn() }));

const DAY = '2026-03-10';
const word = (key: string, deck?: string): StoredCard => ({
  ...{ key, front: `word ${key}`, back: `meaning ${key}`, tags: [], archived: false },
  ...{ createdAt: 1, ...(deck && { deck }) },
});
const deckOf = (n: number) => Array.from({ length: n }, (_, i) => word(`k${i}`));
const right = (keys: string[]) => Object.fromEntries(keys.map((key) => [key, 'right' as const]));
const known = (keys: string[]) =>
  Object.fromEntries(keys.map((key) => [key, 'alreadyKnown' as const]));
const stateOf = (day: DayRecord, cards: StoredCard[], paused?: string[]): TodayState => ({
  ...{ status: 'ready', day, cards, streak: 3 },
  ...(paused && { paused }),
});
// Rounds: 0 New words (k4–k7, four: matching), 1 Recognise (k0–k3).
const OPEN_DAY: DayRecord = {
  ...{ day: DAY, reviews: ['k0', 'k1', 'k2', 'k3'], newCards: ['k4', 'k5', 'k6', 'k7'] },
  answered: {},
};
// The queue done; k4–k7 are new and in no list yet (Keep going offers them).
const DONE_DAY: DayRecord = {
  ...{ day: DAY, reviews: ['k0', 'k1', 'k2', 'k3'], newCards: [] },
  answered: right(['k0', 'k1', 'k2', 'k3']),
};
let loaded: TodayState = stateOf(OPEN_DAY, deckOf(8));

/** An in-memory localStorage (settings read as defaults; readShown and markShown work). */
const memory = (): KeyValueStore => {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
  };
};

type Shown = VNode<Record<string, unknown>>;
type Props = Parameters<typeof TodayView>[0];
type TestProps = Parameters<typeof TestFirst>[0];
const render = () => {
  hooks.i = 0;
  hooks.owned = true;
  let tree: Shown;
  try {
    tree = (TodayScreen as () => Shown)();
  } finally {
    hooks.owned = false;
  }
  hooks.effects.splice(0).forEach((run) => run());
  return { key: tree.props.name as string, screen: tree.props.children as Shown };
};
const settle = async () => {
  for (let n = 0; n < 3; n++) {
    render();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return render();
};
/** The first vnode of `type` under `node`, host elements and fragments walked, components not called. */
const findVnode = (node: ComponentChildren, type: unknown): VNode | undefined => {
  if (node == null || typeof node !== 'object') return undefined;
  if (Array.isArray(node)) return node.map((n) => findVnode(n, type)).find(Boolean);
  const vnode = node as VNode<{ children?: ComponentChildren }>;
  if (vnode.type === type) return vnode;
  const walk = typeof vnode.type === 'string' || vnode.type === Fragment;
  return walk ? findVnode(vnode.props.children, type) : undefined;
};
/** The Test it first screen Today shows, read fresh from the last render. */
const testScreen = () => {
  const { key, screen } = render();
  const found = findVnode(screen, TestFirst);
  expect(found, `Test it first on screen (shown: ${key})`).toBeDefined();
  return (found as VNode<TestProps>).props;
};
const testedKeys = () => testScreen().round.cards.map((card) => card.key);
/**
 * The test's last word answered: its saved day (if any) passed up and the screen left, from one
 * Next, as the plan has TestFirst do it ("onDay(result.day) … then the next word … none →
 * onExit()"): both from the same props, with no render between. The screen passes `true` when no
 * word is left, `false` on Stop (15.2a review F1).
 */
const lastWord = (day?: DayRecord) => {
  const screen = testScreen();
  if (day) screen.onDay(day);
  screen.onExit(true);
};
/** Today's rows: start round `index` (New words is 0), or Keep going's round `index`. */
const start = async (index: number) => {
  ((await settle()).screen.props.onStart as (i: number) => void)(index);
  return render();
};
const startExtra = async (index: number) => {
  ((await settle()).screen.props.onStartExtra as (i: number) => void)(index);
  return render();
};
const click = (view: Shown, label: (b: ButtonNode) => boolean) => {
  const found = buttons(TodayView(view.props as unknown as Props)).find(label);
  if (!found) throw new Error('no such button');
  found.props.onClick?.();
};
/** The words the opened Round asks: its stages less what the day has answered (Round.tsx:896-898). */
const roundAsks = (screen: Shown) =>
  stagedSession(
    screen.props.stages as Stage[],
    (screen.props.day as DayRecord).answered,
  ).pending.map((item) => item.card.key);

let store: KeyValueStore;
beforeEach(() => {
  hooks.slots = [];
  store = memory();
  vi.stubGlobal('localStorage', store);
  vi.stubGlobal('document', {
    ...{ visibilityState: 'visible', addEventListener() {}, removeEventListener() {} },
    querySelector: () => null,
  });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  loaded = stateOf(OPEN_DAY, deckOf(8));
});
afterEach(() => {
  hooks.cleanups.splice(0).forEach((stop) => stop());
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('starting a round goes through Test it first (plan Step 3)', () => {
  // :122 "Before a New words round … a Today mode … asks each new word"
  it('New words with words not yet tested opens Test it first over them', async () => {
    const { key } = await start(0);
    expect(key).toBe('test');
    expect(testedKeys()).toEqual(['k4', 'k5', 'k6', 'k7']);
  });

  // :124-126 a shown word isn't tested again; an answered word isn't new to ask.
  it('New words with every word shown or answered opens the round', async () => {
    markShown(DAY, 'k4', store);
    markShown(DAY, 'k5', store);
    loaded = stateOf({ ...OPEN_DAY, answered: right(['k6', 'k7']) }, deckOf(8));
    expect((await start(0)).key).toBe('round-0');
  });

  // :122 the test comes before New words (and Keep going) rounds only.
  it('a Recognise row never tests', async () => {
    expect((await start(1)).key).toBe('round-1');
  });

  // :124-126 "so a reload after the intro doesn't test them again": storage that can't be read
  // can't keep that promise, so the round opens as before (the plan's Unsettled 3, recommended).
  it('opens the round when storage cannot be read', async () => {
    vi.stubGlobal('localStorage', undefined);
    expect((await start(0)).key).toBe('round-0');
  });

  // Plan Step 3: throughTest turns a round or extra mode into the test, and leaves the rest alone.
  it('throughTest: New words becomes the test; Recognise and other screens stay as they are', () => {
    const state = stateOf(OPEN_DAY, deckOf(8));
    expect(throughTest(state, { screen: 'round', index: 0 })).toEqual({
      screen: 'test',
      then: { screen: 'round', index: 0 },
    });
    const recognise = { screen: 'round', index: 1 } as const;
    expect(throughTest(state, recognise)).toBe(recognise);
    const stats = { screen: 'stats' } as const;
    expect(throughTest(state, stats)).toBe(stats);
  });

  // Plan Step 3: screenFor shows the test while its round exists, else the checklist.
  it('screenFor shows the test while its round exists, else Today', () => {
    const state = stateOf(OPEN_DAY, deckOf(8));
    expect(screenFor({ screen: 'test', then: { screen: 'round', index: 0 } }, state).name).toBe(
      'test',
    );
    expect(screenFor({ screen: 'test', then: { screen: 'extra', index: 0 } }, state)).toEqual({
      name: 'today',
      celebrate: false,
    });
  });
});

describe('Keep going goes through Test it first (plan Step 3, D3)', () => {
  // D3 (:260) "Keep going's new words are tested too". M16 16.2 plan Step 1: the tile is "Learn N
  // more words", found by its name (`.keep-going__tile-name`, plan "Size").
  it('"Learn N more words" lands in Test it first over the words it added', async () => {
    loaded = stateOf(DONE_DAY, deckOf(8));
    vi.mocked(addExtraRound).mockResolvedValue({
      ok: true,
      day: { ...DONE_DAY, extraRounds: [['k4', 'k5', 'k6', 'k7']] },
    });
    const name = (b: ButtonNode) => text(byClass(b, 'keep-going__tile-name')).trim();
    click((await settle()).screen, (b) => name(b) === 'Learn 4 more words');
    const landed = await settle();
    expect(landed.key).toBe('test');
    expect(testedKeys()).toEqual(['k4', 'k5', 'k6', 'k7']);
  });

  // D3 (:260); an earlier Keep going list whose words are all paused drops out of Keep going's
  // rounds (rounds.ts keepGoingRounds), so the row's index counts the rounds Today shows.
  it('a Keep going row tests its own words when an earlier list was emptied by a pause', async () => {
    const cards = [...deckOf(4), word('k8', 'Paused'), word('k9'), word('k10')];
    const day = { ...DONE_DAY, extraRounds: [['k8'], ['k9', 'k10']] };
    loaded = stateOf(day, cards, ['Paused']);
    expect((await startExtra(0)).key).toBe('test');
    expect(testedKeys()).toEqual(['k9', 'k10']);
    // After the test (k9 shown, then k10, the last, known), the same Keep going round opens.
    markShown(DAY, 'k9', store);
    lastWord({ ...day, answered: { ...day.answered, ...known(['k10']) } });
    const after = render();
    expect(after.key).toBe('extra-0');
    expect(roundAsks(after.screen)).toEqual(['k9']);
  });
});

describe('leaving Test it first (plan Step 3)', () => {
  // :123-124 "The Round then opens over the words still unanswered"; design :11 "Then (only for
  // words not known) intro + Matching pairs".
  it('after the last word the round opens over the words not known', async () => {
    await start(0);
    // The test's answers: k4–k6 missed or shown, then k7, the last, known.
    ['k4', 'k5', 'k6'].forEach((key) => markShown(DAY, key, store));
    lastWord({ ...OPEN_DAY, answered: known(['k7']) });
    const after = render();
    expect(after.key).toBe('round-0');
    expect(roundAsks(after.screen)).toEqual(['k4', 'k5', 'k6']);
  });

  // The same, with the last word shown rather than known (Show me: nothing saved, no day passed).
  it('after the last word shown the round opens over every word not known', async () => {
    await start(0);
    testScreen().onDay({ ...OPEN_DAY, answered: known(['k4']) });
    render();
    ['k5', 'k6', 'k7'].forEach((key) => markShown(DAY, key, store));
    lastWord();
    const after = render();
    expect(after.key).toBe('round-0');
    expect(roundAsks(after.screen)).toEqual(['k5', 'k6', 'k7']);
  });

  // Added after 15.2a's review (F1): storage that refuses writes (reads work) never holds the shown
  // words, so Today trusts the test's "finished" and opens the round instead of testing them again.
  it('writes refused: after the last word the round opens over the words not known', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    });
    await start(0);
    lastWord();
    const after = render();
    expect(after.key).toBe('round-0');
    expect(roundAsks(after.screen)).toEqual(['k4', 'k5', 'k6', 'k7']);
  });

  // design :11 (no round for known words) and "as now": finishing the round that completes the day
  // celebrates (README, Day complete).
  it('every word known: back to Today, celebrating the day it completes', async () => {
    const day: DayRecord = {
      ...{ day: DAY, reviews: ['k0'], newCards: ['k1', 'k2'] },
      answered: right(['k0']),
    };
    loaded = stateOf(day, deckOf(3));
    expect((await start(0)).key).toBe('test');
    const allKnown = { ...day, answered: { ...day.answered, ...known(['k1', 'k2']) } };
    loaded = stateOf(allKnown, deckOf(3));
    testScreen().onDay({ ...day, answered: { ...day.answered, ...known(['k1']) } });
    render();
    lastWord(allKnown);
    const back = await settle();
    expect([back.key, back.screen.props.celebrate]).toEqual(['today', true]);
  });

  // As now (README, Keep going): "leaving the round doesn't celebrate again".
  it('every word of a Keep going round known: back to Today without celebrating again', async () => {
    const day = { ...DONE_DAY, extraRounds: [['k4', 'k5']] };
    loaded = stateOf(day, deckOf(6));
    expect((await startExtra(0)).key).toBe('test');
    const allKnown = { ...day, answered: { ...day.answered, ...known(['k4', 'k5']) } };
    loaded = stateOf(allKnown, deckOf(6));
    testScreen().onDay({ ...day, answered: { ...day.answered, ...known(['k4']) } });
    render();
    lastWord(allKnown);
    const back = await settle();
    expect([back.key, back.screen.props.celebrate]).toEqual(['today', false]);
  });

  // Added after code review round 1 (F1): Stop is Stop, as in a round, even when the word it left
  // was the last to test (a miss keeps it as shown at Check, so none is left to test).
  it('Stop on the last word, after a miss: back to Today, not the round', async () => {
    await start(0);
    ['k4', 'k5', 'k6', 'k7'].forEach((key) => markShown(DAY, key, store));
    testScreen().onExit(false);
    expect((await settle()).key).toBe('today');
  });

  // Added after code review round 1 (F5): each answer changes Today's state, but "+N this week"
  // re-reads the log only for new cards or a new day, not for every answer.
  it('answers in the test do not re-read the week log', async () => {
    await start(0);
    const reads = vi.mocked(trackWeekMastered).mock.calls.length;
    testScreen().onDay({ ...OPEN_DAY, answered: known(['k4']) });
    render();
    testScreen().onDay({ ...OPEN_DAY, answered: known(['k4', 'k5']) });
    render();
    expect(trackWeekMastered).toHaveBeenCalledTimes(reads);
  });

  // :124-126 the Round's intro would show words the test hasn't reached without keeping them as
  // shown, so a reload would test a just-seen word: Stop mid-test goes back to Today. :126-127 "No
  // Undo": the answers given stay saved.
  it('Stop mid-test: back to Today, the answers kept', async () => {
    await start(0);
    testScreen().onDay({ ...OPEN_DAY, answered: known(['k4']) });
    render(); // k5 is up; k5–k7 not reached yet
    testScreen().onExit(false); // Stop
    const back = await settle();
    expect(back.key).toBe('today');
    expect(undoAnswer).not.toHaveBeenCalled();
  });
});
