import type { ComponentChildren, VNode } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addNewToday } from '../today/todayActions';
import { buttons, classes, elements, text, type ElementNode } from '../today/testVnodes';
import { DEFAULT_SETTINGS, readSettings, type Settings } from './settings';
import { SettingsScreen } from './SettingsScreen';

// Acceptance, plan.md step 3 (SettingsScreen({ onBack, addNew = addNewToday })).
// request.md:30 "raising 'New cards per day' in Settings adds the extra new words to today
// straight away (lowering it never removes any)". The alert text, its element and the hint text
// are from plan.md step 3. addNew is the injected seam; Date.now is the clock seam.
//
// No DOM: SettingsScreen is called as a function under a stand-in for preact/hooks that keeps its
// state and runs its effects between renders (as in keep-going-today.acceptance.test.tsx).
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
const HINT = 'Raising it adds new words to today straight away.'; // plan.md step 3
const fakeStore = (settings: Settings) => {
  const map = new Map([[KEY, JSON.stringify(settings)]]);
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
};

type AddNew = (
  newPerDay: number,
  now: number,
) => Promise<{ ok: true } | { ok: false; message: string }>;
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
const row = (tree: ComponentChildren) =>
  elements(tree).find((el) => classes(el).includes('settings-row') && text(el).includes(LABEL));
const tap = (tree: ComponentChildren, label: 'Increase' | 'Decrease') => {
  const button = buttons(row(tree)).find(
    (b) => (b.props as Record<string, unknown>)['aria-label'] === label,
  );
  if (!button) throw new Error(`no ${label} button`);
  button.props.onClick?.();
};
const alerts = (tree: ComponentChildren): ElementNode[] =>
  elements(tree).filter((el) => classes(el).includes('inline-alert'));
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

let store: ReturnType<typeof fakeStore>;
beforeEach(() => {
  hooks.slots = [];
  store = fakeStore({ ...DEFAULT_SETTINGS, newPerDay: 10 });
  vi.stubGlobal('localStorage', store);
  vi.spyOn(Date, 'now').mockReturnValue(T);
});
afterEach(() => {
  hooks.cleanups.splice(0).forEach((stop) => stop());
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('New cards per day in Settings (plan step 3)', () => {
  // plan.md step 3 hint text, replacing "Applies when the next day's cards are set."
  it('the row hint says a raise adds new words to today', () => {
    const tree = render({ onBack: () => {}, addNew: vi.fn() });
    expect(text(row(tree))).toContain(HINT);
    expect(text(tree)).not.toContain("Applies when the next day's cards are set.");
  });

  // request.md:30 raising adds the extra new words to today straight away: + from 10 calls
  // addNew(11, now) and still saves the setting.
  // 15.5a: addNew takes the goal 11 maps to (20 minutes).
  it('+ from 10 calls addNew once with the 20-minute goal and the time, and saves 11', () => {
    const addNew = vi.fn<AddNew>(async () => ({ ok: true }));
    tap(render({ onBack: () => {}, addNew }), 'Increase');
    expect(addNew.mock.calls).toEqual([[{ minutes: 20 }, T]]);
    expect(readSettings(store).newPerDay).toBe(11);
  });

  // request.md:30 "(lowering it never removes any)": − doesn't touch today.
  it('− from 10 saves 9 and does not call addNew', () => {
    const addNew = vi.fn<AddNew>(async () => ({ ok: true }));
    tap(render({ onBack: () => {}, addNew }), 'Decrease');
    expect(addNew).not.toHaveBeenCalled();
    expect(readSettings(store).newPerDay).toBe(9);
  });

  // 15.5a: only a raise into a longer goal reaches today; lowering out of one never does.
  it('− from 11 saves 10 and does not call addNew', () => {
    store = fakeStore({ ...DEFAULT_SETTINGS, newPerDay: 11 });
    vi.stubGlobal('localStorage', store);
    const addNew = vi.fn<AddNew>(async () => ({ ok: true }));
    tap(render({ onBack: () => {}, addNew }), 'Decrease');
    expect(addNew).not.toHaveBeenCalled();
    expect(readSettings(store).newPerDay).toBe(10);
  });

  it('+ twice from 10 calls addNew once: 11 → 12 keeps the 20-minute goal', () => {
    const addNew = vi.fn<AddNew>(async () => ({ ok: true }));
    tap(render({ onBack: () => {}, addNew }), 'Increase');
    tap(render({ onBack: () => {}, addNew }), 'Increase');
    expect(addNew.mock.calls).toEqual([[{ minutes: 20 }, T]]);
    expect(readSettings(store).newPerDay).toBe(12);
  });

  // plan.md step 3: the default addNew is addNewToday.
  it('without an injected addNew, + calls addNewToday with the 20-minute goal', () => {
    tap(render({ onBack: () => {} }), 'Increase');
    expect(vi.mocked(addNewToday).mock.calls).toEqual([[{ minutes: 20 }, T]]);
  });

  // plan.md step 3: Back doesn't wait for addNew.
  it('Back calls onBack at once while addNew is still pending', () => {
    const onBack = vi.fn();
    const addNew = vi.fn<AddNew>(() => new Promise(() => {}));
    const tree = render({ onBack, addNew });
    tap(tree, 'Increase');
    const back = buttons(render({ onBack, addNew })).find((b) => text(b).includes('Back'));
    back?.props.onClick?.();
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  // plan.md step 3: a failure shows p.inline-alert[role=alert] with the message. addNewToday's
  // message already says what failed (describeError), so Settings shows it as given.
  it('a failed add shows the alert "Couldn\'t add new words to today: disk full"', async () => {
    const message = "Couldn't add new words to today: disk full";
    const addNew = vi.fn<AddNew>(async () => ({ ok: false, message }));
    tap(render({ onBack: () => {}, addNew }), 'Increase');
    await tick();
    const shown = alerts(render({ onBack: () => {}, addNew }));
    expect(shown.map((el) => [el.type, el.props.role, text(el).trim()])).toEqual([
      ['p', 'alert', "Couldn't add new words to today: disk full"],
    ]);
  });

  // plan.md step 3: a successful add shows no alert.
  it('a successful add shows no alert', async () => {
    const addNew = vi.fn<AddNew>(async () => ({ ok: true }));
    tap(render({ onBack: () => {}, addNew }), 'Increase');
    await tick();
    expect(alerts(render({ onBack: () => {}, addNew }))).toEqual([]);
  });
});
