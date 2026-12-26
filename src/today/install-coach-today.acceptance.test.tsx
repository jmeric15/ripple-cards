import type { ComponentChildren, VNode } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { backupPrompt } from '../backup/backupPrompt';
import { BackupScreen } from '../backup/BackupScreen';
import { localDayKey } from '../schedule/day';
import type { StoredCard } from '../storage/db';
import { deck, props, ready } from './fixtures';
import { buttons, byClass, classes, elements, text, type ElementNode } from './testVnodes';
import type { TodayState } from './todayActions';
import { TodayScreen, TodayView } from './TodayScreen';

// Acceptance, 17.4 plan v3 Step 4 (Today wiring: TodayViewProps.installCoach, ReadyDay, TodayScreen);
// lands with Step 4. Prop names and the key are plan Step 4's / Step 1's. Behaviour from
// request.md:16 ("an install coach that spots a Safari tab") and the outline settled by
// request.md:62 (plan gate → milestone plan 17.4), .git/ripple-m17-20-plan.md:211-221, cited as
// outline:N. TodayScreen is driven through the hooks stand-in that backup-prompt-today.acceptance
// uses, with loadToday mocked and `window` stubbed as each kind of browser.
const hooks = vi.hoisted(() => ({ slots: [] as { v: unknown }[], i: 0, owned: false }));
const loaded = vi.hoisted(() => ({ state: undefined as unknown }));
vi.mock('preact/hooks', async (importOriginal) => {
  const real = await importOriginal<typeof import('preact/hooks')>();
  const slot = <T,>(make: () => T): { v: T } => {
    if (!hooks.owned) return { v: make() };
    const i = hooks.i++;
    if (!hooks.slots[i]) hooks.slots[i] = { v: make() };
    return hooks.slots[i] as { v: T };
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
    useEffect: (fn: () => void, deps?: unknown[]) => {
      const s = slot<unknown[] | undefined>(() => undefined);
      if (hooks.owned && (!deps || !s.v || deps.some((d, i) => d !== s.v?.[i]))) {
        s.v = deps ?? [];
        fn();
      }
    },
    useLayoutEffect: () => {},
  };
});
vi.mock('./todayActions', async (importOriginal) => {
  const real = await importOriginal<typeof import('./todayActions')>();
  return { ...real, loadToday: vi.fn(async () => loaded.state) };
});

const DAY = 86_400_000;
const SEVEN_DAYS_MS = 604_800_000; // outline:221 "hides it for 7 days"
const NOW = Date.UTC(2026, 11, 26, 12);
const KEY = 'ripple.installCoach.hiddenUntil'; // plan Step 1

type ViewProps = Parameters<typeof TodayView>[0];
type CoachProp = { onNotNow: () => void };
const view = (state: TodayState | undefined, extra: Record<string, unknown> = {}) =>
  TodayView({ ...props(state as TodayState), state, ...extra } as ViewProps);
const coachIn = (root: ComponentChildren) => byClass(root, 'install-coach');
const named = (root: ComponentChildren, name: string) =>
  buttons(root).filter((b) => text(b).trim() === name);
/** Index in document order of the first element of the rounds (the Today line and its rows). */
const roundsAt = (all: ElementNode[]) =>
  all.findIndex((el) => classes(el).some((c) => /^(today-job|round-list|round-row)/.test(c)));

