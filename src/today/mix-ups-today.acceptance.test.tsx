import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import type { ComponentChildren, VNode } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { celebrateHaptic } from '../design/haptics';
import { getDb } from '../storage/connection';
import { openRippleDb, type DayRecord, type ReviewEntry, type StoredCard } from '../storage/db';
import type { MixUp } from './mixUps';
import { Round } from './Round';
import type { Stage } from './session';
import { buttons, byClass, classes, elements, text, type ButtonNode } from './testVnodes';
import { readMixUps, recordAnswer, type TodayState } from './todayActions';
import { TodayScreen, TodayView } from './TodayScreen';

// Acceptance, M16 16.6, plan v2 Step 3 end to end: the log's picks → the tile → the round → back,
// through TodayScreen, Round and fake-indexeddb, with the real loadToday and readMixUps (spied on).
// Sources: design ripple-m13-16-design.md:76 "pairs you confuse, from recorded wrong picks; saves
// nothing"; milestone plan ripple-m13-16-plan.md:171-172 "Practice (saves nothing): each pair's
// words as Multiple choice with the other's meaning among the options", :264 (D8) "picked twice in
// 30 days"; plan.md:103-106 (the effect calls readMixUps(day, openCards(state)); "a failed read
// leaves no pairs (no tile); a round's end reloads the state, so today's picks count on return"),
// :111-114 (Round with mixUpStages, practice, partners, title "Words you mix up"; back to Today
// without a celebration), :146-150 (the tests asked for), :182-187 (v2 F1 re-read, a late result
// dropped, a paused deck; F11 the rejection caught), :35-37 (16.5 handoff), :174-175 (v2 F7).
// No DOM: TodayScreen and Round are called as functions under a stand-in for preact/hooks that keeps
// each one's state in its own slots and runs TodayScreen's effects, cleanups first, after each
// render (as review-ahead-today.acceptance). Taps call onClick.
const hooks = vi.hoisted(() => ({
  ...{ slots: [] as { v: unknown }[], i: 0, owned: false, effectsOn: true },
  ...{ effects: [] as (() => void)[], cleanups: [] as (() => void)[] },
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
    if (!hooks.owned || !hooks.effectsOn) return;
    if (deps && s.v.deps?.every((d, i) => Object.is(d, deps[i]))) return;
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
vi.mock('./todayActions', async (importOriginal) => {
  const real = await importOriginal<typeof import('./todayActions')>();
  return { ...real, readMixUps: vi.fn(real.readMixUps), recordAnswer: vi.fn(real.recordAnswer) };
});
vi.mock('../sound/sound', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../sound/sound')>()),
  ...{ playCue: vi.fn(), appAudio: vi.fn(() => ({})) },
}));
vi.mock('../design/focus', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../design/focus')>()),
  useFocusOnChange: vi.fn(),
}));
vi.mock('../design/haptics', () => ({ celebrateHaptic: vi.fn() }));

// --- fixtures: seven reviewed words due next month (not ahead, not overdue) --------------------
const DAY = '2026-03-10';
const LATER = Date.UTC(2026, 3, 20, 9);
const word = (key: string, front: string, back: string, deck?: string): StoredCard => ({
  ...{
    key: `id:${key}`,
    front,
    back,
    tags: [],
    archived: false,
    createdAt: 1,
    ...(deck && { deck }),
  },
  schedule: {
    due: LATER,
    lastReview: LATER - 30 * 86_400_000,
    stability: 30,
    difficulty: 5,
    reps: 3,
    lapses: 0,
  },
});
// T0 is today's review, answered: the day is complete. KIT is in its own deck, Russian.
const T0 = word('t0', 'день', 'day');
const [KIT, KOT] = [word('kit', 'кит', 'whale', 'Russian'), word('kot', 'кот', 'cat')];
const [DOM, DYM] = [word('dom', 'дом', 'house'), word('dym', 'дым', 'smoke')];
const WORDS = [T0, KIT, KOT, DOM, DYM, word('les', 'лес', 'forest'), word('mir', 'мир', 'peace')];
const ANSWERS = Object.fromEntries(WORDS.map((w) => [w.front, w.back])); // question → right option
const TODAY_RECORD: DayRecord = {
  ...{ day: DAY, reviews: [T0.key], newCards: [], answered: { [T0.key]: 'recognised' } },
  ...{ games: { [T0.key]: 'choice' }, stepsAtStart: 0, complete: true },
};
const wrong = (cardKey: string, text: string, day: string): ReviewEntry => ({
  ...{ cardKey, day, at: Date.parse(`${day}T09:00:00Z`), outcome: 'wrong' },
  picked: { side: 'back', text },
});
// дым answered "house" (дом's meaning) three times, кот answered "whale" (кит's) twice: two pairs,
// дом/дым first (most picks), each MixUp's words in key order.
const DYM_PICKS = ['2026-03-07', '2026-03-08', '2026-03-09'].map((d) => wrong(DYM.key, 'house', d));
const KOT_PICKS = ['2026-03-08', '2026-03-09'].map((d) => wrong(KOT.key, 'whale', d));
const MIX = 'Words you mix up';
const PRACTISE_ALL = 'Practise 7 weak words';

