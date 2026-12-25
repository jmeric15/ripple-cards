import type { ComponentChildren, VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { celebrateHaptic } from '../design/haptics';
import type { Schedule } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { deck, elements, shown } from './fixtures';
import * as roundsModule from './rounds';
import { buttons, byClass, classes, text, type ButtonNode } from './testVnodes';
import { addExtraRound, type TodayState } from './todayActions';
import { screenFor, TodayScreen, TodayView } from './TodayScreen';

// Acceptance, plan.md step 2 (weak pick + Today) with D1, D2, D3. request.md:7 "Keep going" after
// Day complete, never unticking the day: ... or practise weak cards; request.md:18 "Practise weak
// cards (most-missed/least-stable, choice then typing, no schedule change)"; request.md:30–33 the
// Keep going card gets a second button that starts a practice round of the weakest reviewed words.
//
// No DOM: TodayScreen is called as a function under a stand-in for preact/hooks that keeps its
// state and runs its effects (deps-aware) between renders (pattern from
// keep-going-today.acceptance.test.tsx).
// M16 16.2 (plan v3 Step 2; design :73-75 "Tiles, each with what it does and how long"): Learn and
// Practise become tiles under "Today stays done."; their what-lines replace the note's sentences.
// Tiles are found by `.keep-going__tile-name` (plan "Size"), not the whole button text.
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
vi.mock('./todayActions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./todayActions')>()),
  loadToday: vi.fn(async () => loaded),
  addExtraRound: vi.fn(),
  recordAnswer: vi.fn(),
}));
vi.mock('../design/haptics', () => ({ celebrateHaptic: vi.fn() }));

// --- the plan's new exports, looked up so a missing one fails its own test -------------------
type WeakCards = (cards: StoredCard[], size: number) => StoredCard[];
type PracticeAt = (
  state: TodayState | undefined,
  size: number,
) => { day: DayRecord; cards: StoredCard[]; pool: string[] } | undefined;
const weakCards: WeakCards = (cards, size) => {
  const fn = (roundsModule as unknown as { weakCards?: WeakCards }).weakCards;
  expect(fn, 'rounds.ts exports weakCards').toBeTypeOf('function');
  return fn!(cards, size);
};
const practiceAt: PracticeAt = (state, size) => {
  const fn = (roundsModule as unknown as { practiceAt?: PracticeAt }).practiceAt;
  expect(fn, 'rounds.ts exports practiceAt').toBeTypeOf('function');
  return fn!(state, size);
};

// --- fixtures ----------------------------------------------------------------------------------
const DAY = Date.UTC(2026, 2, 10);
const sched = (stability: number, lapses = 0): Schedule => ({
  ...{ due: DAY, lastReview: DAY - 86_400_000, difficulty: 5, reps: 3 },
  ...{ stability, lapses },
});
const scheduled = (key: string, stability: number, lapses = 0, archived = false): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived, createdAt: 1 },
  schedule: sched(stability, lapses),
});
/** `cards` with a schedule ([stability, lapses]) on the keys `schedules` names. */
const withSchedules = (cards: StoredCard[], schedules: Record<string, [number, number?]>) =>
  cards.map((c) => (c.key in schedules ? { ...c, schedule: sched(...schedules[c.key]) } : c));
const keysOf = (cards: StoredCard[] | undefined) => cards?.map((c) => c.key);

// As keep-going-today.acceptance.test.tsx: the queue (k0, k1) and `answered` are done unless
// `open` lists a queue card left unanswered.
const dayOf = (extraRounds?: string[][], answered: string[] = [], open: string[] = []) => ({
  ...{ day: '2026-03-10', reviews: ['k0', 'k1'], newCards: [], extraRounds },
  answered: Object.fromEntries(
    ['k0', 'k1', ...answered].filter((k) => !open.includes(k)).map((k) => [k, 'right' as const]),
  ),
});
/**
 * A ready day over k0…k(1 + left): `left` cards are new. `reviewed` puts a schedule
 * ([stability, lapses]) on those keys, so they are weak-word candidates.
 */
const today = (
  left: number,
  reviewed: Record<string, [number, number?]> = {},
  day: DayRecord = dayOf(),
): TodayState => ({
  ...{ status: 'ready', day, cards: withSchedules(deck(2 + left), reviewed), streak: 3 },
});
// k0 and k1, the day's reviews, as they'd be after being reviewed: k1 is the weaker.
const REVIEWED: Record<string, [number, number?]> = { k0: [5], k1: [2] };
let loaded: TodayState = today(0, REVIEWED);

