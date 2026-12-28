import type { VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Goal } from '../schedule/goal';
import type { Schedule } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { elements, props, shown } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayScreen, TodayView } from './TodayScreen';

// Acceptance, 15.5a plan.md Step 3 (:83-88): Today's Tomorrow count follows the goal, and the "New
// cards per day is 0" note goes. plan.md:17-19 "Every place the cap is worked out follows the goal:
// … Tomorrow's count. Today's 'New cards per day is 0' note goes (no goal has none)"; plan.md:84
// TodayScreen's goal is goalFromNewPerDay(readSettings().newPerDay). Plan gate answer 3
// (request.md:49-51) "0–4 → 10 min, 5–10 → 15 min, 11+ → 20 min (a stored 0 starts getting new
// words)". Design :48 "5 at a time …, at most 10 a day".
//
// Worked by hand: tomorrow holds 100 choice reviews (8 s each, plan.md:42-44) = 800 s, and 12
// unseen words. 10 min (600 s) → no new words: 100 cards; 15 min → 100 s left, one batch of 5: 105;
// 20 min → 400 s left, at most 10: 110.
//
// No DOM for TodayScreen: it is called as a function under a stand-in for preact/hooks that keeps
// state and runs effects between renders (pattern from no-round-size-today.acceptance.test.tsx).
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
let loaded: TodayState;
vi.mock('./todayActions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./todayActions')>()),
  loadToday: vi.fn(async () => loaded),
  addExtraRound: vi.fn(),
  recordAnswer: vi.fn(),
}));
vi.mock('../design/haptics', () => ({ celebrateHaptic: vi.fn() }));

const DAY_MS = 86_400_000;
const MAR = (d: number, h = 0) => Date.UTC(2026, 2, d, h);
const pad = (i: number, width = 3) => String(i).padStart(width, '0');
const word = (key: string, createdAt: number, schedule?: Schedule): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt },
  ...(schedule && { schedule }),
});
// A one-day interval: a Recognise review, which plays multiple choice (plan.md:34-36).
const choiceSchedule = (due: number): Schedule => ({
  ...{ due, lastReview: due - DAY_MS },
  ...{ stability: 1, difficulty: 5, reps: 1, lapses: 0 },
});
// Today's one review t0 is answered (next due in 10 days), so the day is complete; 100 reviews fall
// due tomorrow; 12 words were never answered.
const CARDS: StoredCard[] = [
  word('t0', 1, choiceSchedule(MAR(20, 8))),
  ...Array.from({ length: 100 }, (_, i) => word(`r${pad(i)}`, 1, choiceSchedule(MAR(11, 8)))),
  ...Array.from({ length: 12 }, (_, i) => word(`n${pad(i, 2)}`, 10 + i)),
];
const DONE: DayRecord = {
  ...{ day: '2026-03-10', reviews: ['t0'], newCards: [], games: { t0: 'choice' } },
  answered: { t0: 'right' },
};
const COMPLETE: TodayState = { status: 'ready', day: DONE, cards: CARDS, streak: 1 };
// LT1: tomorrow's count is the line under Day complete (no word met here, so it reads alone).
const tomorrow = (markup: string) => elements(markup, 'today-complete__note').map(shown);

beforeEach(() => {
  vi.stubEnv('TZ', 'UTC');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(MAR(10, 12));
});
afterEach(() => {
  hooks.cleanups.splice(0).forEach((stop) => stop());
  vi.clearAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Tomorrow's count follows the goal (plan Step 3)", () => {
  // plan.md:84 "a goal prop for Tomorrow"; counts worked out above
  it.each<[Goal['minutes'], string]>([
    [10, 'About 100 cards'],
    [15, 'About 105 cards'],
    [20, 'About 110 cards'],
  ])('a %i-minute goal: "%s"', (minutes, line) => {
    const markup = renderToString(<TodayView {...props(COMPLETE)} goal={{ minutes }} />);
    expect(tomorrow(markup)).toEqual([`${line} tomorrow`]);
  });
});

