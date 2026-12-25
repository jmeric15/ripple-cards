import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import { Fragment, type ComponentChildren, type VNode } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveWord } from '../cards/cardActions';
import { CardFormScreen } from '../cards/CardForm';
import { celebrateHaptic } from '../design/haptics';
import type { Schedule } from '../schedule/scheduler';
import { getDb } from '../storage/connection';
import { openRippleDb, type DayRecord, type ReviewEntry, type StoredCard } from '../storage/db';
import { shown as shownText } from './fixtures';
import { Round } from './Round';
import type { Stage } from './session';
import { buttons, byClass, classes, elements, text, type ButtonNode } from './testVnodes';
import { recordAheadAnswer, recordAnswer, undoAnswer, type TodayState } from './todayActions';
import { TodayScreen, TodayView } from './TodayScreen';

// Acceptance, M16 16.4 "Review ahead tile and round", plan v2 Steps 1 and 2 end to end: Today's
// tile → the round → back to Today, through TodayScreen, Round and IndexedDB (fake-indexeddb), with
// the real loadToday, recordAheadAnswer and undoAnswer (spied on, not replaced). Sources:
// - design ripple-m13-16-design.md:74 "**Review ahead** (tomorrow's cards now; counts, so tomorrow
//   is lighter)".
// - milestone plan ripple-m13-16-plan.md:165-167 "Up to 10 such cards, soonest first, picked on the
//   tap (in memory), played by level; they count, so tomorrow is lighter; the day stays ticked. Both
//   directions."
// - plan v2 (plan.md) Step 1 :26-33 (the 'ahead' screen in the `running` branch; leaveRound sends it
//   back to Today without the celebration; TodayScreen passes recordAheadAnswer; Undo unchanged);
//   Step 2 :41-43 (the tap hands the round the tile's keys); A1 :72-74 ("Stop clears state … and the
//   next tile picks afresh"); A8 :86-87 (Edit word re-keys; "the save under the new key is still
//   ahead"); tests list :110-116 and Step 3 :53-54 ("leave the round (Stop or a reload) and the tile
//   picks again: the cards not yet answered, soonest first, topped up to 10, so a pending re-ask
//   isn't kept (r1 F1)").
// - 16.3 (merged) recordAheadAnswer: "schedule, best, log and day.answered, outside the lists".
//
// No DOM: TodayScreen and Round are called as functions under a stand-in for preact/hooks that keeps
// each one's state in its own slots; TodayScreen's effects run after each render (trackToday loads
// from IndexedDB), Round's don't (as pick-word-round.acceptance). Taps call onClick.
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
  return {
    ...real,
    recordAnswer: vi.fn(real.recordAnswer),
    recordAheadAnswer: vi.fn(real.recordAheadAnswer),
    undoAnswer: vi.fn(real.undoAnswer),
  };
});
vi.mock('../sound/sound', async (importOriginal) => {
  const real = await importOriginal<typeof import('../sound/sound')>();
  return { ...real, playCue: vi.fn(), appAudio: vi.fn(() => ({})) };
});
vi.mock('../design/focus', async (importOriginal) => {
  const real = await importOriginal<typeof import('../design/focus')>();
  return { ...real, useFocusOnChange: vi.fn() };
});
vi.mock('../design/haptics', () => ({ celebrateHaptic: vi.fn() }));