describe('TodayView: the coach on Today (plan Step 4)', () => {
  // outline:212 "Today shows a card above the rounds"
  it('with installCoach: one card, above the rounds', () => {
    const root = view(ready(deck(3)), { installCoach: { onNotNow: () => {} } });
    const all = elements(root);
    const cards = coachIn(root);
    expect(cards).toHaveLength(1);
    expect(roundsAt(all), 'the rounds render').toBeGreaterThanOrEqual(0);
    expect(all.indexOf(cards[0])).toBeLessThan(roundsAt(all));
  });

  // Gate 1 for 17.4 (request.md:96-113), answer 5: the card is first in section.today
  it('with installCoach: the card is the first thing in section.today', () => {
    const root = view(ready(deck(3)), { installCoach: { onNotNow: () => {} } });
    const today = byClass(root, 'today').find((el) => el.type === 'section');
    expect(today, 'section.today').toBeDefined();
    // By class: each walk calls InstallCoach again, so its element is a new object every time.
    expect(classes(elements(today!.props.children)[0])).toContain('install-coach');
  });

  // Guard (passes before Step 4): no prop, no card
  it('without installCoach: no card', () => {
    expect(coachIn(view(ready(deck(3))))).toEqual([]);
  });

  // outline:218-220 "With words in this tab the card ... offers "Save a backup" first; with none it
  // just shows the steps"
  it('words on this phone: the card offers Save a backup', () => {
    const [card] = coachIn(view(ready(deck(3)), { installCoach: { onNotNow: () => {} } }));
    expect(named(card, 'Save a backup')).toHaveLength(1);
  });

  it('every word archived still counts as words here: Save a backup offered', () => {
    const state = ready(deck(3, { archived: true }));
    const [card] = coachIn(view(state, { installCoach: { onNotNow: () => {} } }));
    expect(card, 'the card').toBeDefined();
    expect(named(card, 'Save a backup')).toHaveLength(1);
  });

  it('no words (the empty Today): the card shows, with no Save a backup', () => {
    const [card] = coachIn(view(ready([]), { installCoach: { onNotNow: () => {} } }));
    expect(card, 'the card').toBeDefined();
    expect(named(card, 'Save a backup')).toEqual([]);
  });

  // While the day reloads Today shows the previous day: the card judges words by what's on screen
  it('reloading over a day with words: the card still offers Save a backup', () => {
    const extra = { previous: ready(deck(3)), installCoach: { onNotNow: () => {} } };
    const [card] = coachIn(view(undefined, extra));
    expect(card, 'the card').toBeDefined();
    expect(named(card, 'Save a backup')).toHaveLength(1);
  });

  it("the card's Not now calls installCoach.onNotNow", () => {
    const onNotNow = vi.fn();
    const [card] = coachIn(view(ready(deck(3)), { installCoach: { onNotNow } }));
    named(card, 'Not now')[0]?.props.onClick?.();
    expect(onNotNow).toHaveBeenCalledTimes(1);
  });

  // The coach's Save a backup opens Backup (Today's onBackup); the milestone card's own Save a backup
  // and Not now stay its own (backup-prompt-today.acceptance).
  it("the card's Save a backup calls Today's onBackup, not the milestone card's handlers", () => {
    const handlers = { onBackup: vi.fn(), onPromptBackup: vi.fn(), onPromptNotNow: vi.fn() };
    const onNotNow = vi.fn();
    const extra = { ...handlers, backupPrompt: ['words50'], installCoach: { onNotNow } };
    const [card] = coachIn(view(ready(deck(3)), extra));
    named(card, 'Save a backup')[0]?.props.onClick?.();
    expect(handlers.onBackup).toHaveBeenCalledTimes(1);
    expect(handlers.onPromptBackup).not.toHaveBeenCalled();
    expect(handlers.onPromptNotNow).not.toHaveBeenCalled();
    expect(onNotNow).not.toHaveBeenCalled();
  });
});