type Props = Parameters<typeof TodayView>[0];
const props = (state: TodayState, extra: Partial<Props> = {}): Props => ({
  ...{ state, onStart: () => {}, onImport: () => {}, onStats: () => {}, onRetry: () => {} },
  ...{ backupDue: false, onBackup: () => {}, onSettings: () => {}, onLearnMore: () => {} },
  ...extra,
});
const html = (state: TodayState, extra: Partial<Props> = {}) =>
  renderToString(<TodayView {...props(state, extra)} />);
const card = (state: TodayState, extra: Partial<Props> = {}) =>
  shown(elements(html(state, extra), 'keep-going')[0] ?? '');
// 16.2 plan Step 1: "Learn 5 more words" (was "Learn N new words"); "Practise N weak words" stays.
const LEARN = /^Learn \d+ more words?$/;
const PRACTISE = /^Practise \d+ weak words?$/;
// 16.2 plan "Size": a tile by its name (`.keep-going__tile-name`), not the whole button text.
const tileName = (b: ButtonNode | undefined) =>
  byClass(b, 'keep-going__tile-name')
    .map((el) => text(el))
    .join('')
    .trim();
const findButton = (tree: ComponentChildren, label: RegExp) =>
  buttons(tree).find((b) => label.test(tileName(b)));
const learnButton = (state: TodayState, extra: Partial<Props> = {}) =>
  findButton(TodayView(props(state, extra)), LEARN);
const practiseButton = (state: TodayState, extra: Partial<Props> = {}) =>
  findButton(TodayView(props(state, extra)), PRACTISE);

// D2 lines. 16.2 plan Step 2: the note is "Today stays done." alone whichever tiles show ("The old
// note sentences (learnNote, PRACTISE_NOTE) go; the what-lines carry them").
const NOTE = 'Today stays done.';
const noteOf = (state: TodayState) =>
  elements(elements(html(state), 'keep-going')[0] ?? '', 'keep-going__note').map(shown);
const tileNames = (state: TodayState) =>
  elements(elements(html(state), 'keep-going')[0] ?? '', 'keep-going__tile-name').map(shown);

