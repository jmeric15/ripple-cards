import type { ComponentChildren, VNode } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Goal } from '../schedule/goal';
import { addNewToday } from '../today/todayActions';
import { buttons, classes, elements, text, type ElementNode } from '../today/testVnodes';
import { readSettings } from './settings';
import { SettingsScreen } from './SettingsScreen';

// Acceptance, plan.md step 3 (SettingsScreen({ onBack, addNew = addNewToday })).
// request.md:30 "raising 'New cards per day' in Settings adds the extra new words to today
// straight away (lowering it never removes any)". The alert text, its element and the hint text
// are from plan.md step 3. addNew is the injected seam; Date.now is the clock seam.
//
// 15.5b plan Step 3 (plan.md:74-79): the row becomes **Daily goal**, a Stepper over 10, 15 and 20
// minutes; "a longer goal calls addNew(next.dailyGoal, now); a shorter one doesn't (lowering keeps
// today's words). Every + is now a longer goal, so after a failed add, − then + retries". Goals and
// the old count's goal: plan gate answer 3 (request.md:49-51) "0–4 → 10 min, 5–10 → 15 min, 11+ →
// 20 min", kept on upgrade (15.5b plan.md:14-16). The hint's words are plan.md:75-76 (request.md is
// silent on them). The stored JSON's newPerDay followed 15.5b Step 1's save rule (plan.md:30-33).
//
// 15.8 (feat/own-pace plan v2 Step 5): this file is new-per-day-today.acceptance.test.tsx renamed
// (plan.md:92-93, the 15.5b-2 F3 fold-in: `git mv` to daily-goal-today.acceptance.test.tsx), and
// "saveSettings writes the settings only: no newPerDay (it goes from storage on the next save)"
// (plan.md:83; milestone plan :151 "The old `newPerDay` key is dropped here"), so the two saves at
// the end store no count. The old count is still read when it is alone (plan.md:84-86), so the
// upgrade cases are unchanged.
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
const LABEL = 'Daily goal'; // 15.5b plan.md:74 (was New cards per day)
// 15.5b plan.md:75-76 (was "Raising it adds new words to today straight away.")
const HINT =
  'Reviews come first; new words fill the time left. A longer goal adds new words to today straight away.';