let settings: Record<string, unknown> = {};
const seed = async (log: ReviewEntry[]) => {
  const db = await getDb();
  for (const card of WORDS) await db.put('cards', card);
  for (const entry of log) await db.add('reviewLog', entry);
  await db.put('days', TODAY_RECORD);
};
// Read through a second connection, as review-ahead-today.acceptance does.
const stored = async () => {
  const db = await openRippleDb();
  const all = await Promise.all([db.getAll('cards'), db.getAll('days'), db.getAll('reviewLog')]);
  db.close();
  return all;
};

// --- driving TodayScreen and Round -------------------------------------------------------------
type Shown = VNode<Record<string, unknown>>;
let screenSlots: { v: unknown }[] = [];
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};
const renderScreen = () => {
  Object.assign(hooks, { slots: screenSlots, i: 0, owned: true });
  let tree: Shown;
  try {
    tree = (TodayScreen as () => Shown)();
  } finally {
    hooks.owned = false;
  }
  hooks.effects.splice(0).forEach((run) => run());
  return { key: tree.props.name as string, screen: tree.props.children as Shown };
};
/** Renders until Today shows a loaded day (or another screen shows). */
const settle = async () => {
  for (let n = 0; n < 200; n += 1) {
    const now = renderScreen();
    const state = now.screen.props.state as TodayState | undefined;
    if (now.key !== 'today' || state?.status === 'ready') return renderScreen();
    await tick();
  }
  throw new Error('Today never loaded');
};
/** Today loaded, the latest read of the pairs landed (or failed), and Today drawn again. */
const openToday = async () => {
  await settle();
  await Promise.allSettled([vi.mocked(readMixUps).mock.results.at(-1)?.value]);
  await flush();
  return renderScreen().screen;
};
const nameOf = (b: ButtonNode) =>
  byClass(b, 'keep-going__tile-name').map((el) => text(el).trim())[0];
const tiles = (today: Shown) =>
  buttons(TodayView(today.props as unknown as Parameters<typeof TodayView>[0])).filter((b) =>
    nameOf(b),
  );
const tileNames = (today: Shown) => tiles(today).map(nameOf);
/** Taps the tile called `name` on Today; the screen it opens. */
const tapTile = (today: Shown, name: string) => {
  const tile = tiles(today).find((b) => nameOf(b) === name);
  expect(tile, `the ${name} tile`).toBeDefined();
  tile!.props.onClick?.();
  return renderScreen().screen;
};
/** Mounts a Round element with its own hook slots (its effects don't run). */
const mountRound = (element: Shown) => {
  expect(element.type).toBe(Round);
  const slots: { v: unknown }[] = [];
  return () => {
    Object.assign(hooks, { slots, i: 0, owned: true, effectsOn: false });
    try {
      return (element.type as (p: object) => ComponentChildren)(element.props);
    } finally {
      Object.assign(hooks, { owned: false, effectsOn: true });
    }
  };
};
type Render = ReturnType<typeof mountRound>;
const button = (tree: ComponentChildren, label: string) =>
  buttons(tree).find((b) => text(b.props.children).trim() === label);
