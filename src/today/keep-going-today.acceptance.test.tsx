import type { ComponentChildren, VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { celebrateHaptic } from '../design/haptics';
import type { DayRecord } from '../storage/db';
import type { Stage } from './session';
import { deck, elements, keys, shown, stripAriaHidden } from './fixtures';
import { buttons, byClass, spoken, text, type ButtonNode } from './testVnodes';
import { addExtraRound, type TodayState } from './todayActions';
import { learnMoreMode, screenFor, TodayScreen, TodayView, withDay } from './TodayScreen';

// Acceptance, plan.md step 3 (Today UI) with D3, D6, D7, B1, C2, C3, R2-C1. request.md:7 "Keep
// going" after Day complete, never unticking the day: learn new cards; request.md:31–34 a button
// on a complete Today starts a round of new words, shown as extra rows, while the ring, streak and
// "Day complete!" stay unchanged.
// M16 16.2 (plan v3 Steps 1–2; design :73-75 "Tiles, each with what it does and how long: … Learn 5
// more words"; milestone plan :160 "new-word block 10 → 5"): the button is a tile named "Learn N
// more words", up to 5; the note is "Today stays done." alone. Tiles are found by
// `.keep-going__tile-name` (plan "Size"), not the whole button text.
//
// No DOM: TodayScreen is called as a function under a stand-in for preact/hooks that keeps its
// state and runs its effects (deps-aware) between renders; other components get throwaway state.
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
}));
vi.mock('../design/haptics', () => ({ celebrateHaptic: vi.fn() }));

// The queue (k0, k1) and `answered` are done unless `open` lists a queue card left unanswered.
const dayOf = (extraRounds?: string[][], answered: string[] = [], open: string[] = []) => ({
  ...{ day: '2026-03-10', reviews: ['k0', 'k1'], newCards: [], extraRounds },
  answered: Object.fromEntries(
    ['k0', 'k1', ...answered].filter((k) => !open.includes(k)).map((k) => [k, 'right' as const]),
  ),
});
/** A ready day over k0…k(1 + left): `left` cards are new and in no list unless extraRounds says. */
const today = (left: number, day: DayRecord = dayOf()): TodayState => ({
  ...{ status: 'ready', day, cards: deck(2 + left), streak: 3 },
});
let loaded: TodayState = today(4);

type Props = Parameters<typeof TodayView>[0];
const props = (state: TodayState, extra: Partial<Props> = {}): Props => ({
  ...{ state, onStart: () => {}, onImport: () => {}, onStats: () => {}, onRetry: () => {} },
  ...{ backupDue: false, onBackup: () => {}, onSettings: () => {}, onLearnMore: () => {} },
  ...extra,
});
const html = (state: TodayState, extra: Partial<Props> = {}) =>
  renderToString(<TodayView {...props(state, extra)} />);
// 16.2 plan "Size": a tile by its name (`.keep-going__tile-name`), not the whole button text.
const tileName = (b: ButtonNode) =>
  byClass(b, 'keep-going__tile-name')
    .map((el) => text(el))
    .join('')
    .trim();
const learnButton = (tree: ComponentChildren) =>
  buttons(tree).find((b) => /^Learn \d+ more words?$/.test(tileName(b)));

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

