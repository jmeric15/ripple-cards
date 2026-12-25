import type { ComponentChildren, VNode } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Goal } from '../schedule/goal';
import { addNewToday } from '../today/todayActions';
import { buttons, classes, elements, text } from '../today/testVnodes';
import { DEFAULT_SETTINGS, readSettings, type Settings } from './settings';
import { SettingsScreen } from './SettingsScreen';

// Acceptance, 15.5a plan.md Step 4 (:90-94): "SettingsScreen calls addNew(goalFromNewPerDay(
// next.newPerDay)) only when the band rises (10 → 11 calls it with 20 min; 5 → 6 doesn't); the
// stepper still edits New cards per day until 15.5b." Bands from plan gate answer 3 (request.md
// :49-51): "0–4 → 10 min, 5–10 → 15 min, 11+ → 20 min". addNew is the injected seam; Date.now is
// the clock seam.
//
// No DOM: SettingsScreen is called as a function under a stand-in for preact/hooks that keeps its
// state and runs its effects between renders (as in new-per-day-today.acceptance.test.tsx).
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
// Only to pin the default: every other test injects addNew.
vi.mock('../today/todayActions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../today/todayActions')>()),
  addNewToday: vi.fn(async () => ({ ok: true })),
}));

const KEY = 'ripple.settings';
const T = Date.UTC(2026, 2, 10, 3);
const LABEL = 'New cards per day';
const fakeStore = (settings: Settings) => {
  const map = new Map([[KEY, JSON.stringify(settings)]]);
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
};

type AddNew = (goal: Goal, now: number) => Promise<{ ok: true } | { ok: false; message: string }>;
type Props = { onBack: () => void; addNew?: AddNew };
const render = (props: Props) => {
  hooks.i = 0;
  hooks.owned = true;
  let tree: ComponentChildren;
  try {
    tree = (SettingsScreen as (p: Props) => VNode)(props);
  } finally {
    hooks.owned = false;
  }
  hooks.effects.splice(0).forEach((run) => run());
  return tree;
};
const increase = (tree: ComponentChildren) => {
  const row = elements(tree).find(
    (el) => classes(el).includes('settings-row') && text(el).includes(LABEL),
  );
  const button = buttons(row).find(
    (b) => (b.props as Record<string, unknown>)['aria-label'] === 'Increase',
  );
  if (!button) throw new Error('no Increase button');
  button.props.onClick?.();
};

let store: ReturnType<typeof fakeStore>;
const start = (newPerDay: number) => {
  store = fakeStore({ ...DEFAULT_SETTINGS, newPerDay });
  vi.stubGlobal('localStorage', store);
};
beforeEach(() => {
  hooks.slots = [];
  vi.spyOn(Date, 'now').mockReturnValue(T);
});
afterEach(() => {
  hooks.cleanups.splice(0).forEach((stop) => stop());
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('raising New cards per day adds words only when its goal band rises (plan Step 4)', () => {
  // plan.md:91-92 "only when the band rises (10 → 11 calls it with 20 min; 5 → 6 doesn't)";
  // request.md:49-51 4 → 5 is 10 → 15 min, 0 → 1 stays at 10 min. Each tap still saves the count.
  it.each<[number, [Goal, number][]]>([
    [10, [[{ minutes: 20 }, T]]],
    [4, [[{ minutes: 15 }, T]]],
    [5, []],
    [0, []],
  ])('+ from %i: addNew called with %j, and the new count saved', (from, calls) => {
    start(from);
    const addNew = vi.fn<AddNew>(async () => ({ ok: true }));
    increase(render({ onBack: () => {}, addNew }));
    expect(addNew.mock.calls).toEqual(calls);
    expect(readSettings(store).newPerDay).toBe(from + 1);
  });

  // plan.md:91 the default addNew (addNewToday) gets the goal, not the count
  it('without an injected addNew, + from 10 calls addNewToday with the 20-minute goal', () => {
    start(10);
    increase(render({ onBack: () => {} }));
    expect(vi.mocked(addNewToday).mock.calls).toEqual([[{ minutes: 20 }, T]]);
  });
});