describe('the "New cards per day is 0" note goes (plan Step 3)', () => {
  // plan.md:85 "nothingDueNote loses its 0 case and the 'New cards per day is 0…' texts";
  // request.md:49-51 a saved 0 is a 10-minute goal and gets new words, so a waiting word joins
  // tomorrow's queue. Both props are passed as TodayScreen would for a saved 0, before and after.
  it('a nothing-due day with a word waiting says new cards join tomorrow, whatever New cards per day says', () => {
    const empty: DayRecord = { day: '2026-03-10', reviews: [], newCards: [], answered: {} };
    const cards = [word('a', 1), word('b', 1, choiceSchedule(MAR(15, 8)))];
    const state: TodayState = { status: 'ready', day: empty, cards, streak: 0 };
    const view = { ...props(state), newPerDay: 0, goal: { minutes: 10 } as const };
    const text = shown(renderToString(<TodayView {...view} />));
    expect(text).toContain('Nothing due today');
    expect(text).toContain("New cards join tomorrow's queue.");
    expect(text).not.toContain('New cards per day is 0');
  });
});

describe('Today reads the goal from the saved New cards per day, by band (plan Step 3)', () => {
  const render = () => {
    hooks.i = 0;
    hooks.owned = true;
    let tree: VNode<Record<string, unknown>>;
    try {
      tree = (TodayScreen as () => VNode<Record<string, unknown>>)();
    } finally {
      hooks.owned = false;
    }
    hooks.effects.splice(0).forEach((run) => run());
    return tree.props.children as VNode;
  };
  const settle = async () => {
    for (let n = 0; n < 3; n++) {
      render();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    return render();
  };
  beforeEach(() => {
    hooks.slots = [];
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener() {},
      removeEventListener() {},
    });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
  });

  // plan.md:84 goalFromNewPerDay(readSettings().newPerDay); request.md:49-51 7 → 15 min, 11 → 20 min
  it.each([
    [7, 'About 105 cards'],
    [11, 'About 110 cards'],
  ])('a saved %i: Tomorrow says "%s"', async (newPerDay, line) => {
    const raw = JSON.stringify({
      newPerDay,
      accentsMustMatch: false,
      sound: false,
      welcomed: true,
    });
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => (key === 'ripple.settings' ? raw : null),
      setItem: () => {},
    });
    loaded = COMPLETE;
    expect(tomorrow(renderToString(await settle()))).toEqual([`${line} tomorrow`]);
  });

  // 15.7 plan v2 Step 4 fold-in (handoff-15.5b, 15.5b-2 Step 2): new here; tests merged code, so
  // a regression test that passes on arrival.
  // Acceptance, 15.5b plan Step 2: plan.md:61-63 "a stored dailyGoal drives … Today's Tomorrow count
  // over the old key". Counts worked out at the top (100 / 105 / 110); each old count gives another
  // (request.md:49-51: 0 → 10 min → 100 cards, 11 → 20 min → 110 cards).
  it.each<[Goal['minutes'], number, string]>([
    [20, 0, 'About 110 cards'],
    [10, 11, 'About 100 cards'],
    [15, 0, 'About 105 cards'],
  ])(
    'a stored %i-minute goal over an old count of %i: Tomorrow says "%s"',
    async (minutes, newPerDay, line) => {
      const raw = JSON.stringify({
        dailyGoal: { minutes },
        newPerDay,
        accentsMustMatch: false,
        sound: false,
        welcomed: true,
      });
      vi.stubGlobal('localStorage', {
        getItem: (key: string) => (key === 'ripple.settings' ? raw : null),
        setItem: () => {},
      });
      loaded = COMPLETE;
      expect(tomorrow(renderToString(await settle()))).toEqual([`${line} tomorrow`]);
    },
  );
});