// ---- TodayScreen wiring ----
const UA = {
  iPhone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
  android:
    'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36',
};
interface Browser {
  userAgent: string;
  maxTouchPoints: number;
  standalone?: boolean;
  displayStandalone?: boolean;
}
const BROWSERS: Record<string, Browser> = {
  'an iPhone Safari tab': { userAgent: UA.iPhone, maxTouchPoints: 5, standalone: false },
  'an iPad Safari tab (iPadOS: Macintosh + touch points)': { userAgent: UA.mac, maxTouchPoints: 5 },
  'the installed app (display-mode standalone)': {
    ...{ userAgent: UA.iPhone, maxTouchPoints: 5, displayStandalone: true },
  },
  'the installed app (navigator.standalone)': {
    ...{ userAgent: UA.iPhone, maxTouchPoints: 5, standalone: true },
  },
  'Android Chrome': { userAgent: UA.android, maxTouchPoints: 5 },
  'desktop Safari on a Mac': { userAgent: UA.mac, maxTouchPoints: 0 },
};
/** Stubs `window` (and `navigator`) as `browser`. */
const browse = (browser: Browser) => {
  const { displayStandalone = false, ...nav } = browser;
  const matchMedia = (query: string) => ({
    matches: displayStandalone && /display-mode:\s*standalone/.test(query),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  const noop = () => {};
  vi.stubGlobal('navigator', nav);
  vi.stubGlobal('matchMedia', matchMedia);
  vi.stubGlobal('window', {
    navigator: nav,
    matchMedia,
    addEventListener: noop,
    removeEventListener: noop,
  });
};

const met = (key: string): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  schedule: { due: NOW + DAY, stability: 2, difficulty: 5, reps: 1, lapses: 0, lastReview: NOW },
});
// 50 words met and never backed up: the milestone card shows too, with its own Save a backup.
const CARDS = Array.from({ length: 50 }, (_, i) => met(`m${i}`));
const fakeStore = ({ refuseWrites = false } = {}) => {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (refuseWrites) throw new Error('QuotaExceededError');
      map.set(key, value);
    },
    removeItem: (key: string) => void map.delete(key),
  };
};
type Screen = VNode<ViewProps & { installCoach?: CoachProp }>;
const renderScreen = (): Screen => {
  hooks.i = 0;
  hooks.owned = true;
  try {
    return (TodayScreen() as VNode<{ children: Screen }>).props.children;
  } finally {
    hooks.owned = false;
  }
};
const mount = async () => {
  hooks.slots = [];
  renderScreen();
  for (let i = 0; i < 10; i++) await Promise.resolve();
  return renderScreen();
};
const loadDay = (now: number) => {
  const day = { day: localDayKey(now), reviews: ['m0'], newCards: [], answered: {} };
  loaded.state = { status: 'ready', day, cards: CARDS, streak: 0 } satisfies TodayState;
};
/** The coach card on screen (TodayView expanded), if any. */
const coachOn = (screen: Screen) => coachIn(TodayView(screen.props as ViewProps));

