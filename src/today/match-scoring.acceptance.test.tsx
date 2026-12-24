import type { ComponentChildren } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFocusOnChange } from '../design/focus';
import { playCue } from '../sound/sound';
import type { DayRecord, StoredCard } from '../storage/db';
import { Round } from './Round';
import { buttons, classes, elements, text } from './testVnodes';
import { recordAnswer } from './todayActions';
import { tapTile, type MatchStep, type TapResult, type Tile } from './matching';
import type { Session } from './session';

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

// Acceptance, plan.md step 2 and "After plan round 1" item 2. plan Goal: "a new Outcome
// `recognised` (→ Hard) for a right multiple-choice pick AND a first-try match (matching is
// recognition too) ... flip self-grade unchanged (Knew it → right/Good, Didn't know → wrong)".

describe('tapTile scoring (plan.md step 2: "matching.ts:137")', () => {
  const session = (keys: string[]): Session => ({
    pending: keys.map((key) => ({ card: card(key), reask: false })),
    missed: 0,
  });
  const board = (keys: string[]): MatchStep => ({ board: keys, matched: [] });
  const tile = (side: Tile['side'], key: string): Tile => ({ side, key });
  const play = (start: MatchStep, s: Session, taps: Tile[]) =>
    taps.reduce((r, t) => tapTile(r.step, s, CARDS, t), { step: start } as TapResult);
  const effect = (r: TapResult) => {
    if ('answer' in r) return `${r.answer.key} ${r.answer.outcome}`;
    return 'defer' in r ? `defer ${r.defer}` : '-';
  };
  const FOUR = ['k0', 'k1', 'k2', 'k3'];

  // plan.md step 2 "a first-try match scores 'recognised'"
  it("a first-try match is 'recognised'", () => {
    const r = play(board(FOUR), session(FOUR), [tile('front', 'k0'), tile('back', 'k0')]);
    expect(effect(r)).toBe('k0 recognised');
  });

  // plan.md step 2 "a miss stays 'wrong'"
  it("a miss is 'wrong'", () => {
    const r = play(board(FOUR), session(FOUR), [tile('front', 'k0'), tile('back', 'k1')]);
    expect(effect(r)).toBe('k0 wrong');
  });

  // plan.md "After plan round 1" item 2: "A forced/deferred match returns `{ defer }` ... unchanged"
  it('a forced match (the only card on the board that counts) is deferred, not scored', () => {
    const r = play(board(FOUR), session(['k0']), [tile('front', 'k0'), tile('back', 'k0')]);
    expect(effect(r)).toBe('defer k0');
  });
});

describe('matching in a round (plan.md step 2)', () => {
  const tileButton = (tree: ComponentChildren, label: string) => {
    const found = buttons(tree)
      .filter((b) => classes(b).includes('match__tile'))
      .filter((b) => text(b.props.children).startsWith(label));
    expect(found, `tile "${label}"`).toHaveLength(1);
    return found[0];
  };
  /** Taps the tiles labelled in turn, re-rendering and letting each tap's save run. */
  const tapAll = async (render: () => ComponentChildren, labels: string[]) => {
    for (const label of labels) {
      tileButton(render(), label).props.onClick?.();
      await flush();
    }
    return render();
  };

  // plan.md step 2 "a first-try match scores 'recognised'"
  it("a first-try match saves 'recognised'", async () => {
    const render = mount(CARDS.slice(0, 4), { game: 'matching' });
    await tapAll(render, ['word k0', 'meaning k0']);
    expect(saved()).toEqual([[DAY, 'k0', 'recognised']]);
  });

  // M13 13.7d (plan review C1): a match whose save fails isn't applied, so the same tap saves it.
  it('a match whose save fails shows the error, stays open and saves when tapped again', async () => {
    const render = mount(CARDS.slice(0, 4), { game: 'matching' });
    vi.mocked(recordAnswer).mockResolvedValueOnce({ ok: false, message: 'Disk full' });
    const failed = await tapAll(render, ['word k0', 'meaning k0']);
    expect(text(failed)).toContain('Disk full');
    expect(classes(tileButton(failed, 'meaning k0'))).not.toContain('match__tile--done');
    const retried = await tapAll(render, ['meaning k0']);
    expect(classes(tileButton(retried, 'meaning k0'))).toContain('match__tile--done');
    expect(text(retried)).not.toContain('Disk full');
    expect(saved()).toEqual([
      [DAY, 'k0', 'recognised'],
      [DAY, 'k0', 'recognised'],
    ]);
  });

  // plan.md step 2 "a miss stays 'wrong'"
  it("a first-try miss saves 'wrong'", async () => {
    const render = mount(CARDS.slice(0, 4), { game: 'matching' });
    await tapAll(render, ['word k0', 'meaning k1']);
    expect(saved()).toEqual([[DAY, 'k0', 'wrong']]);
  });

  // plan.md "After plan round 1" item 2: "A forced/deferred match ... plays as a flip card at the
  // end, self-graded (Knew it → right/Good): unchanged"
  it("a forced card comes back as a flip card, and Knew it saves 'right'", async () => {
    const render = mount(CARDS.slice(0, 4), { game: 'matching', answered: ['k1', 'k2', 'k3'] });
    await tapAll(render, ['word k0', 'meaning k0']);
    expect(saved(), 'the forced match saves nothing').toEqual([]);
    let tree = await tapAll(render, [
      'word k1',
      'meaning k1',
      'word k2',
      'meaning k2',
      'word k3',
      'meaning k3',
    ]);
    const next = elements(tree).find((el) => el.props['data-focus'] === 'next');
    expect(next, "the finished board's button").toBeDefined();
    (next!.props.onClick as () => void)();
    tree = render();
    button(tree, 'Show answer')!.props.onClick?.();
    vi.advanceTimersByTime(2_000);
    tree = render();
    const knewIt = button(tree, 'Knew it');
    expect(knewIt, 'the flip card for k0').toBeDefined();
    knewIt!.props.onClick?.();
    await flush();
    expect(saved()).toEqual([[DAY, 'k0', 'right']]);
  });
  // M7 T2.3a: board matches reach the round's result too (the tap path keeps their outcomes).
  it('a round matched right throughout ends "3 right in a row"', async () => {
    const render = mount(CARDS.slice(0, 3), { game: 'matching' });
    await tapAll(render, ['word k0', 'meaning k0', 'word k1', 'meaning k1']);
    let tree = await tapAll(render, ['word k2', 'meaning k2']);
    expect(saved(), 'two board matches saved').toEqual([
      [DAY, 'k0', 'recognised'],
      [DAY, 'k1', 'recognised'],
    ]);
    const next = elements(tree).find((el) => el.props['data-focus'] === 'next');
    (next!.props.onClick as () => void)();
    tree = render();
    button(tree, 'Show answer')!.props.onClick?.();
    vi.advanceTimersByTime(2_000);
    button(render(), 'Knew it')!.props.onClick?.();
    await flush();
    const wins = elements(render()).filter((el) => classes(el).includes('round-wins__tile--run'));
    expect(wins.map((el) => text(el.props.children).replace(/\s+/g, ' '))).toEqual([
      '3 right in a row',
    ]);
  });
});