// The other stored settings, as an older build or this one leaves them.
const REST = { accentsMustMatch: false, sound: false, autoAdvance: true, welcomed: true };
/** A store holding `stored` as the settings JSON, or nothing (a fresh install). */
const fakeStore = (stored?: Record<string, unknown>) => {
  const map = new Map(stored ? [[KEY, JSON.stringify(stored)]] : []);
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  };
};
const storedJson = () => JSON.parse(store.map.get(KEY) ?? 'null') as Record<string, unknown>;
const startWith = (stored?: Record<string, unknown>) => {
  store = fakeStore(stored);
  vi.stubGlobal('localStorage', store);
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
// 15.5b: the row holding the Stepper (role group), so taps don't hang on the row's label, which
// "the row names Daily goal" below pins (was found by the label New cards per day).
const row = (tree: ComponentChildren) =>
  elements(tree).find(
    (el) =>
      classes(el).includes('settings-row') &&
      elements(el.props.children).some((child) => child.props.role === 'group'),
  );
const shownGoal = (tree: ComponentChildren) =>
  text(elements(row(tree)).find((el) => el.type === 'output'))
    .replace(/\s+/g, ' ')
    .trim();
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
  startWith({ ...REST, dailyGoal: { minutes: 15 } }); // 15.5b: was New cards per day 10
  vi.spyOn(Date, 'now').mockReturnValue(T);
});
afterEach(() => {
  hooks.cleanups.splice(0).forEach((stop) => stop());
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Daily goal in Settings (plan step 3; 15.5b plan Step 3)', () => {
  // plan.md step 3 hint text, replacing "Applies when the next day's cards are set."
  // 15.5b plan Step 3: the row names Daily goal, with the goal hint (was New cards per day and
  // "Raising it adds new words to today straight away.")
  it('the row names Daily goal, and its hint says a longer goal adds new words to today', () => {
    const tree = render({ onBack: () => {}, addNew: vi.fn() });
    expect(text(row(tree))).toContain(LABEL);
    expect(text(row(tree)).replace(/\s+/g, ' ')).toContain(HINT);
    expect(text(tree)).not.toContain("Applies when the next day's cards are set.");
    expect(text(tree)).not.toContain('New cards per day');
  });

  // request.md:30 raising adds the extra new words to today straight away.
  // 15.5b plan.md:77, :81-82 "+ from 15 calls addNew({minutes: 20}, now) and saves dailyGoal"
  // (was + from New cards per day 10, saving 11)
  it('+ from 15 minutes calls addNew once with the 20-minute goal and the time, and saves it', () => {
    const addNew = vi.fn<AddNew>(async () => ({ ok: true }));
    tap(render({ onBack: () => {}, addNew }), 'Increase');
    expect(addNew.mock.calls).toEqual([[{ minutes: 20 }, T]]);
    expect(readSettings(store).dailyGoal).toEqual({ minutes: 20 });
  });

  // request.md:30 "(lowering it never removes any)": − doesn't touch today.
  // 15.5b plan.md:77-78 "a shorter one doesn't (lowering keeps today's words)" (was 10 → 9)
  it('− from 15 minutes saves 10 and does not call addNew', () => {
    const addNew = vi.fn<AddNew>(async () => ({ ok: true }));
    tap(render({ onBack: () => {}, addNew }), 'Decrease');
    expect(addNew).not.toHaveBeenCalled();
    expect(readSettings(store).dailyGoal).toEqual({ minutes: 10 });
  });

  // 15.5a: only a raise into a longer goal reaches today; lowering out of one never does.
  // 15.5b: from the 20-minute goal (was New cards per day 11 → 10)
  it('− from 20 minutes saves 15 and does not call addNew', () => {
    startWith({ ...REST, dailyGoal: { minutes: 20 } });
    const addNew = vi.fn<AddNew>(async () => ({ ok: true }));
    tap(render({ onBack: () => {}, addNew }), 'Decrease');
    expect(addNew).not.toHaveBeenCalled();
    expect(readSettings(store).dailyGoal).toEqual({ minutes: 15 });
  });

  // 15.5b plan.md:78 "Every + is now a longer goal" (was "+ twice from 10 calls addNew once: 11 →
  // 12 keeps the 20-minute goal"; no + keeps the goal now). plan.md:82 "+ from 10 calls with 15".
  it('+ twice from 10 minutes calls addNew with 15 then 20 minutes, and saves 20', () => {
    startWith({ ...REST, dailyGoal: { minutes: 10 } });
    const addNew = vi.fn<AddNew>(async () => ({ ok: true }));
    tap(render({ onBack: () => {}, addNew }), 'Increase');
    tap(render({ onBack: () => {}, addNew }), 'Increase');
    expect(addNew.mock.calls).toEqual([
      [{ minutes: 15 }, T],
      [{ minutes: 20 }, T],
    ]);
    expect(readSettings(store).dailyGoal).toEqual({ minutes: 20 });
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

// Acceptance, 15.5b plan Step 3
describe('Daily goal in Settings: upgrade, ends, retry and the saved old count (15.5b plan Step 3)', () => {
  // Acceptance, 15.5b plan Step 3: request.md:49-51 "0–4 → 10 min, 5–10 → 15 min, 11+ → 20 min";
  // 15.5b plan.md:14-15 "Someone who set New cards per day keeps the goal it already gives";
  // plan.md:80-81 the row shows "15 min" (design :43 "(default 15)" for a fresh install)
  // IL2 (intensity ladder): the row shows the level's name first, "Regular 15 min" (was "15 min")
  it.each([
    ['an old count of 0', 'Light 10 min', { newPerDay: 0 }],
    ['an old count of 4', 'Light 10 min', { newPerDay: 4 }],
    ['an old count of 5', 'Regular 15 min', { newPerDay: 5 }],
    ['an old count of 7', 'Regular 15 min', { newPerDay: 7 }],
    ['an old count of 10', 'Regular 15 min', { newPerDay: 10 }],
    ['an old count of 11', 'Keen 20 min', { newPerDay: 11 }],
    ['an old count of 50', 'Keen 20 min', { newPerDay: 50 }],
    ['a fresh install', 'Regular 15 min', undefined],
  ])('after updating, %s shows "%s"', (_, shown, stored) => {
    startWith(stored && { ...REST, ...stored });
    expect(shownGoal(render({ onBack: () => {}, addNew: vi.fn() }))).toBe(shown);
  });

  // Acceptance, 15.5b plan Step 3: plan.md:83 "+ at 20 does nothing" (no addNew, nothing saved)
  // IL2: the last level is Hardcore, 45 minutes (+ at 20 now steps to 30)
  it('+ at 45 minutes calls nothing and saves nothing', () => {
    const before = { ...REST, dailyGoal: { minutes: 45 }, newPerDay: 11 };
    startWith(before);
    const addNew = vi.fn<AddNew>(async () => ({ ok: true }));
    tap(render({ onBack: () => {}, addNew }), 'Increase');
    expect(addNew).not.toHaveBeenCalled();
    expect(storedJson()).toEqual(before);
    expect(shownGoal(render({ onBack: () => {}, addNew }))).toBe('Hardcore 45 min');
  });

  // Acceptance, 15.5b plan Step 3: plan.md:77-78 "after a failed add, − then + retries"; the alert
  // goes once the retry succeeds (plan.md step 3 "a successful add shows no alert"). The old count 7
  // is the 15-minute goal (request.md:49-51).
  it('after a failed add, − then + calls addNew again, and a success clears the alert', async () => {
    startWith({ ...REST, dailyGoal: { minutes: 15 }, newPerDay: 7 });
    const message = "Couldn't add new words to today: disk full";
    const addNew = vi
      .fn<AddNew>()
      .mockResolvedValueOnce({ ok: false, message })
      .mockResolvedValue({ ok: true });
    tap(render({ onBack: () => {}, addNew }), 'Increase');
    await tick();
    expect(alerts(render({ onBack: () => {}, addNew })).map((el) => text(el).trim())).toEqual([
      message,
    ]);
    tap(render({ onBack: () => {}, addNew }), 'Decrease');
    tap(render({ onBack: () => {}, addNew }), 'Increase');
    await tick();
    expect(addNew.mock.calls).toEqual([
      [{ minutes: 20 }, T],
      [{ minutes: 20 }, T],
    ]);
    expect(alerts(render({ onBack: () => {}, addNew }))).toEqual([]);
  });

  // Acceptance, 15.5b plan Step 3: one Settings-screen save (15.5b plan.md:45-46 "one
  // Settings-screen save in new-per-day-today stands for the rest"): an old 7 is the 15-minute goal
  // (request.md:49-51), so + gives 20 minutes.
  // 15.8 changed (plan v2 Step 5, plan.md:83): the save stores dailyGoal 20 minutes and no count
  // (was: with the count 11, the 20-minute goal's, for an older build).
  it('+ from an old count of 7 stores dailyGoal 20 minutes and no count', () => {
    startWith({ ...REST, newPerDay: 7 });
    tap(
      render({ onBack: () => {}, addNew: vi.fn<AddNew>(async () => ({ ok: true })) }),
      'Increase',
    );
    expect(storedJson()).toEqual({
      ...REST,
      pausedDecks: [],
      reverseDecks: [],
      appBadge: false, // M17 17.1
      dailyGoal: { minutes: 20 },
    });
  });

  // Acceptance, 15.5b plan Step 3: a save that keeps the goal, here turning on Accents must match
  // over an old 7 (the 15-minute goal, request.md:49-51).
  // 15.8 changed (plan v2 Step 5, plan.md:83-86 "it goes from storage on the next save … the next
  // save writes dailyGoal"): it stores dailyGoal 15 minutes and drops the 7 (was: kept the 7).
  it('turning on Accents must match over an old count of 7 stores dailyGoal 15 minutes and drops the 7', () => {
    startWith({ ...REST, newPerDay: 7 });
    const accents = buttons(render({ onBack: () => {}, addNew: vi.fn() })).find(
      (b) => (b.props as Record<string, unknown>)['aria-labelledby'] === 'accents-label',
    );
    accents?.props.onClick?.();
    expect(storedJson()).toEqual({
      ...REST,
      accentsMustMatch: true,
      pausedDecks: [],
      reverseDecks: [],
      appBadge: false, // M17 17.1
      dailyGoal: { minutes: 15 },
    });
  });
});
