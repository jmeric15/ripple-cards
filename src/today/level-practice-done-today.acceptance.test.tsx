import 'fake-indexeddb/auto';
import { IDBFactory, forceCloseDatabase } from 'fake-indexeddb';
import { unwrap } from 'idb';
import type { ComponentChildren, VNode } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { celebrateHaptic } from '../design/haptics';
import { getDb } from '../storage/connection';
import { openRippleDb } from '../storage/db';
import { shown } from './fixtures';
import { DUE_TODAY, keysOf, LATER, today, word, type Ready } from './levelFixtures';
import { Round } from './Round';
import type { ReviewLevel } from './rounds';
import type { Stage } from './session';
import { buttons, classes, elements, spoken, text } from './testVnodes';
import { recordAnswer, type TodayState } from './todayActions';
import { TodayScreen, TodayView } from './TodayScreen';

// Acceptance, level practice LP2, plan.md Step 6 "Done rows", its play-through (plan Testing
// "Practice from a done row", plan round 1 CONSIDER 4, adopted at LP2 Gate 1, request.md:233-235):
// on a day whose every round is done, Today's "Practise Recognise" done row opens TodayScreen's
// practice Round for { screen: 'levelPractice', level: 'recognise' } (plan.md :11-14, the LP1b
// wiring of onPractiseLevel). Expected behaviour only from request.md (the user's words):
// - :18-19 "A level whose round is done keeps its ✓ and 'Done · R of T right', and becomes a button
//   that opens practice."
// - :23-24 "Practise plays up to 10 of that level's open words … each in the level's own games as
//   Review ahead deals them."
// - :25-26 "It saves nothing, as Practise weak words: no schedule, log, answer, Stats, steps or
//   Journey change, and it never counts towards cards left, minutes, Day complete or the streak."
// - Gate 1 G4 (:188-189) the round's title "Recall practice": here "Recognise practice".
//
// No DOM: TodayScreen and Round are called as functions under a stand-in for preact/hooks that keeps
// each one's state in its own slots; TodayScreen's effects run after each render (trackToday loads
// from IndexedDB), Round's don't (as level-practice-today.acceptance and review-ahead-today).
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
  return { ...real, recordAnswer: vi.fn(real.recordAnswer) };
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

const stagesOf = (stages: Stage[]) => stages.map((s) => [s.game, keysOf(s.cards)]);

// --- the play-through: Today (every round done) → Practise Recognise → Round done → Today --------
// Today: a Recognise round of 4 due today, every card answered right, so the day is complete and
// Recognise's row is done; its 4 words are still at Recognise. 3 Recall words due next month.
// Fronts are Russian words, backs their meanings (multiple choice offers the meanings).
const pairs = (level: ReviewLevel, list: string, due = LATER) =>
  list.split(' ').map((pair, i) => {
    const [front, back] = pair.split(':');
    return word(`id:${level}${i}`, level, { due, front, back, stability: i + 1 });
  });
const RECOGNISE = pairs('recognise', 'окно:window стол:table город:city море:sea', DUE_TODAY);
const RECALL = pairs('recall', 'кошка:cat собака:dog книга:book');
const ANSWERS = Object.fromEntries([...RECOGNISE, ...RECALL].map((w) => [w.front, w.back]));
/** Stores the cards and a complete day: Recognise's 4, all answered right. */
const seedDoneDay = async () => {
  const db = await getDb();
  for (const card of [...RECOGNISE, ...RECALL]) await db.put('cards', card);
  const { day } = today({ recognise: RECOGNISE }, [], { answered: keysOf(RECOGNISE) });
  await db.put('days', { ...day!, stepsAtStart: 0, complete: true as const });
};
// Read through a second connection, as level-practice-today.acceptance does.
const stored = async () => {
  const db = await openRippleDb();
  const all = await Promise.all([db.getAll('cards'), db.getAll('days'), db.getAll('reviewLog')]);
  db.close();
  return all;
};

type Shown = VNode<Record<string, unknown>>;
type Props = Parameters<typeof TodayView>[0];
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
/** Renders until Today shows a loaded day; Today's element. */
const settle = async () => {
  for (let n = 0; n < 200; n += 1) {
    const now = renderScreen();
    if ((now.screen.props.state as TodayState | undefined)?.status === 'ready') {
      return renderScreen().screen;
    }
    await tick();
  }
  throw new Error('Today never loaded');
};
const view = (today: Shown) => TodayView(today.props as unknown as Props);
/** The Today line ("4 cards done") and the streak. */
const todayLine = (today: Shown) => {
  const count = elements(view(today)).find((el) => classes(el).includes('today-job__count'));
  return [shown(text(count?.props.children)), (today.props.state as Ready).streak];
};
/** Taps Today's row that VoiceOver leads with `name` ("Practise Recognise"); the Round it opens. */
const tapRow = (today: Shown, name: string) => {
  const row = buttons(view(today)).find((b) => spoken(b).trim().startsWith(`${name} — `));
  expect(row, `a "${name}" row`).toBeDefined();
  row!.props.onClick?.();
  return renderScreen().screen;
};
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
const tap = async (render: Render, label: string) => {
  const found = button(render(), label);
  expect(found, `a ${label} button`).toBeDefined();
  vi.setSystemTime(Date.now() + 1000); // Start and Next wait out a double tap
  found!.props.onClick?.();
  await flush();
};
const asked = (tree: ComponentChildren) =>
  text(elements(tree).find((el) => el.props['data-focus'] === 'question')?.props.children);
