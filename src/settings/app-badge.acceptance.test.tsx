import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import type { ComponentChildren, VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BadgeSupport } from '../pwa/badge';
import { getDb } from '../storage/connection';
import type { DayRecord, StoredCard } from '../storage/db';
import { shown } from '../today/fixtures';
import { buttons, byClass, elements, text, type ElementNode } from '../today/testVnodes';
import type { TodayState } from '../today/todayActions';
import { TodayScreen, TodayView } from '../today/TodayScreen';
import { DEFAULT_SETTINGS, readSettings, saveSettings } from './settings';
import { SettingsScreen } from './SettingsScreen';

// Acceptance, 17.1 plan v3 Step 4 (Settings.appBadge), Step 5 (the Settings row) and Step 6 (the
// badge when Today shows); lands with Steps 4–6. request.md:73-75 (gate answer 3) "The badge needs
// iPhone's 'Allow notifications' prompt, though Ripple never sends any … build it, off until switched
// on"; :69-72 (answer 2) the number is today's cards left, as Today shows, and once today is done "it
// clears" (17.2's reminder is the nudge, ripple-m17-20-plan.md:480-485). Field: plan.md:67-69. Row
// states, words and taps: plan.md:70-85 (row name: ripple-m17-20-plan.md:148). Effect: plan.md:86-91.
// Tests :126-134. SettingsView's new props aren't named in the plan, so its states are reached through
// SettingsScreen's `badge` prop and handlers. No DOM: the screens are called as functions under a
// stand-in for preact/hooks that keeps state and runs effects (as daily-goal-today.acceptance does),
// over fake-indexeddb. Stubbed seams only: the badge API, Notification, localStorage, document.
const hooks = vi.hoisted(() => ({
  ...{ slots: [] as { v: unknown }[], i: 0, owned: false },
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

const KEY = 'ripple.settings';
const NOW = Date.UTC(2026, 2, 10, 12); // today is 2026-03-10 (TZ=UTC)
const NAME = 'Count on the app icon';
const TAB_HINT = 'Works in the Home Screen app.';
const APP_HINT = "Today's cards left, on Ripple's icon. It changes while Ripple is open.";
const REASON =
  "iPhone will ask to allow notifications. That's what lets Ripple show a number. Ripple never sends any.";
const DENIED =
  'Notifications are off for Ripple: turn them on in Settings → Notifications → Ripple.';
// The other stored settings; Russian is paused.
const REST = {
  dailyGoal: { minutes: 15 },
  accentsMustMatch: true,
  welcomed: true,
  pausedDecks: ['Russian'],
};

// Today: five reviews, id:e in the paused deck, id:a answered: "3 cards left".
const card = (key: string, deck?: string): StoredCard => ({
  ...{ key, front: `front ${key}`, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  ...(deck && { deck }),
  schedule: {
    due: NOW,
    lastReview: NOW - 3 * 86_400_000,
    stability: 3,
    difficulty: 5,
    reps: 2,
    lapses: 0,
  },
});
const CARDS = [card('id:a'), card('id:b'), card('id:c'), card('id:d'), card('id:e', 'Russian')];
const dayWith = (answered: string[]): DayRecord => ({
  ...{ day: '2026-03-10', reviews: CARDS.map((c) => c.key), newCards: [], stepsAtStart: 0 },
  games: Object.fromEntries(CARDS.map((c) => [c.key, 'choice' as const])),
  answered: Object.fromEntries(answered.map((k) => [k, 'right' as const])),
});
const seed = async (day: DayRecord) => {
  const db = await getDb();
  for (const c of CARDS) await db.put('cards', c);
  await db.put('days', day);
};

let store = new Map<string, string>();
const startWith = (stored: Record<string, unknown>) => {
  store = new Map([[KEY, JSON.stringify(stored)]]);
};
const saved = () => readSettings({ getItem: (k) => store.get(k) ?? null, setItem: () => {} });
let calls: string[] = []; // every badge call in order: "set 3", "clear"
/** window.Notification at `permission`; requestPermission answers `answer` and keeps it, as iOS does. */
const notifications = (permission: string, answer = permission) => {
  const fake = { permission, requestPermission: vi.fn(async () => (fake.permission = answer)) };
  vi.stubGlobal('Notification', fake);
  vi.stubGlobal('window', { Notification: fake });
  return fake;
};
let onVisible: (() => void) | undefined;
const flush = async () => {
  for (let n = 0; n < 5; n += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};
const run = <T,>(component: () => T): T => {
  Object.assign(hooks, { i: 0, owned: true });
  try {
    return component();
  } finally {
    hooks.owned = false;
    hooks.effects.splice(0).forEach((effect) => effect());
  }
};

// --- Settings --------------------------------------------------------------------------------------
type Props = { onBack: () => void; badge?: BadgeSupport };
const settingsScreen = (badge?: BadgeSupport) =>
  run(() => (SettingsScreen as (p: Props) => VNode)({ onBack: () => {}, ...(badge && { badge }) }));
const app = () => settingsScreen('app');
const flat = (node: ComponentChildren) => text(node).replace(/\s+/g, ' ').trim();
const rowNames = (tree: ComponentChildren) => byClass(tree, 'settings-row').map(flat);
const badgeRow = (tree: ComponentChildren) =>
  byClass(tree, 'settings-row').find((row) => flat(row).includes(NAME));
const switchIn = (row?: ElementNode) =>
  row && elements(row).find((el) => el.props.role === 'switch');
const isOn = (tree: ComponentChildren) => switchIn(badgeRow(tree))?.props['aria-checked'];
const tap = (tree: ComponentChildren, label?: string) => {
  const found = label ? buttons(tree).find((b) => flat(b) === label) : switchIn(badgeRow(tree));
  if (!found) throw new Error(`no ${label ?? 'badge switch'}`);
  (found.props.onClick as () => void)();
};

// --- Today -----------------------------------------------------------------------------------------
type Shown = VNode<Record<string, unknown>>;
const todayScreen = () => run(() => (TodayScreen as () => Shown)()).props.children as Shown;
/** Renders until Today shows a loaded day, then again so effects keyed on it run. */
const openToday = async () => {
  for (let n = 0; n < 200; n += 1) {
    if ((todayScreen().props.state as TodayState | undefined)?.status === 'ready') {
      todayScreen();
      await flush();
      return todayScreen();
    }
    await flush();
  }
  throw new Error('Today never loaded');
};
const todayLine = (screen: Shown) =>
  shown(
    renderToString(<TodayView {...(screen.props as unknown as Parameters<typeof TodayView>[0])} />),
  ).match(/\d+ cards? (left|done)/)?.[0];

beforeEach(() => {
  hooks.slots = [];
  vi.stubEnv('TZ', 'UTC');
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.stubGlobal('indexedDB', new IDBFactory());
  startWith(REST);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  });
  calls = [];
  vi.stubGlobal('navigator', {
    setAppBadge: vi.fn(async (n: number) => void calls.push(`set ${n}`)),
    clearAppBadge: vi.fn(async () => void calls.push('clear')),
  });
  onVisible = undefined;
  vi.stubGlobal('document', {
    ...{ visibilityState: 'visible', querySelector: () => null, removeEventListener() {} },
    addEventListener: (type: string, listener: () => void) => {
      if (type === 'visibilitychange') onVisible = listener;
    },
  });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
});
afterEach(async () => {
  hooks.cleanups.splice(0).forEach((stop) => stop());
  await flush();
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('Settings.appBadge (plan Step 4)', () => {
  // request.md:73-75 "off until switched on"; plan.md:67 "default false, read like sound"; Tests
  // :126 "missing or not a boolean → false; true round-trips"
  it.each([undefined, 'true', 1, null])('reads a stored appBadge of %j as off', (appBadge) => {
    startWith({ ...REST, appBadge });
    expect(DEFAULT_SETTINGS.appBadge).toBe(false);
    expect(saved()).toMatchObject({ ...REST, appBadge: false });
  });

  it('reads back a saved appBadge of true', () => {
    saveSettings({ ...DEFAULT_SETTINGS, appBadge: true });
    expect(saved()).toEqual({ ...DEFAULT_SETTINGS, appBadge: true });
  });
});

describe('the Count on the app icon row (plan Step 5)', () => {
  // plan.md:73 "'none': no row"; :71 "badge?: BadgeSupport (default badgeSupport())", and Node has
  // no window (plan.md:30, Step 2 → 'none')
  it.each<[string, BadgeSupport | undefined]>([
    ["'none'", 'none'],
    ['the default where there is no window', undefined],
  ])('shows no row for %s', (_, badge) => {
    expect(flat(settingsScreen(badge))).not.toContain(NAME);
  });

  // plan.md:74 "'tab': … the hint 'Works in the Home Screen app.' and no switch"; :70 the row comes
  // "after Move on after a right answer"
  it("in a Safari tab ('tab'): the Home Screen hint, no switch, after Move on", () => {
    const tree = settingsScreen('tab');
    expect(flat(badgeRow(tree))).toContain(TAB_HINT);
    expect(switchIn(badgeRow(tree))).toBeUndefined();
    const names = rowNames(tree);
    expect(
      names[names.findIndex((n) => n.startsWith('Move on after a right answer')) + 1],
    ).toContain(NAME);
  });

  // plan.md:75 "'app': a Switch; hint …"; off until switched on (request.md:73-75)
  it("in the installed app ('app'): the hint and a switch, off until saved on", () => {
    expect(flat(badgeRow(app()))).toContain(APP_HINT);
    expect(isOn(app())).toBe(false);
    startWith({ ...REST, appBadge: true });
    hooks.slots = [];
    expect(isOn(app())).toBe(true);
  });
});

describe('turning the badge on and off (plan Step 5)', () => {
  // plan.md:77-80 "'ask' → under the row: [the reason] with Continue and Not now (iOS asks only
  // once, so the reason comes first)"; Tests :129 "asking, nothing saved"
  it('not yet asked: explains first, with Continue and Not now; nothing saved, iPhone not asked', () => {
    const notification = notifications('default', 'granted');
    tap(app());
    const tree = app();
    expect(flat(tree)).toContain(REASON);
    expect(buttons(tree).map(flat)).toEqual(expect.arrayContaining(['Continue', 'Not now']));
    expect([notification.requestPermission.mock.calls, saved().appBadge, calls]).toEqual([
      [],
      false,
      [],
    ]);
  });

  // plan.md:80-81 "Continue → askToShow() inside that tap: granted → as above" (:76-77 save true and
  // refreshBadge(today)); Tests :130. Today has 3 cards left.
  it('Continue asks iPhone inside the tap; Allow saves it on and shows the 3 cards left', async () => {
    await seed(dayWith(['id:a']));
    const notification = notifications('default', 'granted');
    tap(app());
    tap(app(), 'Continue');
    expect(notification.requestPermission).toHaveBeenCalledTimes(1); // still inside the tap
    await vi.waitFor(() => expect(calls).toEqual(['set 3']));
    expect(saved()).toMatchObject({ ...REST, appBadge: true });
    expect([isOn(app()), flat(app()).includes(REASON)]).toEqual([true, false]);
  });

  // plan.md:81-82 "denied → nothing saved, the switch stays off and the hint reads 'Notifications are
  // off …'"; Tests :130
  it("Continue then Don't Allow: nothing saved, the switch off, the hint names iPhone Settings", async () => {
    notifications('default', 'denied');
    tap(app());
    tap(app(), 'Continue');
    await flush();
    const tree = app();
    expect(flat(badgeRow(tree))).toContain(DENIED);
    expect([isOn(tree), flat(tree).includes(REASON), saved().appBadge, calls]).toEqual([
      false,
      false,
      false,
      [],
    ]);
  });

  // plan.md:82-83 "Not now → back to off, nothing saved"; Tests :131
  it('Not now: back to off, nothing saved, iPhone never asked', async () => {
    const notification = notifications('default', 'granted');
    tap(app());
    tap(app(), 'Not now');
    await flush();
    const tree = app();
    expect([isOn(tree), flat(tree).includes(REASON), saved().appBadge]).toEqual([
      false,
      false,
      false,
    ]);
    expect([notification.requestPermission.mock.calls, calls]).toEqual([[], []]);
  });

  // plan.md:76-77 "'granted' → save appBadge: true and void refreshBadge(today) at once"; Tests :131
  it('already granted: saved on at once, no explanation, the 3 cards left shown', async () => {
    await seed(dayWith(['id:a']));
    const notification = notifications('granted');
    tap(app());
    expect(saved().appBadge).toBe(true); // at once, inside the tap
    expect([isOn(app()), flat(app()).includes(REASON)]).toEqual([true, false]);
    expect(notification.requestPermission).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(calls).toEqual(['set 3']));
  });

  // plan.md:77 "'denied' → the denied hint at once, nothing saved"; Tests :132
  it('already denied: the iPhone Settings hint at once, nothing saved, no explanation', async () => {
    const notification = notifications('denied');
    tap(app());
    const tree = app();
    expect(flat(badgeRow(tree))).toContain(DENIED);
    expect([isOn(tree), flat(tree).includes(REASON), saved().appBadge]).toEqual([
      false,
      false,
      false,
    ]);
    await flush();
    expect([notification.requestPermission.mock.calls, calls]).toEqual([[], []]);
  });

  // plan.md:84 "Turning it off → save appBadge: false, showCount(0)"; Tests :132
  it('turning it off saves it off and clears the icon', async () => {
    startWith({ ...REST, appBadge: true });
    notifications('granted');
    tap(app());
    await flush();
    expect([saved().appBadge, isOn(app()), calls]).toEqual([false, false, ['clear']]);
  });
});

describe('the badge when Today shows (plan Step 6)', () => {
  // request.md:69-72 "cards left today, as Today shows"; Tests :133 "switch on → setAppBadge(the
  // line's count)": 4 open reviews (the paused deck's left out), 1 answered
  it('with the switch on, shows the Today line\'s count: "3 cards left" → 3', async () => {
    startWith({ ...REST, appBadge: true });
    await seed(dayWith(['id:a']));
    expect(todayLine(await openToday())).toBe('3 cards left');
    await vi.waitFor(() => expect(calls.at(-1)).toBe('set 3'));
    expect(calls.filter((call) => call.startsWith('set') && call !== 'set 3')).toEqual([]);
  });

  // request.md:73-75 "off until switched on"; Tests :133 "off → no call"
  it('with the switch off, makes no badge call', async () => {
    await seed(dayWith(['id:a']));
    expect(todayLine(await openToday())).toBe('3 cards left');
    expect(calls).toEqual([]);
  });

  // request.md:69-72 (2b) "it clears"; plan.md:87-88 "0, so cleared, on a done day or with no day";
  // Tests :134 "done day → clearAppBadge". No cards at all means no day record.
  it.each<[string, DayRecord | undefined]>([
    ['a finished day', dayWith(['id:a', 'id:b', 'id:c', 'id:d'])],
    ['no day (no cards yet)', undefined],
  ])('clears the icon on %s', async (_, day) => {
    startWith({ ...REST, appBadge: true });
    if (day) await seed(day);
    await openToday();
    await vi.waitFor(() => expect(calls.at(-1)).toBe('clear'));
    expect(calls.some((call) => call.startsWith('set'))).toBe(false);
  });

  // plan.md:86-89 "keyed on the ready state … Returning … reloads Today": coming back to the
  // foreground reloads Today (watchToday), and the new day's count shows.
  it('a reload after a card was answered elsewhere shows one fewer (3 → 2)', async () => {
    startWith({ ...REST, appBadge: true });
    await seed(dayWith(['id:a']));
    await openToday();
    await vi.waitFor(() => expect(calls.at(-1)).toBe('set 3'));
    await seed(dayWith(['id:a', 'id:b']));
    expect(onVisible, 'Today listens for coming back').toBeDefined();
    onVisible?.();
    for (let n = 0; n < 50 && calls.at(-1) !== 'set 2'; n += 1) {
      todayScreen();
      await flush();
    }
    expect([calls.at(-1), todayLine(todayScreen())]).toEqual(['set 2', '2 cards left']);
  });
});

describe('code review r1 (17.1)', () => {
  // Chrome's prompt is a bubble and the page stays usable: a change made before Allow is kept.
  it('Allow after another change keeps that change', async () => {
    let allow: (answer: string) => void = () => {};
    const fake = {
      permission: 'default',
      requestPermission: vi.fn(() => new Promise<string>((resolve) => (allow = resolve))),
    };
    vi.stubGlobal('Notification', fake);
    vi.stubGlobal('window', { Notification: fake });
    tap(app());
    tap(app(), 'Continue');
    const accents = buttons(app()).find(
      (b) => (b.props as Record<string, unknown>)['aria-labelledby'] === 'accents-label',
    );
    (accents?.props.onClick as () => void)();
    expect(saved().accentsMustMatch).toBe(false);
    allow('granted');
    await flush();
    expect(saved()).toMatchObject({ accentsMustMatch: false, appBadge: true });
  });

  // Focus lands on Continue as the reason opens: VoiceOver must read the reason with it.
  it('Continue is described by the reason', () => {
    notifications('default', 'granted');
    tap(app());
    const tree = app();
    const go = buttons(tree).find((b) => flat(b) === 'Continue');
    const describedBy = (go?.props as Record<string, unknown> | undefined)?.['aria-describedby'];
    const reason = elements(tree).find((el) => el.props.id === describedBy);
    expect(reason && flat(reason)).toBe(REASON);
  });
});
