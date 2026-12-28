import type { VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { elements, shown } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayScreen, TodayView } from './TodayScreen';

// LT3: TodayScreen reads the log once (trackWeekLog) and hands TodayView a count of any cards'
// week (weekMastered over the loaded day's key), so the deck chips count their own words. The cases
// below keep their numbers; the mock hands over a log whose count is its `n`.
// Acceptance, plan Step 1 (Decision 3): TodayScreen keeps `weekMastered` in state and runs
// trackWeekMastered(state.cards, state.day?.day ?? localDayKey(Date.now()), setWeekMastered) on
// each ready state, passing the number to TodayView as `weekMastered`; the log is re-read after
// every reload and the last number stays shown while it is. Milestone entry 14.4a: "+21 this
// week", "the whole log is read after first paint, as Stats does". TodayScreen is driven through
// the hooks stand-in of backup-prompt-today.acceptance (effects run when their deps change, inside
// the render), with loadToday and trackWeekMastered mocked. Plan round 2: effects fire on mount's
// second render, so a number read then shows on the render after.
const hooks = vi.hoisted(() => ({ slots: [] as { v: unknown }[], i: 0, owned: false }));
const loaded = vi.hoisted(() => ({ state: undefined as unknown }));
const reads = vi.hoisted(() => ({
  calls: [] as { onRead: (week: unknown) => void }[],
  counts: [] as { cards: unknown; todayKey: unknown }[],
}));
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
vi.mock('../stats/statsActions', async (importOriginal) => {
  const real = await importOriginal<typeof import('../stats/statsActions')>();
  const trackWeekLog = (onRead: (week: unknown) => void) => {
    reads.calls.push({ onRead });
    return () => {};
  };
  const weekMastered = (week: { n: number }, cards: unknown, todayKey: unknown) => {
    reads.counts.push({ cards, todayKey });
    return week.n;
  };
  return { ...real, trackWeekLog: vi.fn(trackWeekLog), weekMastered: vi.fn(weekMastered) };
});

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 23, 12); // Wednesday 23 December 2026, noon UTC
// The day Today loaded: the day before the clock's, as just after midnight before the reload, so
// the test tells the loaded day (Decision 3) from the clock's.
const LOADED_DAY = '2026-12-22';
const master = (key: string): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1 },
  schedule: {
    due: NOW + 30 * DAY,
    stability: 40,
    difficulty: 5,
    reps: 4,
    lapses: 0,
    lastReview: NOW,
  },
});
const CARDS = [master('m0'), master('m1'), master('m2')];
const READY = {
  ...{ status: 'ready', cards: CARDS, streak: 0 },
  day: { day: LOADED_DAY, reviews: ['m0'], newCards: [], answered: {} },
} satisfies TodayState;

type ViewProps = Parameters<typeof TodayView>[0];
type Screen = VNode<ViewProps>;
const read = (call: number, n: number) => reads.calls[call].onRead({ n });
const weekOf = (screen: Screen) => screen.props.weekMastered?.(CARDS);
const renderScreen = (): Screen => {
  hooks.i = 0;
  hooks.owned = true;
  try {
    return (TodayScreen() as VNode<{ children: Screen }>).props.children;
  } finally {
    hooks.owned = false;
  }
};
const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};
const mount = async () => {
  renderScreen();
  await settle();
  return renderScreen();
};
const cardText = (screen: Screen) => elements(renderToString(screen), 'mastered').map(shown);
const fakeStore = () => {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
};

describe('TodayScreen reads the week for the Words mastered card (plan Step 1, Decision 3)', () => {
  beforeEach(() => {
    hooks.slots = [];
    reads.calls = [];
    reads.counts = [];
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(NOW);
    vi.stubGlobal('localStorage', fakeStore());
    const noop = () => {};
    const doc = { addEventListener: noop, removeEventListener: noop, querySelector: () => null };
    vi.stubGlobal('document', { ...doc, visibilityState: 'visible' });
    loaded.state = READY;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("a loaded day: the log is read once; the count takes the loaded cards and the loaded day's key", async () => {
    const screen = await mount();
    expect(screen.type).toBe(TodayView);
    expect(reads.calls).toHaveLength(1);
    read(0, 21);
    renderToString(renderScreen());
    expect(reads.counts.at(-1)?.cards).toEqual(CARDS);
    expect(reads.counts.at(-1)?.todayKey).toBe(LOADED_DAY);
  });

  // Decision 2 "Hidden ... until read"
  it('before the read lands: TodayView gets no number and the card shows no "+N"', async () => {
    await mount();
    const screen = renderScreen();
    expect(screen.props.weekMastered).toBeUndefined();
    const [text, ...more] = cardText(screen);
    expect(more).toEqual([]);
    expect(text).toContain('3 of 3 words mastered:');
    expect(text).not.toContain('this week');
  });

  // Milestone entry "+21 this week"
  it('the read gives 21: TodayView counts 21 and the card says "+21 this week"', async () => {
    await mount();
    read(0, 21);
    const screen = renderScreen();
    expect(weekOf(screen)).toBe(21);
    expect(cardText(screen)[0]).toContain('3 of 3 words mastered, +21 this week:');
  });

  // Decision 3: "the log is re-read after every reload ... and the last number stays shown while it
  // is (no flicker)". Try again reloads the day here, as a round's return or midnight does.
  it('a reload: "+21" stays while the day reloads; the new day is read again and its number shows', async () => {
    await mount();
    read(0, 21);
    renderScreen().props.onRetry();
    const reloading = renderScreen();
    expect(weekOf(reloading)).toBe(21);
    expect(cardText(reloading)[0]).toContain('+21 this week');
    await settle();
    renderScreen();
    expect(reads.calls).toHaveLength(2);
    read(1, 4);
    expect(weekOf(renderScreen())).toBe(4);
  });

  // LT3 (U-e): a deck chip counts from the log already read; it never reads it again.
  it('choosing a deck chip does not re-read the log', async () => {
    await mount();
    read(0, 21);
    renderScreen().props.onChooseDeck?.('Spanish');
    const screen = renderScreen();
    expect(screen.props.chosenDeck).toBe('Spanish');
    expect(reads.calls).toHaveLength(1);
  });

  // Decision 3: `state?.status === 'ready' ? trackWeekLog(...) : undefined`. Guard: passes
  // at base too (nothing reads the week yet).
  it('[guard] a day that fails to load: no read', async () => {
    loaded.state = { status: 'error', message: 'Could not load today.' } satisfies TodayState;
    await mount();
    renderScreen();
    expect(reads.calls).toEqual([]);
  });

  // Decision 3: `state.day?.day ?? localDayKey(Date.now())`: with no day record, the clock's day
  it("a ready state with no day record: the count uses the clock's day, 2026-12-23", async () => {
    loaded.state = { ...READY, day: undefined } satisfies TodayState;
    await mount();
    read(0, 1);
    renderToString(renderScreen());
    expect(reads.counts.at(-1)?.todayKey).toBe('2026-12-23');
  });
});