/** Answers the question on screen, right or wrong (a typed answer or a pick), then taps Next. */
const answer = async (render: Render, right: boolean) => {
  const tree = render();
  const expected = ANSWERS[asked(tree)];
  expect(expected, `a fixture answer for "${asked(tree)}"`).toBeDefined();
  const form = elements(tree).find((el) => el.type === 'form');
  if (form) {
    const input = { value: right ? expected : 'zzz', blur: () => {} };
    (form.props.onSubmit as (e: object) => void)({
      preventDefault() {},
      currentTarget: { elements: { namedItem: () => input } },
    });
  } else {
    const options = buttons(tree).filter((b) => classes(b).includes('choice__option'));
    const option = options.find((b) => (text(b.props.children).trim() === expected) === right);
    expect(option, `an option for "${asked(tree)}"`).toBeDefined();
    option!.props.onClick?.();
  }
  await flush();
  await tap(render, 'Next');
};
/** Plays to Round done: the first answer wrong (it is asked again), every other right. */
const playThrough = async (render: Render) => {
  for (let n = 0; n < 40 && !button(render(), 'Back to today'); n += 1) {
    if (button(render(), 'Start')) await tap(render, 'Start');
    else await answer(render, n > 0);
  }
  expect(button(render(), 'Back to today'), 'Round done').toBeDefined();
};

beforeEach(() => {
  vi.stubEnv('TZ', 'UTC');
  vi.useFakeTimers({ now: Date.UTC(2026, 2, 10, 12), toFake: ['Date'] });
  vi.stubGlobal('indexedDB', new IDBFactory());
  const settings = JSON.stringify({ autoAdvance: false, welcomed: true });
  vi.stubGlobal('localStorage', {
    ...{ getItem: (key: string) => (key === 'ripple.settings' ? settings : null) },
    ...{ setItem: () => {}, removeItem: () => {} },
  });
  const doc = { addEventListener() {}, removeEventListener() {}, querySelector: () => null };
  vi.stubGlobal('document', { ...doc, visibilityState: 'visible' });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  screenSlots = [];
});
afterEach(async () => {
  hooks.cleanups.splice(0).forEach((stop) => stop());
  await flush();
  vi.clearAllMocks();
  const raw = unwrap(await getDb());
  const closed = new Promise((resolve) => raw.addEventListener('close', resolve));
  forceCloseDatabase(raw as never);
  await closed;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('Practise Recognise from its done row, to Round done and back, saving nothing (Step 6)', () => {
  // request.md:18-19 the done row "becomes a button that opens practice"; :23-24 Recognise's 4
  // words (fewer than 10), hardest first, in Recognise's game as Review ahead deals it (multiple
  // choice: no examples, and Review ahead deals no Swipe); :25 "It saves nothing": Round's practice.
  it("opens a practice round of Recognise's 4 words in Recognise's game", async () => {
    await seedDoneDay();
    const round = tapRow(await settle(), 'Practise Recognise');
    expect(round.type).toBe(Round);
    expect(round.props.practice).toBe(true);
    expect(stagesOf(round.props.stages as Stage[])).toEqual([['choice', keysOf(RECOGNISE)]]);
  });

  // Gate 1 G4 (request.md:188-189) "Recall practice", for Recognise; Round's line names it with
  // the cards left (plan Testing: "Recognise practice · N left").
  it('its line reads "Recognise practice · 4 left"', async () => {
    await seedDoneDay();
    const tree = mountRound(tapRow(await settle(), 'Practise Recognise'))();
    const lines = elements(tree).map((el) => shown(text(el.props.children)));
    expect(lines).toContain('Recognise practice · 4 left');
  });

  // request.md:25-26 "no schedule, log, answer, Stats, steps or Journey change" (each is read from
  // the stored cards, days and log), "never counts towards cards left, minutes, Day complete or
  // the streak": the complete day's "4 cards done" and streak 1 stay; nothing celebrates again. A
  // miss saves nothing either.
  it('Round done saves nothing; back on Today, no celebration, the same "4 cards done"', async () => {
    await seedDoneDay();
    const today = await settle();
    const before = await stored();
    expect(todayLine(today)).toEqual(['4 cards done', 1]);

    const render = mountRound(tapRow(today, 'Practise Recognise'));
    await playThrough(render);
    expect(recordAnswer).not.toHaveBeenCalled();
    expect(await stored()).toEqual(before);

    await tap(render, 'Back to today');
    const back = renderScreen();
    expect([back.key, back.screen.props.celebrate]).toEqual(['today', false]);
    expect(todayLine(await settle())).toEqual(['4 cards done', 1]);
    expect(await stored()).toEqual(before);
    expect(celebrateHaptic).not.toHaveBeenCalled();
  });
});