describe('TodayScreen wiring (plan Step 4)', () => {
  let store: ReturnType<typeof fakeStore>;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(NOW);
    store = fakeStore();
    vi.stubGlobal('localStorage', store);
    const noop = () => {};
    const doc = { addEventListener: noop, removeEventListener: noop, querySelector: () => null };
    vi.stubGlobal('document', { ...doc, visibilityState: 'visible' });
    loadDay(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  // request.md:16 "spots a Safari tab"; outline:211 "on iPhone or iPad"
  it.each(['an iPhone Safari tab', 'an iPad Safari tab (iPadOS: Macintosh + touch points)'])(
    '%s: Today shows the coach',
    async (name) => {
      browse(BROWSERS[name]);
      const screen = await mount();
      expect(screen.type).toBe(TodayView);
      expect(screen.props.installCoach, 'installCoach').toBeDefined();
      expect(coachOn(screen)).toHaveLength(1);
    },
  );

  // outline:211-212 "never in the installed app"; outline:221 "Android and desktop get no coach"
  it.each([
    'the installed app (display-mode standalone)',
    'the installed app (navigator.standalone)',
    'Android Chrome',
    'desktop Safari on a Mac',
  ])('%s: no coach', async (name) => {
    browse(BROWSERS[name]);
    const screen = await mount();
    expect(screen.type).toBe(TodayView);
    expect(screen.props.installCoach).toBeUndefined();
    expect(coachOn(screen)).toEqual([]);
  });

  // Failure path: no window at all (Node): Today still renders, with no coach
  it('no window: Today renders with no coach', async () => {
    const screen = await mount();
    expect(screen.type).toBe(TodayView);
    expect(screen.props.installCoach).toBeUndefined();
  });

  // outline:221 "Not now hides it for 7 days (a time in localStorage)"
  it('Not now: the coach goes at once and the hide time is stored as now + 7 days', async () => {
    browse(BROWSERS['an iPhone Safari tab']);
    const coach = (await mount()).props.installCoach;
    expect(coach, 'shown first').toBeDefined();
    coach?.onNotNow();
    const after = renderScreen();
    expect(after.props.installCoach).toBeUndefined();
    expect(coachOn(after)).toEqual([]);
    expect(Number(store.map.get(KEY))).toBe(NOW + SEVEN_DAYS_MS);
  });

  // Failure path: storage that refuses the write still loses the card at once
  it('Not now with storage that refuses the write: the coach still goes at once', async () => {
    browse(BROWSERS['an iPhone Safari tab']);
    store = fakeStore({ refuseWrites: true });
    vi.stubGlobal('localStorage', store);
    const screen = await mount();
    expect(screen.props.installCoach, 'shown first').toBeDefined();
    expect(() => screen.props.installCoach?.onNotNow()).not.toThrow();
    const after = renderScreen();
    expect(after.props.installCoach).toBeUndefined();
    expect(coachOn(after)).toEqual([]);
  });

  // Review r1: the focused Not now goes with the card, so focus moves to Today's heading.
  it('Not now moves focus to the screen heading', async () => {
    browse(BROWSERS['an iPhone Safari tab']);
    const heading = { focus: vi.fn() };
    const noop = () => {};
    const querySelector = (sel: string) => (sel === '[data-focus="screen"]' ? heading : null);
    const doc = { addEventListener: noop, removeEventListener: noop, querySelector };
    vi.stubGlobal('document', { ...doc, visibilityState: 'visible' });
    const coach = (await mount()).props.installCoach;
    expect(heading.focus).not.toHaveBeenCalled();
    coach?.onNotNow();
    renderScreen();
    expect(heading.focus).toHaveBeenCalledTimes(1);
  });

  // outline:221: hidden across a reopen for 7 days, then back
  it.each<[string, number, boolean]>([
    ['reopened the same day', 0, false],
    ['reopened 1 ms before 7 days', SEVEN_DAYS_MS - 1, false],
    ['reopened 7 days later', SEVEN_DAYS_MS, true],
  ])('after Not now, %s (+%d ms): coach shown → %s', async (_, after, shown) => {
    browse(BROWSERS['an iPhone Safari tab']);
    const coach = (await mount()).props.installCoach;
    expect(coach, 'shown first').toBeDefined();
    coach?.onNotNow();
    vi.setSystemTime(NOW + after);
    loadDay(NOW + after);
    const screen = await mount();
    expect(screen.type).toBe(TodayView);
    expect(screen.props.installCoach !== undefined).toBe(shown);
  });

  // outline:219 the coach's "Save a backup"; only Not now hides the coach (outline:221); the
  // milestone card (backup-prompt-today.acceptance) is left as it was.
  it('Save a backup inside the coach: opens Backup, hides nothing, marks no milestone seen', async () => {
    browse(BROWSERS['an iPhone Safari tab']);
    const screen = await mount();
    expect(screen.props.backupPrompt, 'the milestone card shows too').toEqual(['words50']);
    const [card] = coachOn(screen);
    expect(card, 'the coach').toBeDefined();
    const save = named(card, 'Save a backup');
    expect(save).toHaveLength(1);
    save[0].props.onClick?.();
    expect(renderScreen().type).toBe(BackupScreen);
    expect(store.map.has(KEY)).toBe(false);
    const input = { cards: CARDS, streak: 0, lastBackupAt: undefined, now: NOW };
    expect(backupPrompt(input)).toEqual(['words50']); // the same stubbed localStorage
  });

  // Gate 1 for 17.4 (request.md:96-113), answer 7: only Not now (or installing) hides the coach
  it('after Save a backup, back on Today: the coach still shows', async () => {
    browse(BROWSERS['an iPhone Safari tab']);
    const [card] = coachOn(await mount());
    named(card, 'Save a backup')[0]?.props.onClick?.();
    const backup = renderScreen() as unknown as VNode<{ onBack: () => void }>;
    expect(backup.type).toBe(BackupScreen);
    backup.props.onBack();
    renderScreen();
    for (let i = 0; i < 10; i++) await Promise.resolve();
    const today = renderScreen();
    expect(today.type).toBe(TodayView);
    expect(coachOn(today)).toHaveLength(1);
  });
});
