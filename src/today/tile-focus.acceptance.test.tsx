import type { ComponentChildren } from 'preact';
import { describe, expect, it, vi } from 'vitest';
import { useFocusOnChange } from '../design/focus';
import type { DayRecord, StoredCard } from '../storage/db';
import { frontGroups } from './choice';
import { Round } from './Round';
import type { Stage } from './session';
import { elements } from './testVnodes';

// Acceptance, 13.5 plan step 1 ("The focus check reads the step, not the game"): "focus moves to
// Check only after the dealt puzzle's last tile (the `useFocusOnChange` mock's last selector), for
// a letter puzzle and for a sentence". Design table "4 Recall | … Sentence builder (moved here
// from Build …)": the sentence case is played at Recall (stored `hint`), so it needs step 2 too.
// Harness copied from spell-word / sentence-round: Round under a preact/hooks stand-in,
// recordAnswer mocked, useFocusOnChange mocked (its calls are where focus is sent).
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

const word = (front: string, back: string, example?: string): StoredCard => ({
  ...{ key: `front:${front}`, front, back, ...(example ? { example } : {}) },
  ...{ tags: [], archived: false, createdAt: 1 },
});
// "perro" deals 5 letters and its meaning "dog" 3, so focus moving at the wrong count shows.
const PERRO = word('perro', 'dog');
const OTHERS = [word('gato', 'cat'), word('casa', 'house'), word('mesa', 'table')];
const DECK = [PERRO, ...OTHERS, word('libro', 'book')];
const DAY: DayRecord = { day: '2026-12-24', reviews: [], newCards: [], answered: {} };

const mount = (
  games: { stages: Stage[] } | { live: StoredCard[]; game: string },
  day: DayRecord = DAY,
) => {
  const pool = DECK.map((card) => card.back);
  const props = { ...games, day, pool, fronts: frontGroups(DECK), onExit: () => {} };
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
type Render = ReturnType<typeof mount>;
/** Taps the unplaced tray tile labelled `label` (a placed tile is disabled). */
const place = (render: Render, label: string) => {
  const tile = elements(render()).find(
    (el) => el.props['aria-label'] === label && !el.props.disabled,
  );
  expect(tile, `a tile "${label}"`).toBeDefined();
  (tile!.props.onClick as () => void)();
  render();
};
/** Where the latest render sent focus: the mocked useFocusOnChange's last selector. */
const focusTarget = () => vi.mocked(useFocusOnChange).mock.calls.at(-1)?.[2];
const TILE = '[data-focus="tile"]';
const CHECK = '[data-focus="check"]';

/** Places `labels` in order, checking focus stays on a tile until the last, then moves to Check. */
const expectCheckOnlyAtLast = (render: Render, labels: string[]) => {
  render();
  labels.slice(0, -1).forEach((label, i) => {
    place(render, label);
    expect(focusTarget(), `focus after ${i + 1} of ${labels.length} tiles`).toBe(TILE);
  });
  place(render, labels.at(-1)!);
  expect(focusTarget(), `focus after all ${labels.length} tiles`).toBe(CHECK);
};

describe("focus while building moves to Check at the dealt puzzle's last tile (plan step 1)", () => {
  // Guard (passes on base: roundFocus re-derives the same letter puzzle). Plan step 1 "for a letter
  // puzzle"; milestone plan 13.5 "Build plays only Spell the word": "perro" deals 5 letters, so
  // focus stays on the tiles after 3 (the meaning's length) and 4, and moves to Check at 5.
  it('Spell the word "perro" (meaning "dog"): Check only after the fifth letter', () => {
    const live = [PERRO, OTHERS[0]];
    const render = mount({ live, game: 'unscramble' }, { ...DAY, reviews: live.map((c) => c.key) });
    expectCheckOnlyAtLast(
      render,
      ['p', 'e', 'r', 'r', 'o'].map((l) => `Letter ${l}`),
    );
  });
  // 13.5a review: a sentence's tile count is its words (4), not its slots (8 with the spaces and the
  // stop). Sentence builder still plays at Build here; 13.5b moves this case to Recall.
  it('Sentence builder "Veo un perro grande.": Check only after the fourth word', () => {
    const live = [word('perro', 'dog', 'Veo un perro grande.'), OTHERS[0]];
    const render = mount({ live, game: 'unscramble' }, { ...DAY, reviews: live.map((c) => c.key) });
    expectCheckOnlyAtLast(
      render,
      ['Veo', 'un', 'perro', 'grande'].map((w) => `Word ${w}`),
    );
  });
});
