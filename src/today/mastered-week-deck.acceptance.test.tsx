import type { VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReviewEntry, StoredCard } from '../storage/db';
import { shown, stripAriaHidden, voiced } from './fixtures';
import type { TodayState } from './todayActions';
import { TodayScreen, TodayView } from './TodayScreen';

// Acceptance, LT3 plan Step 1: "+N this week" on Words mastered's count line, and a chosen deck
// filtering it (U3). request.md:26-27 '"+N this week" on the count line, as on the Main board';
// request.md:155 "86 of 412 words   +3 this week"; request.md:37 "Words mastered reads as one
// phrase"; request.md:168 U3 "What a chosen deck filters → everything in Words mastered, '+N this
// week' included". Seam (plan Step 1): `trackWeekLog(onRead)` hands over `{ days, log }` once read;
// TodayScreen counts the chosen deck's words from it. TodayScreen is driven through the hooks
// stand-in of words-mastered-screen.acceptance (effects run when their deps change, inside the
// render), with loadToday and trackWeekLog mocked; a chip is chosen through TodayView's
// `onChooseDeck` (plan B4). The week's numbers follow Stats' "learnt" rule (weekRecap).
const hooks = vi.hoisted(() => ({ slots: [] as { v: unknown }[], i: 0, owned: false }));
const loaded = vi.hoisted(() => ({ state: undefined as unknown }));
const reads = vi.hoisted(() => ({ calls: [] as { onRead: (week: unknown) => void }[] }));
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
    useMemo: (fn: () => unknown, deps?: unknown[]) => {
      const s = slot<{ deps?: unknown[]; value: unknown }>(() => ({ deps, value: fn() }));
      if (hooks.owned && (!deps || !s.v.deps || deps.some((d, i) => d !== s.v.deps?.[i]))) {
        s.v = { deps, value: fn() };
      }
      return s.v.value;
    },
    useCallback: (fn: unknown) => fn,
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
  return { ...real, trackWeekLog: vi.fn(trackWeekLog) };
});

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 2, 12, 12); // Thursday 12 March 2026; the week began Monday 9 March
const TODAY = '2026-03-12';
const noon = (day: string) => Date.parse(`${day}T12:00:00Z`);
/** A word in `deck`; `gapDays` 21 or more is Master, none is Meet. */
const word = (key: string, deck: string, gapDays?: number): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived: false, createdAt: 1, deck },
  ...(gapDays !== undefined && {
    schedule: {
      ...{ due: NOW + gapDays * DAY, lastReview: NOW },
      ...{ stability: 40, difficulty: 5, reps: 4, lapses: 0 },
    },
  }),
});
/** An answer on `day` that left the word due in `gapDays` (21 or more: Master). */
const answer = (cardKey: string, day: string, gapDays: number): ReviewEntry => ({
  ...{ cardKey, day, at: noon(day), outcome: 'right' },
  due: noon(day) + gapDays * DAY,
});
// Spanish: s0, s1 reached Master this week, s2 was Master before Monday, s3 is Meet: 3 of 4, +2.
// French: f0 reached Master this week, f1 is Meet: 1 of 2, +1. All: 4 of 6, +3.
const CARDS = [
  ...[word('s0', 'Spanish', 30), word('s1', 'Spanish', 30), word('s2', 'Spanish', 30)],
  ...[word('s3', 'Spanish'), word('f0', 'French', 30), word('f1', 'French')],
];
const WEEK = {
  days: [],
  log: [
    ...[answer('s0', '2026-03-05', 8), answer('s0', '2026-03-10', 30)],
    ...[answer('s1', '2026-03-10', 25), answer('s2', '2026-03-03', 30)],
    answer('f0', '2026-03-11', 30),
  ],
};
const READY = {
  ...{ status: 'ready', cards: CARDS, streak: 0 },
  day: { day: TODAY, reviews: ['s3'], newCards: [], answered: {} },
} satisfies TodayState;

type ViewProps = Parameters<typeof TodayView>[0];
type Screen = VNode<ViewProps>;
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
/** Mounts Today, then hands it the week as read; returns the screen after the read. */
const mountRead = async () => {
  renderScreen();
  await settle();
  renderScreen();
  expect(reads.calls.length, 'trackWeekLog called').toBeGreaterThan(0);
  reads.calls.at(-1)!.onRead(WEEK);
  return renderScreen();
};
const fakeStore = () => {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
};