beforeEach(() => {
  vi.stubGlobal('localStorage', undefined); // default settings
  vi.stubGlobal('document', {
    visibilityState: 'visible',
    addEventListener() {},
    removeEventListener() {},
  });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
});
afterEach(() => {
  hooks.cleanups.splice(0).forEach((stop) => stop());
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('weakCards (plan step 2, D1)', () => {
  // D1 "lowest stability first ('least-stable'), ties most lapses first ('most-missed'), then key"
  // M12 10.4: slipping words (2+ lapses, not learnt) lead; the rest keep D1's order.
  it('orders slipping words first, then by stability ascending, lapses descending, key', () => {
    const cards = [
      scheduled('a', 3, 0),
      scheduled('d', 1, 0),
      scheduled('c', 3, 2),
      scheduled('b', 1, 0),
      scheduled('e', 0.5, 0),
      scheduled('f', 1, 4),
      scheduled('g', 1, 1), // one lapse, not slipping: before b and d on the lapses tie
    ];
    expect(keysOf(weakCards(cards, 12))).toEqual(['f', 'c', 'e', 'g', 'b', 'd', 'a']);
  });

  // D1 "active cards with a schedule (answered at least once)"
  it('skips archived cards and new cards with no schedule', () => {
    const cards = [
      scheduled('a', 2),
      scheduled('b', 0.1, 5, true), // archived, though the weakest
      ...deck(2), // k0, k1: new, no schedule
    ];
    expect(keysOf(weakCards(cards, 8))).toEqual(['a']);
  });

  // D1 "at most Cards per round" (now KEEP_GOING_SIZE, 8)
  it.each([
    [8, 10, 8],
    [5, 10, 5],
    [12, 3, 3],
    [8, 1, 1],
  ])('at size %i, %i reviewed words give %i', (size, n, want) => {
    const cards = Array.from({ length: n }, (_, i) =>
      scheduled(`w${String(i).padStart(2, '0')}`, i + 1),
    );
    const weak = weakCards(cards, size);
    expect(weak).toHaveLength(want);
    // the weakest, in order
    expect(keysOf(weak)).toEqual(keysOf(cards.slice(0, want)));
  });

  it('is empty when no card has been reviewed', () => {
    expect(weakCards(deck(4), 8)).toEqual([]);
    expect(weakCards([], 8)).toEqual([]);
  });
});

describe('practiceAt (plan step 2, D3)', () => {
  // D3 "practiceAt(state, size) = { day, cards: weakCards(cards, size), pool: backPool(cards) }"
  it('gives the day, the weak words and the whole deck pool', () => {
    const state = today(2, REVIEWED);
    const found = practiceAt(state, 8);
    expect(found && { ...found, cards: keysOf(found.cards) }).toEqual({
      day: state.status === 'ready' && state.day,
      cards: ['k1', 'k0'],
      words: state.status === 'ready' && state.cards, // M13 13.7c-1: poolsOf's open words
      pool: ['back k0', 'back k1', 'back k2', 'back k3'],
      // M11 9.1d: reverse cards' answers, by deck and meaning.
      fronts: {
        'my words\nback k0': ['k0'],
        'my words\nback k1': ['k1'],
        'my words\nback k2': ['k2'],
        'my words\nback k3': ['k3'],
      },
    });
  });

  // D1 "Cards answered today are included (plan-review C1)": k0 and k1 are answered in dayOf()
  it('includes words answered today', () => {
    const state = today(0, REVIEWED);
    expect(state.status === 'ready' && Object.keys(state.day!.answered)).toEqual(['k0', 'k1']);
    expect(keysOf(practiceAt(state, 8)?.cards)).toEqual(['k1', 'k0']);
  });

  it('caps the words at the size it is given', () => {
    expect(keysOf(practiceAt(today(0, REVIEWED), 1)?.cards)).toEqual(['k1']);
  });

  // D3 "(undefined when not ready or no weak word)"
  it.each([
    ['a state still loading', undefined],
    ['an error state', { status: 'error', message: 'x' } as const],
    ['a deck with no reviewed word', today(2)],
  ])('is undefined for %s', (_, state) => {
    expect(practiceAt(state, 8)).toBeUndefined();
  });
});

describe('screenFor practice (plan step 2, D3)', () => {
  // D3 "Mode { screen: 'practice'; size: number }; screenFor → practiceAt(state, size) → screen
  // name practice"
  it('opens the practice screen over the weak words', () => {
    const mode = { screen: 'practice', size: 8 } as unknown as Parameters<typeof screenFor>[0];
    const open = screenFor(mode, today(0, REVIEWED));
    expect(open.name).toBe('practice');
  });

  it('falls back to Today when no weak word is left', () => {
    const mode = { screen: 'practice', size: 8 } as unknown as Parameters<typeof screenFor>[0];
    expect(screenFor(mode, today(2))).toEqual({ name: 'today', celebrate: false });
  });
});

describe('Keep going card with Practise (plan step 2, D2)', () => {
  // D2 "when only Practise shows, 'Today stays done. Practise the words you find hardest; nothing
  // is saved.'"; plan step 2 "a case with scheduled cards showing Practise only (r1 a-N)"
  it('shows Practise only when no new word is left but reviewed words are', () => {
    const state = today(0, REVIEWED);
    // 16.2 plan Step 2: title, "Today stays done.", one tile (was the D2 Practise-only sentence)
    expect(card(state)).toMatch(/^Keep going /);
    expect(noteOf(state)).toEqual([NOTE]);
    expect(tileNames(state)).toEqual(['Practise 2 weak words']);
    expect(learnButton(state)).toBeUndefined();
    expect(tileName(practiseButton(state))).toBe('Practise 2 weak words');
  });

  // D2 "Each button only when its list is non-empty. Line under the title: as now when Learn
  // shows" (only Learn: no reviewed word)
  it('shows Learn only, with the PR 5 line, when no word has been reviewed', () => {
    const state = today(4);
    // 16.2 plan Steps 1–2: "Today stays done." and one tile, "Learn 4 more words" (was the PR 5
    // line and "Learn 4 new words")
    expect(card(state)).toMatch(/^Keep going /);
    expect(noteOf(state)).toEqual([NOTE]);
    expect(tileNames(state)).toEqual(['Learn 4 more words']);
    expect(practiseButton(state)).toBeUndefined();
  });

  // D2 "When both, the PR 5 line plus ' Or practise the words you find hardest; nothing is
  // saved.' Practise is btn btn--secondary btn--block (teal), under Learn."
  it('shows both, Learn then Practise, with both lines', () => {
    const state = today(4, REVIEWED);
    // 16.2 plan Step 2 "a KeepGoingTile per offer (Learn when words > 0, then Practise when weak >
    // 0)" under "Today stays done." (was the PR 5 line plus " Or practise …")
    expect(noteOf(state)).toEqual([NOTE]);
    expect(tileNames(state)).toEqual(['Learn 4 more words', 'Practise 2 weak words']);
    const all = buttons(TodayView(props(state)));
    const learn = all.findIndex((b) => LEARN.test(tileName(b)));
    const practise = all.findIndex((b) => PRACTISE.test(tileName(b)));
    expect(learn).toBeGreaterThanOrEqual(0);
    expect(practise).toBeGreaterThan(learn);
  });

  // M7 T1.2: outlined (ghost), not teal: teal is for progress. 16.2 plan Step 2 (r1 F3): the guard
  // retires to a tile check: "The tile isn't a `.btn` … it keeps the outlined look with its 2px
  // border" (keep-going-tiles.acceptance checks that border).
  it('styles Practise as a Keep going tile, not a .btn', () => {
    const button = practiseButton(today(4, REVIEWED)) as unknown as VNode<{ class?: string }>;
    expect(button, 'the Practise button').toBeDefined();
    expect(classes(button as never)).toContain('keep-going__tile');
    expect(classes(button as never)).not.toContain('btn');
  });

  // request.md:30–31 "a practice round of the weakest reviewed words"; D1 "at most 8 (was Cards per
  // round) ... N = its length", 10 since M6; button "Practise 1 weak word" singular (brief)
  it.each([
    ['1 reviewed word (singular)', { k0: [3] }, 'Practise 1 weak word'],
    ['2 reviewed words', REVIEWED, 'Practise 2 weak words'],
    ['12 reviewed (capped at 10)', 'all', 'Practise 10 weak words'],
  ] as const)('counts %s', (_, reviewed, want) => {
    const schedules =
      reviewed === 'all'
        ? Object.fromEntries(deck(12).map((c, i) => [c.key, [i + 1] as [number]]))
        : (reviewed as Record<string, [number]>);
    const state = today(10, schedules);
    // 16.2 plan "Size": the tile's name, not the whole button text
    expect(tileName(practiseButton(state))).toBe(want);
  });

  // D2 "the Keep going card shows on a complete day when no extra round is open and EITHER ..."
  it.each([
    ['no new word and no reviewed word is left', today(0)],
    ['the day is unfinished', today(0, REVIEWED, dayOf(undefined, [], ['k1']))],
    ['an extra row is unfinished', today(2, REVIEWED, dayOf([['k2']]))],
    [
      'nothing was due today',
      { ...today(0, REVIEWED), day: { ...dayOf(), reviews: [] } } as TodayState,
    ],
  ])('is absent, Practise too, when %s', (_, state) => {
    expect(shown(html(state))).not.toContain('Keep going');
    expect(practiseButton(state)).toBeUndefined();
    expect(learnButton(state)).toBeUndefined();
  });

  // request.md:7 "never unticking the day": the Practise offer leaves Day complete as it was
  it('leaves "Day complete!" as it was', () => {
    const markup = html(today(0, REVIEWED));
    expect(shown(markup)).toContain('Day complete!');
  });
});

describe('TodayScreen Practise flow (plan step 2, D3, r1 c-C2)', () => {
  type Shown = VNode<Record<string, unknown>>;
  const render = () => {
    hooks.i = 0;
    hooks.owned = true;
    let tree: Shown;
    try {
      tree = (TodayScreen as () => Shown)();
    } finally {
      hooks.owned = false;
    }
    hooks.effects.splice(0).forEach((run) => run());
    return { key: tree.props.name, screen: tree.props.children as Shown };
  };
  const settle = async () => {
    for (let n = 0; n < 3; n++) {
      render();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    return render();
  };
  const click = (view: Shown, label: (b: ButtonNode) => boolean) => {
    const button = buttons(TodayView(view.props as unknown as Props)).find(label);
    if (!button) throw new Error('no such button');
    button.props.onClick?.();
  };
  beforeEach(() => {
    hooks.slots = [];
  });

  // D3 "one tap sets the Mode" → screen practice; plan step 2 "Practise opens screen practice
  // whose Round element has practice: true and the weak cards"; "TodayScreen passes practice and
  // game 'choice' to Round"; D4 "No intro"; request.md:32–33 nothing stored (no extra round added)
  it('opens a practice round of the weak words at once, adding nothing', async () => {
    loaded = today(0, REVIEWED);
    click((await settle()).screen, (b) => PRACTISE.test(tileName(b)));
    const round = render();
    expect(round.key).toBe('practice');
    const p = round.screen.props;
    expect(p.practice).toBe(true);
    expect(p.game).toBe('choice');
    expect(p.intro).toBeFalsy();
    expect(keysOf(p.live as StoredCard[])).toEqual(['k1', 'k0']);
    expect(addExtraRound).not.toHaveBeenCalled();
  });

  // D3 "Leaving goes back to Today without the celebrate flag (backToToday)"; plan step 2
  // "leaving it doesn't celebrate"
  it('leaving it goes back to Today without celebrating', async () => {
    loaded = today(0, REVIEWED);
    click((await settle()).screen, (b) => PRACTISE.test(tileName(b)));
    const round = await settle();
    expect(round.key).toBe('practice');
    (round.screen.props.onExit as () => void)();
    const back = await settle();
    expect([back.key, back.screen.props.celebrate]).toEqual(['today', false]);
    expect(celebrateHaptic).not.toHaveBeenCalled();
  });
});

// Plan step 2: PR 5's "is absent when no new word is left" (keep-going-today.acceptance.test.tsx)
// is reworded to "no new word and no reviewed word" — its fixtures have no schedule. The reworded
// case is the first row of "is absent, Practise too, when ..." above; see index.md.
