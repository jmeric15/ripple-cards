import type { ComponentChildren } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFocusOnChange } from '../design/focus';
import { playCue } from '../sound/sound';
import type { DayRecord, StoredCard } from '../storage/db';
import { Round } from './Round';
import { buttons, classes, elements, text } from './testVnodes';
import { recordAnswer } from './todayActions';

// Round is driven without a DOM, as in intro-round.acceptance.test.tsx: a stand-in for
// preact/hooks keeps Round's own state between calls; saves (todayActions), tones (sound) and
// focus moves (design/focus) are the seams spied.
const hooks = vi.hoisted(() => ({ slots: [] as { v: unknown }[], i: 0, owned: false }));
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
    useMemo: (fn: () => unknown) => slot(fn).v,
    useRef: (init: unknown) => slot(() => ({ current: init })).v,
    useEffect: () => {},
    useLayoutEffect: () => {},
  };
});
vi.mock('./todayActions', async (importOriginal) => {
  const real = await importOriginal<typeof import('./todayActions')>();
  return { ...real, recordAnswer: vi.fn(async () => ({ ok: true })) };
});
vi.mock('../sound/sound', async (importOriginal) => {
  const real = await importOriginal<typeof import('../sound/sound')>();
  return { ...real, playCue: vi.fn(), appAudio: vi.fn(() => ({})) };
});
vi.mock('../design/focus', async (importOriginal) => {
  const real = await importOriginal<typeof import('../design/focus')>();
  return { ...real, useFocusOnChange: vi.fn() };
});

const DAY = '2026-12-14';
const card = (key: string): StoredCard => ({
  ...{ key, front: `word ${key}`, back: `meaning ${key}` },
  ...{ tags: [], archived: false, createdAt: 1 },
});
const CARDS = ['k0', 'k1', 'k2', 'k3', 'k4'].map(card);
const POOL = CARDS.map((c) => c.back);

type Game = 'choice' | 'flip' | 'typing' | 'matching';
interface Options {
  game?: Game;
  answered?: string[];
  sound?: boolean;
}
/** Mounts Round over `live`; render() calls it again with the state its handlers have set. */
const mount = (live: StoredCard[], { game = 'choice', answered = [], sound }: Options) => {
  const day: DayRecord = {
    ...{ day: DAY, reviews: live.map((c) => c.key), newCards: [] },
    answered: Object.fromEntries(answered.map((k) => [k, 'right' as const])),
  };
  const props = { day, live, pool: POOL, game, onExit: () => {}, sound };
  hooks.slots = [];
  return () => {
    hooks.i = 0;
    hooks.owned = true;
    try {
      return (Round as unknown as (p: typeof props) => ComponentChildren)(props);
    } finally {
      hooks.owned = false;
    }
  };
};
const button = (tree: ComponentChildren, label: string) =>
  buttons(tree).find((b) => text(b.props.children).trim() === label);
const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};
const saved = () => vi.mocked(recordAnswer).mock.calls.map((call) => call.slice(0, 3));

beforeEach(() => {
  vi.mocked(recordAnswer).mockClear();
  vi.mocked(playCue).mockClear();
  vi.mocked(useFocusOnChange).mockClear();
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 14, 9) });
});
afterEach(() => {
  vi.useRealTimers();
});

// Acceptance, plan.md step 1 and "After plan round 1" item 1. request.md milestone 3 item 2:
// "a right multiple-choice answer counts as Hard" (outcome 'recognised', plan Goal).
const options = (tree: ComponentChildren) =>
  buttons(tree).filter((b) => classes(b).includes('choice__option'));
const lastFocus = () => vi.mocked(useFocusOnChange).mock.calls.at(-1)?.[2];

describe('a multiple-choice pick in a round (plan.md step 1)', () => {
  // plan.md step 1 test "a right pick saves 'recognised' regardless of time"; plan Goal "The 10 s
  // slow rule goes (a right pick is Hard either way)"
  it.each([
    ['at once', 0],
    ['after 11 s', 11_000],
  ])("a right pick made %s saves 'recognised'", async (_, wait) => {
    const render = mount(CARDS.slice(0, 4), {});
    let tree = render();
    vi.advanceTimersByTime(wait);
    const right = options(tree).find((b) => text(b.props.children).includes('meaning k0'));
    expect(right, 'the right option').toBeDefined();
    right!.props.onClick?.();
    tree = render();
    button(tree, 'Next')!.props.onClick?.();
    await flush();
    expect(saved()).toEqual([[DAY, 'k0', 'recognised']]);
  });

  // plan.md step 1 "answerCue unchanged (only wrong sounds wrong)"; "AnswerPanel text unchanged
  // ("Correct!")"
  it('a right pick after 11 s still sounds right and says "Correct!"', () => {
    const render = mount(CARDS.slice(0, 4), { sound: true });
    let tree = render();
    vi.advanceTimersByTime(11_000);
    options(tree)
      .find((b) => text(b.props.children).includes('meaning k0'))!
      .props.onClick?.();
    tree = render();
    expect(vi.mocked(playCue).mock.calls.map((call) => call[0])).toEqual(['right']);
    expect(elements(tree).some((el) => text(el.props.children).includes('Correct!'))).toBe(true);
  });

  // plan.md "After plan round 1" item 1: "`pick` stays an object ... (truthiness checks keep
  // working for option 0). Test: picking option 0 moves focus to Next, a second tap is ignored,
  // Next saves."
  it('picking option 0 moves focus to Next, a second tap is ignored, and Next saves it', async () => {
    const render = mount(CARDS.slice(0, 4), {});
    let tree = render();
    const first = options(tree);
    expect(first).toHaveLength(4);
    const zeroIsRight = text(first[0].props.children).includes('meaning k0');
    first[0].props.onClick?.();
    tree = render();
    expect(lastFocus(), 'focus moves to Next').toBe('[data-focus="next"]');
    options(tree)[1].props.onClick?.(); // the second tap
    tree = render();
    expect(lastFocus()).toBe('[data-focus="next"]');
    // The first pick stands: option 0 is marked as picked (right, or wrong with a shake).
    const zero = classes(options(tree)[0]);
    expect(zero.includes('choice__option--right') || zero.includes('choice__option--wrong')).toBe(
      true,
    );
    if (zeroIsRight) expect(classes(options(tree)[1])).not.toContain('choice__option--wrong');
    button(tree, 'Next')!.props.onClick?.();
    await flush();
    expect(saved()).toEqual([[DAY, 'k0', zeroIsRight ? 'recognised' : 'wrong']]);
  });
});