/** The element opened at `at` in `markup`, balanced on its tag name. */
const outerAt = (markup: string, at: number): string => {
  const tag = /^<(\w+)/.exec(markup.slice(at))![1];
  const re = new RegExp(`<${tag}\\b[^>]*>|</${tag}>`, 'g');
  re.lastIndex = at;
  let depth = 0;
  for (let t = re.exec(markup); t; t = re.exec(markup)) {
    if (!t[0].startsWith('</') && t[0].endsWith('/>')) continue;
    depth += t[0].startsWith('</') ? -1 : 1;
    if (depth === 0) return markup.slice(at, re.lastIndex);
  }
  return markup.slice(at);
};
/** The Words mastered card: the element labelled by the h2 "Words mastered". */
const card = (screen: Screen): string => {
  const markup = renderToString(screen);
  const h2 = [...markup.matchAll(/<h2\b([^>]*)>([\s\S]*?)<\/h2>/g)].find(
    (m) => shown(m[2]) === 'Words mastered',
  );
  const id = h2 && /\bid="([^"]+)"/.exec(h2[1])?.[1];
  expect(id, 'an h2 "Words mastered" with an id').toBeDefined();
  const open = new RegExp(`<\\w+\\b[^>]*\\baria-labelledby="${id}"[^>]*>`, 'g');
  const found = [...markup.matchAll(open)].map((m) => outerAt(markup, m.index));
  expect(found).toHaveLength(1);
  return found[0];
};
/** Markup without visually-hidden elements: what the eye reads. */
const visible = (markup: string): string => {
  const m = /<\w+\b[^>]*\bclass="(?:[^"]*\s)?visually-hidden(?:\s[^"]*)?"[^>]*>/.exec(markup);
  if (!m) return markup;
  const outer = outerAt(markup, m.index);
  return visible(markup.slice(0, m.index) + markup.slice(m.index + outer.length));
};
/** Each leaf element's own text as VoiceOver reads it (aria-hidden cut out). */
const spokenLeaves = (markup: string) =>
  [...stripAriaHidden(markup).matchAll(/<(\w+)\b[^>]*>([^<]*)<\/\1>/g)].map((m) => shown(m[2]));
const seen = (screen: Screen) => shown(visible(card(screen)));

describe('"+N this week" on the count line, per deck (plan Step 1, U3)', () => {
  beforeEach(() => {
    hooks.slots = [];
    reads.calls = [];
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

  // request.md:155 "86 of 412 words   +3 this week": "+N" right after the count, on its line.
  it('every deck: "4 of 6 words" then "+3 this week" on the count line', async () => {
    const screen = await mountRead();
    expect(screen.type).toBe(TodayView);
    expect(seen(screen)).toContain('4 of 6 words +3 this week');
  });

  // request.md:37 one phrase; the brief's "count, total, +N this week and the level counts".
  it('VoiceOver hears the count, total, "+3 this week" and the level counts in one phrase', async () => {
    const section = card(await mountRead());
    const [phrase, ...more] = spokenLeaves(section).filter((t) => t.includes('+3 this week'));
    expect(phrase, 'one spoken text with "+3 this week"').toBeDefined();
    expect(more).toEqual([]);
    for (const part of ['4 of 6 words', '2 Meet', '4 Master']) expect(phrase).toContain(part);
    expect(voiced(section).split('this week')).toHaveLength(2);
  });

  // request.md:168 U3: "+N this week" follows the chosen deck, with the count and total.
  it.each([
    ['Spanish', '3 of 4 words +2 this week'],
    ['French', '1 of 2 words +1 this week'],
  ])('%s chosen: "%s"', async (deck, line) => {
    const screen = await mountRead();
    screen.props.onChooseDeck?.(deck);
    expect(seen(renderScreen())).toContain(line);
  });

  // request.md:168 U3, back to All: every deck's number again.
  it('Spanish, then All: back to "4 of 6 words +3 this week"', async () => {
    const screen = await mountRead();
    screen.props.onChooseDeck?.('Spanish');
    renderScreen().props.onChooseDeck?.(undefined);
    expect(seen(renderScreen())).toContain('4 of 6 words +3 this week');
  });

  // request.md:168 U3 with VoiceOver: the phrase says the chosen deck's "+N".
  it('Spanish chosen: VoiceOver hears "+2 this week" with "3 of 4 words"', async () => {
    const screen = await mountRead();
    screen.props.onChooseDeck?.('Spanish');
    const leaves = spokenLeaves(card(renderScreen()));
    const phrase = leaves.find((t) => t.includes('this week'));
    expect(phrase).toContain('3 of 4 words');
    expect(phrase).toContain('+2 this week');
  });
});
