import type { VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { deck, elements, keys, ready, shown } from './fixtures';
import { buttons, byClass, text } from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayScreen, TodayView } from './TodayScreen';

// Acceptance, plan steps 1–2 (ROUND_SIZE / KEEP_GOING_SIZE = 8; TodayScreen drops roundSize).
// request.md:25 "The 'Cards per round' setting goes." Plan Behaviour: "Today's rows: cut at a fixed
// 8 cards per round"; "Practise N weak words: up to KEEP_GOING_SIZE = 8 words ... no longer from the
// setting". M6 PR 6.1 made it about 10 a round and up to 10 words. Every test stores roundSize 12
// (the old maximum) to show it is ignored.
//
// No DOM: TodayScreen is called as a function under a stand-in for preact/hooks that keeps state
// and runs effects between renders (pattern from practice-today.acceptance.test.tsx).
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

const STORED = { newPerDay: 10, accentsMustMatch: false, sound: false, roundSize: 12 };
type Shown = VNode<Record<string, unknown>>;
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
  return { key: tree.props.name, screen: tree.props.children as Shown };
};
const settle = async () => {
  for (let n = 0; n < 3; n++) {
    render();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return render();
};
const lefts = async () =>
  elements(renderToString((await settle()).screen), 'round-row')
    // Level practice LP1b: levels with no round show grey rows (these cards have no schedule).
    .filter((row) => !row.includes('round-row--off'))
    .map(
      (row) => /\d+ cards/.exec(shown(row))?.[0], // M4: rows say "6 cards" before they start
    );

beforeEach(() => {
  hooks.slots = [];
  const raw = JSON.stringify(STORED);
  vi.stubGlobal('localStorage', { getItem: () => raw, setItem: () => {} });
  vi.stubGlobal('document', {
    visibilityState: 'visible',
    addEventListener() {},
    removeEventListener() {},
  });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
});
afterEach(() => {
  hooks.cleanups.splice(0).forEach((stop) => stop());
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('Today rows follow the levels whatever is stored (plan steps 1–2, M6)', () => {
  // M6: rows never follow the stored size of 12. M14 14.3a-2: a row per level, so 20 Recognise
  // reviews are a Recognise row and a Sort row (the words that swipe).
  it('20 reviews make a Recognise row of 15 and a Sort row of 5 (not 12 + 8)', async () => {
    loaded = ready(deck(20));
    expect(await lefts()).toEqual(['15 cards', '5 cards']);
  });

  it('30 new words make one New words row of 30 (not 12 + 12 + 6)', async () => {
    loaded = ready(deck(30), [], { newCards: keys(30) });
    expect(await lefts()).toEqual(['30 cards']);
  });
});

describe('Practise offers up to 10 weak words whatever is stored (plan step 2, M6)', () => {
  // A complete day (k0, k1 answered) over 12 reviewed words (k0 weakest), no new word left.
  const DAY = Date.UTC(2026, 2, 10);
  const reviewed = (c: StoredCard, i: number): StoredCard => ({
    ...c,
    schedule: {
      due: DAY,
      lastReview: DAY - 86_400_000,
      difficulty: 5,
      reps: 3,
      lapses: 0,
      stability: i + 1,
    },
  });
  const day = {
    ...{ day: '2026-03-10', reviews: ['k0', 'k1'], newCards: [] },
    answered: { k0: 'right' as const, k1: 'right' as const },
  };

  it('12 reviewed words: the button says "Practise 10 weak words" and the round has 10', async () => {
    loaded = { status: 'ready', day, cards: deck(12).map(reviewed), streak: 3 };
    const view = (await settle()).screen;
    // M16 16.2 plan "Size": the Practise tile found by its name (`.keep-going__tile-name`), not the
    // whole button text (the tile also holds its line and minutes)
    const name = (b: Parameters<typeof text>[0]) =>
      text(byClass(b, 'keep-going__tile-name')).trim();
    const practise = buttons(TodayView(view.props as never)).find((b) =>
      /^Practise \d+ weak words?$/.test(name(b)),
    );
    expect(name(practise)).toBe('Practise 10 weak words');
    practise!.props.onClick?.();
    const round = render();
    expect(round.key).toBe('practice');
    expect((round.screen.props.live as StoredCard[]).map((c) => c.key)).toEqual(keys(10));
  });
});