describe('Keep going card (D3, C2)', () => {
  // 16.2 plan Step 1 "Learn takes up to 5 new words (was 10); 'Learn 1 more word' for one"
  it.each([
    ['4 words left', today(4), 'Learn 4 more words'],
    ['12 left (capped at 5)', today(12), 'Learn 5 more words'],
    ['3 left', today(3), 'Learn 3 more words'],
    ['1 left (singular)', today(1), 'Learn 1 more word'],
    ['an extra row finished and 2 left', today(3, dayOf([['k2']], ['k2'])), 'Learn 2 more words'],
  ])('shows on a complete day with %s', (_, state, button) => {
    const tree = TodayView(props(state));
    expect(tileName(learnButton(tree)!)).toBe(button);
    expect(shown(html(state))).toContain('Keep going');
  });

  // Gate 1 answer 2: singular in the line as well as the button. 16.2 plan Step 2: the note is
  // "Today stays done." alone ("The old note sentences (learnNote, PRACTISE_NOTE) go"); the count,
  // singular for one, is the tile's name.
  it.each([
    [5, 'Learn 5 more words'],
    [1, 'Learn 1 more word'],
  ])('says the day stays done and how many words it adds (%i left)', (left, words) => {
    const [card] = elements(html(today(left)), 'keep-going');
    expect(elements(card, 'keep-going__note').map(shown)).toEqual(['Today stays done.']);
    expect(elements(card, 'keep-going__tile-name').map(shown)).toEqual([words]);
  });

  it.each([
    ['no new word and no reviewed word is left', today(0)],
    ['the day is unfinished', today(4, dayOf(undefined, [], ['k1']))],
    ['an extra row is unfinished', today(4, dayOf([['k2']]))],
    ['nothing was due today', { ...today(4), day: { ...dayOf(), reviews: [] } } as TodayState],
  ])('is absent when %s', (_, state) => {
    expect(shown(html(state))).not.toContain('Keep going');
    expect(learnButton(TodayView(props(state)))).toBeUndefined();
  });

  it('calls onLearnMore from its button, and shows an error with the button kept', () => {
    const onLearnMore = vi.fn();
    learnButton(TodayView(props(today(4), { onLearnMore })))?.props.onClick?.();
    expect(onLearnMore).toHaveBeenCalledOnce();
    const markup = html(today(4), { learnError: "Couldn't add words: disk full" });
    expect(markup).toMatch(/role="alert"[^>]*>[^<]*Couldn't add words: disk full/);
    // 16.2 plan Step 1: the tile's name says "Learn 4 more words" (was "Learn 4 new words")
    expect(elements(markup, 'keep-going__tile-name').map(shown)).toContain('Learn 4 more words');
  });
});

describe('extra rows (D6)', () => {
  // k2–k5 finished (matching), k6 k7 open (2 cards: multiple choice); the queue row is done.
  const state = today(6, dayOf([keys(6).slice(2), ['k6', 'k7']], keys(6).slice(2)));

  // M7 T1.5a-2: the extras end the list (no next stop after them).
  it('follow the day rows in the same list, named More new words, heading unchanged', () => {
    const markup = html(state);
    const [list] = elements(markup, 'round-list');
    // M14 14.3b-3: as VoiceOver reads it; the open extra is the round to do now, one button.
    // Level practice LP2 changed (G13): Recognise's done row reads "done, 2 of 2 right" in its
    // games' place (no word to practise here, so not a button).
    expect(shown(stripAriaHidden(list))).toMatch(
      /Recognise — done, 2 of 2 right .*More new words — Matching , done, .*Start More new words — Choice , 2 left, up next$/,
    );
    expect(elements(markup, 'round-row__button')).toHaveLength(1);
    expect(shown(markup)).toContain('Day complete!');
  });
});

describe('Keep going updaters (R2-C1)', () => {
  const day = dayOf([['k2']]);
  it.each([
    ['a ready state takes the new day', today(4), { ...today(4), day }],
    ['a state still loading stays so', undefined, undefined],
    ['an error stays so', { status: 'error', message: 'x' } as const, undefined],
  ])('withDay: %s', (_, state, want) => {
    expect(withDay(state, day)).toEqual(want ?? state);
  });

  it('learnMoreMode opens the extra round only from Today and only with an open round', () => {
    const stats = { screen: 'stats' } as const;
    expect(learnMoreMode({ screen: 'today' }, 1)).toEqual({ screen: 'extra', index: 1 });
    expect(learnMoreMode(stats, 1)).toBe(stats);
    expect(learnMoreMode({ screen: 'today' }, -1)).toEqual({ screen: 'today' });
    // Gate 1 answer 3: Keep going tapped right after a celebration still opens the round
    expect(learnMoreMode({ screen: 'today', celebrate: true }, 0)).toEqual({
      screen: 'extra',
      index: 0,
    });
  });

  it('screenFor opens an extra round by index and falls back to Today past the last', () => {
    const state = today(4, dayOf([['k2'], ['k3', 'k4']]));
    const open = screenFor({ screen: 'extra', index: 1 }, state);
    expect(open.name).toBe('extra-1');
    expect('running' in open && open.running?.round.cards.map((c) => c.key)).toEqual(['k3', 'k4']);
    expect(screenFor({ screen: 'extra', index: 2 }, state)).toEqual({
      name: 'today',
      celebrate: false,
    });
  });
});

describe('TodayScreen Keep going flow (B1, C3, D7)', () => {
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

  it('opens the new round from the button, and leaving it does not celebrate again', async () => {
    const added = dayOf([keys(6).slice(2)]);
    loaded = today(4);
    vi.mocked(addExtraRound).mockResolvedValue({ ok: true, day: added });
    // 16.2 plan Step 1 / "Size": the tile named "Learn 4 more words"
    click((await settle()).screen, (b) => tileName(b) === 'Learn 4 more words');
    const round = await settle();
    expect(addExtraRound).toHaveBeenCalledWith('2026-03-10', expect.any(Number));
    expect(round.key).toBe('extra-0');
    // M4: Round gets the extra round's one stage, new words introduced first
    const [stage] = round.screen.props.stages as Stage[];
    expect([stage.intro, stage.cards.map((c) => c.key)]).toEqual([true, keys(6).slice(2)]);

    loaded = today(4, dayOf([keys(6).slice(2)], keys(6).slice(2)));
    (round.screen.props.onExit as () => void)();
    const back = await settle();
    expect([back.key, back.screen.props.celebrate]).toEqual(['today', false]);
    expect(celebrateHaptic).not.toHaveBeenCalled();
  });

  it('starts an unfinished extra round from its row', async () => {
    loaded = today(4, dayOf([['k2', 'k3']]));
    click((await settle()).screen, (b) => spoken(b).startsWith('Start More new words — '));
    const round = render();
    expect(round.key).toBe('extra-0');
    expect((round.screen.props.stages as Stage[])[0].cards.map((c) => c.key)).toEqual(['k2', 'k3']);
  });

  it('keeps Today and shows the message when adding words fails', async () => {
    loaded = today(4);
    vi.mocked(addExtraRound).mockResolvedValue({ ok: false, message: "Couldn't add: boom" });
    // 16.2 plan Step 1 / "Size": the tile named "Learn 4 more words"
    click((await settle()).screen, (b) => tileName(b) === 'Learn 4 more words');
    const after = await settle();
    expect([after.key, after.screen.props.learnError]).toEqual(['today', "Couldn't add: boom"]);
    // Code review r1: leaving Today (Stats, then Back) drops the error, so it isn't announced again
    (after.screen.props.onStats as () => void)();
    const stats = await settle();
    expect(stats.key).toBe('stats');
    (stats.screen.props.onBack as () => void)();
    const back = await settle();
    expect([back.key, back.screen.props.learnError]).toEqual(['today', undefined]);
  });
});