// --- fixtures ----------------------------------------------------------------------------------
const DAY_MS = 86_400_000;
const DAY = '2026-03-10';
const NOW = Date.UTC(2026, 2, 10, 12); // 10 Mar 12:00 UTC
const MAR = (d: number, h: number, m = 0) => Date.UTC(2026, 2, d, h, m);
/** Due at `due` after a `days`-day interval: 2 is Recognise (multiple choice), 30 Master (Typing). */
const sched = (due: number, days = 2): Schedule => ({
  ...{ due, lastReview: due - days * DAY_MS, stability: days, difficulty: 5, reps: 3 },
  lapses: 0,
});
/** A word keyed by its front, as one typed in by hand is ("front:w14"). */
const word = (front: string, due: number): StoredCard => ({
  ...{ key: `front:${front}`, front, back: `meaning ${front}`, tags: [], archived: false },
  ...{ createdAt: 1, schedule: sched(due) },
});
// Today's one review, answered this morning and next due in ten days: the day is complete.
const T0: StoredCard = { ...word('t0', MAR(20, 9)), schedule: sched(MAR(20, 9), 10) };
// Fourteen Recognise words ahead, keys in an order unlike their due order; one due later today.
const DUE: Record<string, number> = {
  ...{ w01: MAR(11, 13), w02: MAR(11, 2), w03: MAR(11, 21), w04: MAR(11, 5), w05: MAR(11, 17) },
  ...{ w06: MAR(11, 1), w07: MAR(11, 9), w08: MAR(11, 19), w09: MAR(11, 3), w10: MAR(11, 11) },
  ...{ w11: MAR(11, 23), w12: MAR(11, 7), w13: MAR(11, 15), w14: MAR(10, 20) },
};
const WORDS = Object.entries(DUE).map(([front, due]) => word(front, due));
// A Spanish word asked back to front (Spanish is listed): its forward card due next month, its
// reverse a Master card (30-day interval) due tomorrow 00:30, so it plays Typing.
const PERRO: StoredCard = {
  ...{ key: 'id:es-perro', id: 'es-perro', front: 'perro', back: 'dog', deck: 'Spanish' },
  ...{ tags: [], archived: false, createdAt: 1 },
  schedule: sched(Date.UTC(2026, 3, 20, 9), 30),
  reverse: { schedule: sched(MAR(11, 0, 30), 30) },
};
const REV = 'rev:id:es-perro';
const k = (front: string) => `front:${front}`;
// Worked by hand, soonest due first: w14 (10 Mar 20:00), the reverse (11 Mar 00:30), w06 01:00,
// w02 02:00, w09 03:00, w04 05:00, w12 07:00, w07 09:00, w10 11:00, w01 13:00 | w13 15:00, w05
// 17:00, w08 19:00, w03 21:00, w11 23:00.
const ORDER = [k('w14'), REV, ...['w06', 'w02', 'w09', 'w04', 'w12', 'w07', 'w10', 'w01'].map(k)];
ORDER.push(...['w13', 'w05', 'w08', 'w03', 'w11'].map(k));
const FIRST_TEN = ORDER.slice(0, 10);
// Played stage by stage: the nine forward words (multiple choice), then the reverse (Typing).
const PLAY_ORDER = [...FIRST_TEN.filter((key) => key !== REV), REV];
/** What each question shows → its right answer (a forward word's meaning; the reverse's word). */
const ANSWERS: Record<string, string> = {
  ...Object.fromEntries(WORDS.map((w) => [w.front, w.back])),
  dog: 'perro',
};
const TODAY_RECORD: DayRecord = {
  ...{ day: DAY, reviews: [T0.key], newCards: [], answered: { [T0.key]: 'recognised' } },
  ...{ games: { [T0.key]: 'choice' }, stepsAtStart: 0, complete: true },
};
const SETTINGS = { reverseDecks: ['Spanish'], autoAdvance: false, welcomed: true };

const seed = async (cards: StoredCard[]) => {
  const db = await getDb();
  for (const c of cards) await db.put('cards', c);
  await db.put('days', TODAY_RECORD);
};
// Read through a second connection, as review-ahead-save.acceptance does.
const stored = async () => {
  const db = await openRippleDb();
  const [cards, days, log] = await Promise.all([
    db.getAll('cards'),
    db.getAll('days'),
    db.getAll('reviewLog'),
  ]);
  db.close();
  return { cards: cards as StoredCard[], days: days as DayRecord[], log: log as ReviewEntry[] };
};
const closeShared = async () => {
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
};