/** Taps `label` a moment after it shows (Next waits out a double tap). */
const tap = async (render: Render, label: string) => {
  const found = button(render(), label);
  expect(found, `a ${label} button`).toBeDefined();
  vi.setSystemTime(Date.now() + 1000);
  found!.props.onClick?.();
  await flush();
};
const asked = (tree: ComponentChildren) =>
  text(elements(tree).find((el) => el.props['data-focus'] === 'question')?.props.children);
const options = (tree: ComponentChildren) =>
  buttons(tree)
    .filter((b) => classes(b).includes('choice__option'))
    .map((b) => text(b).trim());
/** Picks the option reading `label` on the question shown, then taps Next. */
const pick = async (render: Render, label: string) => {
  expect(options(render()), `options for "${asked(render())}"`).toContain(label);
  await tap(render, label);
  await tap(render, 'Next');
};
const proc = (globalThis as unknown as { process: NodeEvents }).process;
type NodeEvents = Record<
  'on' | 'off',
  (event: string, listener: (reason: unknown) => void) => void
>;

beforeEach(() => {
  vi.stubEnv('TZ', 'UTC');
  vi.useFakeTimers({ now: Date.UTC(2026, 2, 10, 12), toFake: ['Date'] });
  vi.stubGlobal('indexedDB', new IDBFactory());
  settings = { autoAdvance: false, welcomed: true };
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => (key === 'ripple.settings' ? JSON.stringify(settings) : null),
    setItem: () => {},
    removeItem: () => {},
  });
  const doc = { addEventListener() {}, removeEventListener() {}, querySelector: () => null };
  vi.stubGlobal('document', { ...doc, visibilityState: 'visible' });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  screenSlots = [];
});
afterEach(async () => {
  hooks.cleanups.splice(0).forEach((stop) => stop());
  await flush();
  vi.mocked(readMixUps).mockReset(); // drops a once-implementation a failing run left unused
  vi.clearAllMocks();
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('from the log to the tile to the round and back (plan v1 Step 3)', () => {
  it('reads the pairs once Today shows; the last tile opens a practice round over them', async () => {
    await seed([...DYM_PICKS, ...KOT_PICKS]);
    const today = await openToday();
    expect(readMixUps).toHaveBeenCalledOnce();
    const [dayKey, cards] = vi.mocked(readMixUps).mock.calls[0];
    expect([dayKey, cards.map((c) => c.key).sort()]).toEqual([DAY, WORDS.map((w) => w.key).sort()]);
    expect(tileNames(today)).toEqual([PRACTISE_ALL, MIX]);

    const round = tapTile(today, MIX);
    const { props } = round;
    expect([props.title, props.practice]).toEqual(['Words you mix up', true]);
    const stages = (props.stages as Stage[]).map((s) => [s.game, s.cards.map((c) => c.key)]);
    expect(stages).toEqual([['choice', ['id:dom', 'id:dym', 'id:kit', 'id:kot']]]);
    expect(props.partners).toEqual({
      ...{ 'id:dom': ['smoke'], 'id:dym': ['house'], 'id:kit': ['cat'], 'id:kot': ['whale'] },
    });
    const render = mountRound(round);
    expect(text(render())).toContain('Practice — nothing is saved');
    expect(text(render())).toContain('Words you mix up · 4 left');
    expect(asked(render())).toBe('дом');
    expect(options(render())).toContain('smoke');
    // F7: the same round without partners leaves дым's meaning out of дом's options.
    const plain = mountRound({ ...round, props: { ...props, partners: undefined } });
    expect(options(plain())).not.toContain('smoke');
  });

  // plan.md:113-114, :148-150 "nothing saved (no log entry, schedule or answered change), Round done
  // counts answers, back to Today without celebration". дом is answered with дым's meaning: a wrong
  // pick, which saves nothing either; it is asked again at the end, as practice does.
  it('plays to Round done saving nothing, then goes back to Today without a celebration', async () => {
    await seed([...DYM_PICKS, ...KOT_PICKS]);
    const before = await stored();
    const render = mountRound(tapTile(await openToday(), MIX));
    await pick(render, 'smoke');
    for (let n = 0; n < 10 && !button(render(), 'Back to today'); n += 1) {
      await pick(render, ANSWERS[asked(render())]);
    }
    const roundDone = text(render());
    expect(roundDone).toContain('Words you mix up done');
    expect(roundDone).toMatch(/3 \/ 4/);
    expect(roundDone).toContain('answers right first time');
    expect(recordAnswer).not.toHaveBeenCalled();
    expect(await stored()).toEqual(before);

    await tap(render, 'Back to today');
    const back = renderScreen();
    expect([back.key, back.screen.props.celebrate]).toEqual(['today', false]);
    expect(tileNames(await openToday())).toEqual([PRACTISE_ALL, MIX]);
    expect(celebrateHaptic).not.toHaveBeenCalled();
  });
});

describe('reading the pairs again (plan v2 F1, F11)', () => {
  // plan.md:105-106 "a round's end reloads the state, so today's picks count on return".
  it('reads them again after a round, so picks saved meanwhile show on return', async () => {
    await seed([]);
    const today = await openToday();
    expect(tileNames(today)).toEqual([PRACTISE_ALL]);
    const practice = tapTile(today, PRACTISE_ALL);
    const db = await getDb(); // кот's two picks of "whale", saved meanwhile (as by another tab)
    for (const entry of KOT_PICKS) await db.add('reviewLog', entry);
    (practice.props.onExit as (reasks: string[]) => void)([]);
    const back = await openToday();
    expect(readMixUps).toHaveBeenCalledTimes(2);
    expect(tileNames(back)).toEqual([PRACTISE_ALL, MIX]);
    expect(text(tiles(back).at(-1))).toContain('1 pair you confuse; nothing is saved');
  });

  // v2 F1 "a result landing after a later reload dropped": the first read lands after the reload's
  // own read, with a pair the reload's read doesn't have.
  it('drops a read that lands after a later reload', async () => {
    let land: (pairs: MixUp[]) => void = () => {};
    vi.mocked(readMixUps).mockImplementationOnce(() => new Promise((resolve) => (land = resolve)));
    await seed([]);
    const first = await settle();
    (first.screen.props.onRetry as () => void)(); // a reload, as at midnight
    await openToday();
    expect(readMixUps).toHaveBeenCalledTimes(2);
    land([{ words: [KIT, KOT], picks: 2 }]);
    await flush();
    expect(tileNames(renderScreen().screen)).toEqual([PRACTISE_ALL]);
  });

  // plan.md:104-105 "a failed read leaves no pairs (no tile)"; v2 F11 the rejection is caught.
  it('shows no tile when the read fails, and leaves no unhandled rejection', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => void unhandled.push(reason);
    proc.on('unhandledRejection', onUnhandled);
    try {
      vi.mocked(readMixUps).mockRejectedValueOnce(new Error('The log could not be read'));
      await seed([...DYM_PICKS, ...KOT_PICKS]);
      const today = await openToday();
      await tick();
      expect(readMixUps).toHaveBeenCalledOnce();
      expect(tileNames(today)).toEqual([PRACTISE_ALL]);
      expect(unhandled).toEqual([]);
    } finally {
      proc.off('unhandledRejection', onUnhandled);
    }
  });

  // plan.md:35-36 "pass Today's open cards (paused decks left out …), and test that a paused deck's
  // pair doesn't show"; v2 F1. Unpaused, these picks show the tile (the re-read test above).
  it("leaves out a paused deck's pair: the read gets only open cards, and no tile shows", async () => {
    settings = { ...settings, pausedDecks: ['Russian'] };
    await seed(KOT_PICKS);
    const today = await openToday();
    expect(readMixUps).toHaveBeenCalledOnce();
    const read = vi.mocked(readMixUps).mock.calls[0][1].map((c) => c.key);
    expect([read.includes(KOT.key), read.includes(KIT.key)]).toEqual([true, false]);
    expect(tileNames(today)).toEqual(['Practise 6 weak words']);
  });
});
