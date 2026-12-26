import type { ComponentChildren, VNode } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BadgeSupport } from '../pwa/badge';
import { buttons, byClass, elements, inside, text, type ElementNode } from '../today/testVnodes';
import { SettingsScreen } from './SettingsScreen';

// Acceptance, 17.2 plan v3 Step 3 (the Settings row "Daily reminder"), with Step 2's Open the file
// button in that row; lands with Steps 2–3. The fold-in describe lands with the 17.1 fold-in.
// request.md:15 "a calendar reminder (.ics file)"; request.md:41 "offline and private" (nothing
// stored, nothing sent). Row words, order, results and the cleared field: plan.md:54-76; Open the
// file :46-53; Tests :126-134; fold-in :92-96. No DOM: SettingsScreen is called as a function
// under a stand-in for preact/hooks that keeps state and runs effects (as app-badge.acceptance
// does), except that `run` also calls every child component, each keeping its own slots by its
// place in the tree, so the row's state works wherever it lives (SettingsScreen or a row component).
// Stubbed seams only: navigator.share/canShare, document (shareFile's download link),
// window/location (the tab's navigation), Notification, localStorage. `installed` is the plan's new
// SettingsScreen prop (plan.md:74); `addNew` is injected so a goal change touches no database.
const hooks = vi.hoisted(() => ({
  ...{ slots: new Map<string, { v: unknown }>(), at: '', i: 0, owned: false },
  ...{ effects: [] as (() => void)[], cleanups: [] as (() => void)[] },
}));
vi.mock('preact/hooks', async (importOriginal) => {
  const real = await importOriginal<typeof import('preact/hooks')>();
  const slot = <T,>(make: () => T): { v: T } => {
    if (!hooks.owned) return { v: make() };
    const key = `${hooks.at}#${hooks.i++}`;
    if (!hooks.slots.has(key)) hooks.slots.set(key, { v: make() });
    return hooks.slots.get(key) as { v: T };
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
const NOW = Date.UTC(2026, 11, 26, 12); // 2026-12-27 01:00 in Auckland (UTC+13): today is the 27th
const NAME = 'Daily reminder';
const ADD = 'Add to Calendar';
const OPEN = 'Open the file';
const HINT =
  'One event every day at this time, with an alert, as long as your daily goal. Nothing is stored in Ripple: change or delete it in Calendar.';
const STEPS = [
  'If Calendar is in the share sheet, choose it.',
  'Else choose Mail, send it to yourself, then tap the file in the email and Add All.',
  'Or Save to Files and open it there.',
];
const CHANGE =
  'To change the time, delete the event in Calendar (Delete All Future Events), then add it again.';
const SHARED = 'Sent to the share sheet.';
const DOWNLOADED = 'Saved ripple-reminder.ics: open it to add the event.';
// Code review r1 #1: Safari's Ripple keeps its own settings, so the way there says to match the goal.
const NO_SHARE =
  "This iPhone can't share the file from the Home Screen app. Open Ripple in Safari, set the same daily goal there, then use Add to Calendar or Open the file.";
const DENIED =
  'Notifications are off for Ripple: turn them on in Settings → Notifications → Ripple.';
const REST = { dailyGoal: { minutes: 15 }, accentsMustMatch: false, welcomed: true };

let store = new Map<string, string>();
let writes: string[] = [];
const startWith = (stored: Record<string, unknown>) => {
  store = new Map([[KEY, JSON.stringify(stored)]]);
};
type Share = (data?: ShareData) => Promise<void>;
let share = vi.fn<Share>();
/** navigator with file sharing (`canShare` true), without it (false), or with no canShare. */
const sharing = (canShare: boolean | undefined, how: Share = async () => {}) => {
  share = vi.fn<Share>(how);
  vi.stubGlobal('navigator', {
    share,
    ...(canShare !== undefined && { canShare: () => canShare }),
  });
};
let link = { click: vi.fn() };
let assign = vi.fn<(url: string) => void>();
const flush = async () => {
  for (let n = 0; n < 5; n += 1) await new Promise((resolve) => setTimeout(resolve, 0));
};
/** `node` with every function component called under the stand-in, leaving host elements only. */
const expand = (node: ComponentChildren, at: string): ComponentChildren => {
  if (Array.isArray(node)) return node.map((child, n) => expand(child, `${at}.${n}`));
  if (node == null || typeof node !== 'object') return node;
  const vnode = node as ElementNode;
  if (typeof vnode.type === 'function') {
    const component = vnode.type as (props: object) => ComponentChildren;
    Object.assign(hooks, { at: `${at}:${component.name}`, i: 0 });
    return expand(component(vnode.props), `${at}:${component.name}>`);
  }
  return { ...vnode, props: { ...vnode.props, children: expand(vnode.props.children, at) } };
};
const run = (component: () => ComponentChildren): ComponentChildren => {
  Object.assign(hooks, { at: 'root', i: 0, owned: true });
  try {
    return expand(component(), 'root>');
  } finally {
    hooks.owned = false;
    hooks.effects.splice(0).forEach((effect) => effect());
  }
};

type AddNew = () => Promise<{ ok: true }>;
type Props = { onBack: () => void; badge?: BadgeSupport; installed?: boolean; addNew?: AddNew };
/** The screen in the Home Screen app (`installed`), or a Safari tab with `installed: false`. */
const screen = (props: Partial<Props> = {}) =>
  run(() =>
    (SettingsScreen as (p: Props) => VNode)({
      ...{ onBack: () => {}, badge: 'none', installed: true },
      ...{ addNew: async () => ({ ok: true }), ...props },
    }),
  );
const tab = () => screen({ installed: false });
const flat = (node: ComponentChildren) => text(node).replace(/\s+/g, ' ').trim();
const rowNamed = (tree: ComponentChildren, name: string) =>
  byClass(tree, 'settings-row').find((row) => flat(row).includes(name));
const row = (tree: ComponentChildren) => rowNamed(tree, NAME);
const timeField = (tree: ComponentChildren) =>
  elements(row(tree)).find((el) => el.type === 'input' && el.props.type === 'time');
const button = (tree: ComponentChildren, label: string) =>
  buttons(row(tree)).find((b) => flat(b) === label);
const tap = (tree: ComponentChildren, label: string) => {
  const found = button(tree, label);
  if (!found) throw new Error(`no ${label}`);
  found.props.onClick?.();
};
const isDisabled = (tree: ComponentChildren, label: string) => {
  const props = (button(tree, label)?.props ?? {}) as Record<string, unknown>;
  return (
    [true, 'true'].includes(props.disabled as never) ||
    [true, 'true'].includes(props['aria-disabled'] as never)
  );
};
const setTime = (tree: ComponentChildren, value: string) => {
  const props = (timeField(tree)?.props ?? {}) as Record<string, unknown>;
  const handler = (props.onInput ?? props.onChange) as ((event: unknown) => void) | undefined;
  if (!handler) throw new Error('no time field handler');
  handler({ currentTarget: { value }, target: { value } });
};
/** The field's accessible name: aria-label, aria-labelledby, or its <label>. */
const nameOf = (tree: ComponentChildren, field?: ElementNode) => {
  const props = (field?.props ?? {}) as Record<string, unknown>;
  const all = elements(tree);
  if (typeof props['aria-label'] === 'string') return props['aria-label'];
  const ids = String(props['aria-labelledby'] ?? '')
    .split(/\s+/)
    .filter(Boolean);
  if (ids.length > 0) return ids.map((id) => flat(all.find((el) => el.props.id === id))).join(' ');
  const label = all.find(
    (el) =>
      el.type === 'label' &&
      ((props.id !== undefined && (el.props.for ?? el.props.htmlFor) === props.id) ||
        (field !== undefined && inside(el, field))),
  );
  return label && flat(label);
};
const lines = async (file?: Blob) => (await file?.text())?.split('\r\n');
const sharedFile = () => share.mock.calls[0]?.[0]?.files?.[0];

beforeEach(() => {
  hooks.slots.clear();
  vi.stubEnv('TZ', 'Pacific/Auckland');
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  startWith(REST);
  writes = [];
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void (writes.push(key), store.set(key, value)),
    removeItem: (key: string) => void store.delete(key),
  });
  sharing(true);
  link = { click: vi.fn() };
  vi.stubGlobal('document', { querySelector: () => null, createElement: () => link });
  assign = vi.fn<(url: string) => void>();
  // The tab's location under both names openCalendarFile's default could read.
  vi.stubGlobal('window', { location: { assign } });
  vi.stubGlobal('location', { assign });
});
afterEach(async () => {
  hooks.cleanups.splice(0).forEach((stop) => stop());
  await flush();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('the Daily reminder row (plan Step 3)', () => {
  // plan.md:56-62 the time field (19:00, "Reminder time"), Add to Calendar, the hint, the steps;
  // :74-75 `installed` defaults to isInstalledApp() guarded for no window, as `badge` does
  it('shows the time at 19:00 labelled "Reminder time", Add to Calendar, the hint and the steps (no window)', () => {
    vi.stubGlobal('window', undefined);
    const tree = run(() => (SettingsScreen as (p: Props) => VNode)({ onBack: () => {} }));
    expect(nameOf(tree, timeField(tree))).toBe('Reminder time');
    expect(timeField(tree)?.props.value).toBe('19:00');
    expect([button(tree, ADD) !== undefined, isDisabled(tree, ADD)]).toEqual([true, false]);
    expect(flat(row(tree))).toContain(HINT);
    expect(STEPS.filter((step) => !flat(row(tree)).includes(step))).toEqual([]);
  });

  // plan.md:54-55 "after Count on the app icon (or after Move on when that row is absent)"
  it.each<[BadgeSupport, string]>([
    ['tab', 'Count on the app icon'],
    ['none', 'Move on after a right answer'],
  ])('with badge %j, comes right after %s', (badge, before) => {
    const names = byClass(screen({ badge }), 'settings-row').map(flat);
    expect(names[names.findIndex((name) => name.startsWith(before)) + 1]).toContain(NAME);
  });

  // plan.md:130-132 "Add to Calendar passes a file whose DTSTART uses the field's time and today's
  // date and whose DURATION is the goal's minutes"; :27 the day is the local day; :41 inside the tap
  it.each<[string, number, string | undefined, string, string]>([
    [
      '19:00 and a 15-min goal, as it starts',
      15,
      undefined,
      'DTSTART:20261227T190000',
      'DURATION:PT15M',
    ],
    ['07:05 and a 20-min goal', 20, '07:05', 'DTSTART:20261227T070500', 'DURATION:PT20M'],
  ])(
    'Add to Calendar shares the reminder for %s, dated today here',
    async (_, minutes, time, start, length) => {
      startWith({ ...REST, dailyGoal: { minutes } });
      if (time) setTime(screen(), time);
      tap(screen(), ADD);
      expect(share).toHaveBeenCalledTimes(1); // still inside the tap
      expect([sharedFile()?.name, sharedFile()?.type]).toEqual([
        'ripple-reminder.ics',
        'text/calendar',
      ]);
      expect(await lines(sharedFile())).toEqual(expect.arrayContaining([start, length]));
    },
  );

  // plan.md:63-66 the result words, in the row's status line
  it.each<[string, boolean, boolean, string]>([
    ['shared', true, true, SHARED],
    ['downloaded (a tab without file sharing)', false, false, DOWNLOADED],
    ['noShare (the Home Screen app without file sharing)', true, false, NO_SHARE],
  ])('%s: says so in the row', async (_, installed, canShare, words) => {
    sharing(canShare);
    tap(screen({ installed }), ADD);
    await flush();
    expect(flat(row(screen({ installed })))).toContain(words);
    expect(link.click).toHaveBeenCalledTimes(words === DOWNLOADED ? 1 : 0); // never in the app
  });

  // plan.md:64 "cancelled → nothing"
  it('a closed share sheet changes nothing in the row', async () => {
    sharing(true, async () => Promise.reject(new DOMException('x', 'AbortError')));
    const before = flat(row(screen()));
    tap(screen(), ADD);
    await flush();
    expect(flat(row(screen()))).toBe(before);
  });

  // plan.md:65-67 "error → its message … (inline alert for the errors)"; :43 "Try Add to Calendar again."
  it('another share error shows its message in an inline alert in the row', async () => {
    sharing(true, async () => Promise.reject(new DOMException('x', 'NotAllowedError')));
    tap(screen(), ADD);
    await flush();
    const alerts = byClass(row(screen()), 'inline-alert').map(flat);
    expect(alerts.some((alert) => alert.includes('Try Add to Calendar again.'))).toBe(true);
  });

  // plan.md:68-69 "A cleared time field … disables Add to Calendar and Open the file; no throw
  // reaches the tap or the render"; Tests :129, :133
  it('a cleared time disables both buttons; nothing throws, nothing is shared or opened', () => {
    setTime(tab(), '');
    expect(tab).not.toThrow();
    const tree = tab();
    expect([isDisabled(tree, ADD), isDisabled(tree, OPEN)]).toEqual([true, true]);
    expect(() => [ADD, OPEN].forEach((label) => tap(tree, label))).not.toThrow();
    expect([share.mock.calls, assign.mock.calls]).toEqual([[], []]);
  });

  // plan.md:56 the time is "not stored"; :58 "Nothing is stored in Ripple"; Tests :133
  it('stores nothing: a new time and Add to Calendar write no setting', async () => {
    setTime(screen(), '07:05');
    tap(screen(), ADD);
    await flush();
    screen();
    expect(writes).toEqual([]);
  });

  // plan.md:70-71 "Changing the time: the hint says 'To change the time, …'"
  it('after a time change, the row says to delete the old event first', () => {
    setTime(screen(), '20:30');
    expect(flat(row(screen()))).toContain(CHANGE);
  });
});

describe('Open the file (plan Step 2, in the row)', () => {
  // plan.md:46 "in a browser tab only"; Tests :126 "shown only when not installed"
  it('shows only in a browser tab, not in the Home Screen app', () => {
    expect(buttons(screen()).some((b) => flat(b) === OPEN)).toBe(false);
    expect(button(tab(), OPEN)).toBeDefined();
  });

  // plan.md:47-50 a blob URL of the file built at that tap, "the field's time and the goal's minutes
  // as they are then", location.assign; Tests :126-128 "a goal changed before the tap shows"
  it("navigates to a blob URL of a text/calendar file with the field's time and the goal at the tap", async () => {
    setTime(tab(), '07:05');
    const raise = buttons(tab()).find(
      (b) => (b.props as Record<string, unknown>)['aria-label'] === 'Increase',
    );
    raise?.props.onClick?.(); // Daily goal 15 → 20 min
    tap(tab(), OPEN);
    expect(assign).toHaveBeenCalledTimes(1);
    const url = assign.mock.calls[0]?.[0] ?? '';
    expect(url).toMatch(/^blob:/);
    const blob = await (await fetch(url)).blob();
    expect(blob.type).toBe('text/calendar');
    expect(await lines(blob)).toEqual(
      expect.arrayContaining(['DTSTART:20261227T070500', 'DURATION:PT20M']),
    );
  });
});

describe('17.1 fold-in: a switch left on after notifications were turned off', () => {
  // plan.md:92-96 "badge switch on while notifications were later turned off … show the denied hint
  // when permissionNow() is 'denied'"; Tests :134
  it.each([
    ['denied', true],
    ['granted', false],
  ])('saved on, permission %s: denied hint shown is %s', (permission, shown) => {
    startWith({ ...REST, appBadge: true });
    const fake = { permission, requestPermission: vi.fn() };
    vi.stubGlobal('Notification', fake);
    vi.stubGlobal('window', { location: { assign }, Notification: fake });
    const badgeRow = rowNamed(screen({ badge: 'app' }), 'Count on the app icon');
    expect(flat(badgeRow).includes(DENIED)).toBe(shown);
  });
});

describe('code review round 1', () => {
  // #2: production passes no `installed`; Gate 1 settlement: from `badge` ('tab' = a browser tab),
  // false with no window (Gate 1 answer 8). Open the file shows only outside the Home Screen app.
  const openShown = (props: Partial<Props>) =>
    buttons(
      run(() =>
        (SettingsScreen as (p: Props) => VNode)({
          ...{ onBack: () => {}, addNew: async () => ({ ok: true }) },
          ...props,
        }),
      ),
    ).some((b) => flat(b) === OPEN);
  it.each<[string, boolean, Partial<Props>]>([
    ['a browser tab (badge tab)', true, { badge: 'tab' }],
    ['the Home Screen app with a badge (app)', false, { badge: 'app' }],
    ['the Home Screen app without one (none)', false, { badge: 'none' }],
  ])('with no installed prop, in %s, Open the file shown is %s', (_, shown, props) => {
    expect(openShown(props)).toBe(shown);
  });

  it('with no installed prop and no window, Open the file shows (not the app)', () => {
    vi.stubGlobal('window', undefined);
    expect(openShown({})).toBe(true);
  });

  // #3: Gate 1 answer 2, noShare is an inline alert, not a plain status.
  it('noShare shows as an inline alert', async () => {
    sharing(false);
    tap(screen(), ADD);
    await flush();
    const alerts = byClass(row(screen()), 'inline-alert').map(flat);
    expect(alerts).toEqual([NO_SHARE]);
  });

  // #3: Gate 1 answer 4, a new time clears the last result.
  it('a new time clears "Sent to the share sheet."', async () => {
    tap(screen(), ADD);
    await flush();
    expect(flat(row(screen()))).toContain(SHARED);
    setTime(screen(), '08:15');
    expect(flat(row(screen()))).not.toContain(SHARED);
  });
});