// --- driving TodayScreen and Round -------------------------------------------------------------
type Shown = VNode<Record<string, unknown>>;
type Props = Parameters<typeof TodayView>[0];
let screenSlots: { v: unknown }[] = [];
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};
/** One TodayScreen render, its effects run after: the screen's name and what it shows. */
const renderScreen = () => {
  hooks.slots = screenSlots;
  hooks.i = 0;
  hooks.owned = true;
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
const tileName = (b: ButtonNode) =>
  byClass(b, 'keep-going__tile-name')
    .map((el) => text(el))
    .join('')
    .trim();
const tileNames = (today: Shown) =>
  buttons(TodayView(today.props as unknown as Props))
    .map(tileName)
    .filter(Boolean);
const REVIEW = /^Review \d+ cards? ahead$/;
/** Taps the Review ahead tile on Today; the round screen it opens. */
const openAhead = async () => {
  const today = await settle();
  expect(today.key).toBe('today');
  const tile = buttons(TodayView(today.screen.props as unknown as Props)).find((b) =>
    REVIEW.test(tileName(b)),
  );
  expect(tile, 'the Review ahead tile').toBeDefined();
  tile!.props.onClick?.();
  return renderScreen();
};
/** A round's stages as [game, keys]. */
const stagesOf = (stages: Stage[]) => stages.map((s) => [s.game, s.cards.map((c) => c.key)]);
const roundKeys = (round: { screen: Shown }) =>
  (round.screen.props.stages as Stage[]).flatMap((s) => s.cards);

/** Mounts the Round element a TodayScreen render returned, with its own hook slots. */
const mountRound = (element: Shown) => {
  expect(element.type).toBe(Round);
  const slots: { v: unknown }[] = [];
  return () => {
    hooks.slots = slots;
    hooks.i = 0;
    hooks.owned = true;
    hooks.effectsOn = false;
    try {
      return (element.type as (p: object) => ComponentChildren)(element.props);
    } finally {
      hooks.owned = false;
      hooks.effectsOn = true;
    }
  };
};
type Render = ReturnType<typeof mountRound>;
const button = (tree: ComponentChildren, label: string) =>
  buttons(tree).find((b) => text(b.props.children).trim() === label);
/** Every save and undo started so far, finished, then Round's own continuation. */
const drain = async () => {
  const pending = [recordAheadAnswer, recordAnswer, undoAnswer].flatMap((fn) =>
    vi.mocked(fn).mock.results.map((r) => r.value as Promise<unknown>),
  );
  await Promise.all(pending);
  await flush();
};
/** Taps `label` a moment after it shows (Start and Next wait out a double tap), saves finished. */
const tap = async (render: Render, label: string) => {
  const found = button(render(), label);
  expect(found, `a ${label} button`).toBeDefined();
  vi.setSystemTime(Date.now() + 1000);
  found!.props.onClick?.();
  await flush();
  await drain();
};
const tapButton = async (render: Render, cls: string) => {
  const found = buttons(render()).find((b) => classes(b).includes(cls));
  expect(found, `a .${cls} button`).toBeDefined();
  vi.setSystemTime(Date.now() + 1000);
  found!.props.onClick?.();
  await flush();
  await drain();
};
const asked = (tree: ComponentChildren) =>
  text(elements(tree).find((el) => el.props['data-focus'] === 'question')?.props.children);
/** Answers the question on screen, right or wrong (a pick or a typed answer), without Next. */
const give = (render: Render, right: boolean) => {
  const tree = render();
  const answer = ANSWERS[asked(tree)];
  expect(answer, `a fixture answer for "${asked(tree)}"`).toBeDefined();
  const form = elements(tree).find((el) => el.type === 'form');
  if (form) {
    const input = { value: right ? answer : 'zzz', blur: () => {} };
    (form.props.onSubmit as (e: object) => void)({
      preventDefault() {},
      currentTarget: { elements: { namedItem: () => input } },
    });
    return;
  }
  const options = buttons(tree).filter((b) => classes(b).includes('choice__option'));
  const option = options.find((b) => (text(b.props.children).trim() === answer) === right);
  expect(option, `an option for "${asked(tree)}"`).toBeDefined();
  option!.props.onClick?.();
};
/** Answers the question on screen and taps Next; what it asked. */
const answer = async (render: Render, right = true) => {
  const question = asked(render());
  give(render, right);
  await tap(render, 'Next');
  return question;
};
/** Plays every question to Round done, right first time, tapping Start between stages. */
const playThrough = async (render: Render) => {
  for (let n = 0; n < 40 && !button(render(), 'Back to today'); n += 1) {
    if (button(render(), 'Start')) await tap(render, 'Start');
    else await answer(render);
  }
  expect(button(render(), 'Back to today'), 'Round done').toBeDefined();
};
const aheadSaves = () => vi.mocked(recordAheadAnswer).mock.calls.map((c) => [c[1], c[2]]);

beforeEach(() => {
  vi.stubEnv('TZ', 'UTC');
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.stubGlobal('indexedDB', new IDBFactory());
  const store = new Map([['ripple.settings', JSON.stringify(SETTINGS)]]);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  });
  vi.stubGlobal('document', {
    visibilityState: 'visible',
    addEventListener() {},
    removeEventListener() {},
    querySelector: () => null,
  });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  screenSlots = [];
});
afterEach(async () => {
  hooks.cleanups.splice(0).forEach((stop) => stop());
  await drain();
  vi.clearAllMocks();
  await closeShared();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('Review ahead from the tile to the round and back (plan Steps 1 and 2)', () => {
  // plan :41-43 "its tap calls onReviewAhead(keys) with the keys the tile was drawn from" and :26-31
  // (the 'ahead' screen, Round with title and recordAheadAnswer); milestone plan :165-167 "Up to 10
  // such cards, soonest first … played by level … Both directions" (r1 F2: the reverse is counted
  // and asked by its level: a Master card types).
  it('opens a round over the 10 soonest, both directions, each at its level, saving ahead', async () => {
    await seed([T0, ...WORDS, PERRO]);
    const today = await settle();
    expect(tileNames(today.screen)).toEqual(['Review 10 cards ahead', 'Practise 10 weak words']);
    const round = await openAhead();
    expect(round.key).toBe('ahead');
    const { props } = round.screen;
    expect(props.title).toBe('Review ahead');
    expect(props.save).toBe(recordAheadAnswer);
    expect(stagesOf(props.stages as Stage[])).toEqual([
      ['choice', PLAY_ORDER.slice(0, 9)],
      ['typing', [REV]],
    ]);
    // Round.tsx:680 the line reads its title (plan A3 "Review ahead · N left")
    expect(text(mountRound(round.screen)())).toContain('Review ahead · 10 left');
  });

  // milestone plan :162-163 (16.3) "schedule, best, log and `day.answered`, outside the lists", :166-167
  // "they count, so tomorrow is lighter; the day stays ticked"; plan :28-29 "leaveRound … back to
  // Today without the celebration"; A3 "Review ahead done"; r1 F2 "saved on the word's reverse
  // progress". The tile then offers the 5 cards left (plan :112 "offers the next cards").
  it('saves every answer ahead, keeps the day done and uncelebrated, then offers the rest', async () => {
    await seed([T0, ...WORDS, PERRO]);
    const render = mountRound((await openAhead()).screen);
    await playThrough(render);
    expect(text(render())).toContain('Review ahead done');
    expect(aheadSaves()).toEqual(
      PLAY_ORDER.map((key) => [key, key === REV ? 'right' : 'recognised']),
    );
    expect(recordAnswer).not.toHaveBeenCalled();

    const { cards, days, log } = await stored();
    const answered = Object.fromEntries(aheadSaves());
    expect(days).toEqual([
      { ...TODAY_RECORD, answered: { ...TODAY_RECORD.answered, ...answered } },
    ]);
    expect(log.map((entry) => [entry.cardKey, entry.day])).toEqual(
      PLAY_ORDER.map((key) => [key, DAY]),
    );
    // Each forward word's schedule moved on at its answer; the reverse's progress moved, not the word's.
    for (const entry of log.filter((e) => e.cardKey !== REV)) {
      const saved = cards.find((c) => c.key === entry.cardKey);
      expect([saved?.schedule?.lastReview, saved?.schedule?.reps]).toEqual([entry.at, 4]);
    }
    const perro = cards.find((c) => c.key === PERRO.key);
    const revAt = log.find((e) => e.cardKey === REV)?.at;
    expect(perro?.schedule).toEqual(PERRO.schedule);
    expect([perro?.reverse?.schedule?.lastReview, perro?.reverse?.schedule?.reps]).toEqual([
      revAt,
      4,
    ]);
    expect(cards.some((c) => c.key === REV)).toBe(false);

    await tap(render, 'Back to today');
    const back = await settle();
    expect([back.key, back.screen.props.celebrate]).toEqual(['today', false]);
    expect(celebrateHaptic).not.toHaveBeenCalled();
    expect(shownText(text(TodayView(back.screen.props as unknown as Props)))).toContain(
      'Day complete!',
    );
    expect(tileNames(back.screen)[0]).toBe('Review 5 cards ahead');
    const next = await openAhead();
    expect(roundKeys(next).map((c) => c.key)).toEqual(ORDER.slice(10));
  });

  // plan :112 "the tile then offers the next cards or goes"
  it('goes once every card ahead is answered, leaving the rest of Keep going', async () => {
    // Two cards ahead; two more words due next week, so the deck has the 4 meanings multiple
    // choice needs (with fewer it plays flip cards).
    const later = ['x1', 'x2'].map((front) => word(front, MAR(17, 9)));
    await seed([T0, ...WORDS.slice(0, 2), ...later]);
    const today = await settle();
    expect(tileNames(today.screen)[0]).toBe('Review 2 cards ahead');
    const render = mountRound((await openAhead()).screen);
    await playThrough(render);
    await tap(render, 'Back to today');
    const back = await settle();
    const names = tileNames(back.screen);
    expect(names.filter((name) => REVIEW.test(name))).toEqual([]);
    expect(names).toEqual(['Practise 5 weak words']);
  });

  // plan :32-33 "Undo (undoAnswer reads the token, not the lists) work[s] unchanged"; tests list
  // :112 "Undo restores": the card, the log and the day as they were; the card is asked again.
  it('Undo takes an ahead answer back, and the tile offers that card again', async () => {
    await seed([T0, ...WORDS, PERRO]);
    const before = await stored();
    const render = mountRound((await openAhead()).screen);
    expect(await answer(render)).toBe('w14');
    expect((await stored()).days[0].answered).toHaveProperty([k('w14')]);
    await tapButton(render, 'btn--undo');
    expect(undoAnswer).toHaveBeenCalledOnce();
    expect(await stored()).toEqual(before);
    expect(asked(render())).toBe('w14');

    await tapButton(render, 'btn--close'); // Stop
    const next = await openAhead();
    expect(roundKeys(next).map((c) => c.key)).toEqual(PLAY_ORDER);
  });
});

describe('leaving the round and coming back (plan Step 3 r1 F1, A1)', () => {
  // plan Step 3 :53-54 "leave the round (Stop or a reload) and the tile picks again: the cards not
  // yet answered, soonest first, topped up to 10, so a pending re-ask isn't kept (r1 F1)"; tests list
  // :112-114 "never an answered one (r1 F1, with more than 10 candidates)". w14 is missed (its re-ask
  // pending at Stop), w06 and w02 right: the next ten are the 12 left, soonest first.
  it('after Stop, offers the unanswered cards topped up to 10, the missed one not asked again', async () => {
    await seed([T0, ...WORDS, PERRO]);
    const render = mountRound((await openAhead()).screen);
    expect(await answer(render, false)).toBe('w14');
    expect(await answer(render)).toBe('w06');
    expect(await answer(render)).toBe('w02');
    await tapButton(render, 'btn--close'); // Stop, w14's re-ask still to come
    expect(aheadSaves()).toEqual([
      [k('w14'), 'wrong'],
      [k('w06'), 'recognised'],
      [k('w02'), 'recognised'],
    ]);

    const today = await settle();
    expect(tileNames(today.screen)[0]).toBe('Review 10 cards ahead');
    const next = await openAhead();
    const expected = ORDER.filter((key) => ![k('w14'), k('w06'), k('w02')].includes(key));
    expect(stagesOf(next.screen.props.stages as Stage[])).toEqual([
      ['choice', expected.slice(0, 10).filter((key) => key !== REV)],
      ['typing', [REV]],
    ]);
    // The round asks those ten and nothing else: no re-ask of w14 (Round's line counts what's left).
    const again = mountRound(next.screen);
    expect(asked(again())).toBe('w09');
    expect(text(again())).toContain('Review ahead · 10 left');
  });

  // plan A1 :72-74 and Step 3 :53 "(Stop or a reload)": a fresh TodayScreen reads the answers back.
  it('after a reload mid-round, offers only cards not yet answered, topped up to 10', async () => {
    await seed([T0, ...WORDS, PERRO]);
    const render = mountRound((await openAhead()).screen);
    expect(await answer(render)).toBe('w14');
    expect(await answer(render)).toBe('w06');
    // The page reloads: the old screen stops, a new one mounts with no memory of the round.
    hooks.cleanups.splice(0).forEach((stop) => stop());
    screenSlots = [];
    const today = await settle();
    expect(tileNames(today.screen)[0]).toBe('Review 10 cards ahead');
    const next = await openAhead();
    const expected = ORDER.filter((key) => ![k('w14'), k('w06')].includes(key)).slice(0, 10);
    expect(roundKeys(next).map((c) => c.key)).toEqual([
      ...expected.filter((key) => key !== REV),
      REV,
    ]);
  });
});

describe('Edit word in the ahead round (plan A8, r1 F6)', () => {
  const findOf = (node: ComponentChildren, type: unknown): VNode | undefined => {
    if (node == null || typeof node !== 'object') return undefined;
    if (Array.isArray(node)) return node.map((n) => findOf(n, type)).find(Boolean);
    const vnode = node as VNode<{ children?: ComponentChildren }>;
    if (vnode.type === type) return vnode;
    const walk = typeof vnode.type === 'string' || vnode.type === Fragment;
    return walk ? findOf(vnode.props.children, type) : undefined;
  };
  type FormProps = { onSaved: (c: StoredCard, from?: string) => Promise<void> };

  // plan A8 :86-87 "Edit word mid-round re-keys the card keeping its schedule (cards.ts:121-134),
  // and the new key is outside the lists and `answered`, so the save under the new key is still
  // ahead"; tests list :116 "the answer saves under the new key, ok". w14 (keyed by its front) is
  // missed, then its front edited: the word moves to an id key.
  it('saves the answer under the new key, as an ahead answer', async () => {
    await seed([T0, ...WORDS, PERRO]);
    const render = mountRound((await openAhead()).screen);
    expect(asked(render())).toBe('w14');
    give(render, false);
    await tap(render, 'Edit word');
    const form = findOf(render(), CardFormScreen) as VNode<FormProps> | undefined;
    expect(form, 'the Edit word form').toBeDefined();
    const edited = await saveWord(
      { front: 'w14 edited', back: 'meaning w14' },
      Date.now(),
      k('w14'),
    );
    if (!edited.ok) throw new Error(edited.message);
    expect(edited.card.key).not.toBe(k('w14'));
    await form!.props.onSaved(edited.card, k('w14'));
    await drain();

    expect(aheadSaves()).toEqual([[edited.card.key, 'wrong']]);
    expect(await vi.mocked(recordAheadAnswer).mock.results[0].value).toMatchObject({ ok: true });
    const { cards, days, log } = await stored();
    expect(days[0].answered).toEqual({ ...TODAY_RECORD.answered, [edited.card.key]: 'wrong' });
    expect([days[0].reviews, days[0].newCards, days[0].complete]).toEqual([[T0.key], [], true]);
    expect(log.map((e) => [e.cardKey, e.outcome])).toEqual([[edited.card.key, 'wrong']]);
    const saved = cards.find((c) => c.key === edited.card.key);
    expect(saved?.schedule?.lastReview).toBe(log[0].at);
    expect(cards.some((c) => c.key === k('w14'))).toBe(false);
  });
});
