import type { ComponentChildren } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { tapTile, type MatchStep, type TapResult, type Tile } from './matching';
import { Round } from './Round';
import type { Session } from './session';
import { buttons, classes, text } from './testVnodes';
import { recordAnswer } from './todayActions';

// Acceptance, M13 13.3 plan.md step 3 "A first-try matching miss saves the tile picked": Round is
// driven without a DOM, as in match-scoring.acceptance.test.tsx (a stand-in for preact/hooks keeps
// Round's own state between calls); saves (todayActions), tones and focus are the seams.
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
// A back-to-front card on a board (unit level only: matching plays new words, never rev:): gato/cat
// asked back to front, so its back tile shows its word's front, "gato".
const REVERSE: StoredCard = { ...card('id:9'), key: 'rev:id:9', front: 'cat', back: 'gato' };

beforeEach(() => {
  vi.mocked(recordAnswer).mockClear();
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 14, 9) });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('tapTile on a miss (plan.md step 3)', () => {
  const session = (keys: string[], reask = false): Session => ({
    pending: keys.map((key) => ({ card: card(key), reask })),
    missed: 0,
  });
  const board = (keys: string[]): MatchStep => ({ board: keys, matched: [] });
  const tile = (side: Tile['side'], key: string): Tile => ({ side, key });
  const play = (cards: StoredCard[], s: Session, keys: string[], taps: Tile[]) =>
    taps.reduce((r, t) => tapTile(r.step, s, cards, t), { step: board(keys) } as TapResult);
  const answerOf = (r: TapResult) => ('answer' in r ? r.answer : undefined);
  const FOUR = ['k0', 'k1', 'k2', 'k3'];

  // plan.md step 3 "`TapResult.answer` gains `picked` on a miss: `{ side: backSide(back), text:
  // <back card>.back }`"; Facts "the other tile is a back ... shown as `card.back`"
  it('a first-try miss answers for the front tile with picked: side back, the back tile shown', () => {
    const r = play(CARDS, session(FOUR), FOUR, [tile('front', 'k0'), tile('back', 'k1')]);
    expect(answerOf(r)).toEqual({
      key: 'k0',
      outcome: 'wrong',
      picked: { side: 'back', text: 'meaning k1' },
    });
  });

  // plan.md Facts "charges a scoring miss to the front tile's card ... the other tile is a back":
  // the same when the back tile is tapped first
  it('a back tile tapped first, then a front: picked is still the back tile', () => {
    const r = play(CARDS, session(FOUR), FOUR, [tile('back', 'k1'), tile('front', 'k0')]);
    expect(answerOf(r)).toEqual({
      key: 'k0',
      outcome: 'wrong',
      picked: { side: 'back', text: 'meaning k1' },
    });
  });

  // plan.md step 3 "Tests: `tapTile` miss → answer with picked (forward and `rev:` back tiles)";
  // `backSide`: "`rev:` → `front`"
  it("a miss on a rev: card's back tile: picked side front, its text as shown", () => {
    const cards = [...CARDS.slice(0, 3), REVERSE];
    const keys = ['k0', 'k1', 'k2', 'rev:id:9'];
    const r = play(cards, session(keys), keys, [tile('front', 'k0'), tile('back', 'rev:id:9')]);
    expect(answerOf(r)).toEqual({
      key: 'k0',
      outcome: 'wrong',
      picked: { side: 'front', text: 'gato' },
    });
  });

  // plan.md step 3 "a non-scoring miss (filler, second try) saves nothing" (GUARD)
  it('a miss on a filler (not a first-pass card) answers nothing', () => {
    const r = play(CARDS, session(['k1', 'k2', 'k3']), FOUR, [
      tile('front', 'k0'),
      tile('back', 'k1'),
    ]);
    expect(answerOf(r)).toBeUndefined();
  });

  // plan.md step 3 "a non-scoring miss (... second try) saves nothing" (GUARD)
  it('a second try (the card awaits its re-ask) answers nothing', () => {
    const r = play(CARDS, session(FOUR, true), FOUR, [tile('front', 'k0'), tile('back', 'k1')]);
    expect(answerOf(r)).toBeUndefined();
  });

  // plan.md step 3 "a match has no picked" (GUARD)
  it('a first-try match answers with no picked', () => {
    const r = play(CARDS, session(FOUR), FOUR, [tile('front', 'k0'), tile('back', 'k0')]);
    const answer = answerOf(r);
    expect(answer).toMatchObject({ key: 'k0', outcome: 'recognised' });
    expect(Object.keys(answer ?? {})).not.toContain('picked');
  });
});

describe('matching in a round saves the tile picked (plan.md step 3)', () => {
  const mount = (live: StoredCard[]) => {
    const day: DayRecord = {
      day: DAY,
      reviews: live.map((c) => c.key),
      newCards: [],
      answered: {},
    };
    const props = { day, live, pool: POOL, game: 'matching' as const, onExit: () => {} };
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
  const flush = async () => {
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
  };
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
  };
  /** Each save: its card key, outcome and the picked argument (recordAnswer's 5th). */
  const logged = () => vi.mocked(recordAnswer).mock.calls.map((c) => [c[1], c[2], c[4]]);

  // plan.md step 3 "through `Round` ... a first-try miss calls the save with `picked` `{ side:
  // 'back', text: <other tile's back> }` — so `tapOnce`'s wiring is tested"
  it('a first-try miss saves picked: side back, the back tile as shown', async () => {
    const render = mount(CARDS.slice(0, 4));
    await tapAll(render, ['word k0', 'meaning k1']);
    expect(logged()).toEqual([['k0', 'wrong', { side: 'back', text: 'meaning k1' }]]);
  });

  // plan.md step 3 "a non-scoring miss (filler, second try) saves nothing": k0's second try
  it('a second try on the same card saves nothing more', async () => {
    const render = mount(CARDS.slice(0, 4));
    await tapAll(render, ['word k0', 'meaning k1', 'word k0', 'meaning k2']);
    expect(logged()).toEqual([['k0', 'wrong', { side: 'back', text: 'meaning k1' }]]);
  });

  // plan.md step 3 "a match has no picked"; milestone plan "a first-try matching miss save[s]
  // `picked`" (only a miss) (GUARD)
  it('a first-try match saves no picked', async () => {
    const render = mount(CARDS.slice(0, 4));
    await tapAll(render, ['word k0', 'meaning k0']);
    expect(logged()).toEqual([['k0', 'recognised', undefined]]);
  });
});
