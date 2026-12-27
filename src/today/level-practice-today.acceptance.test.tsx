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

// Acceptance, level practice LP1b, plan.md Step 3 "Practice round", its screen part: Today's
// "Practise Recall" row opens TodayScreen's Round for { screen: 'levelPractice', level } (plan.md
// :120-127). Moved, unchanged, from level-practice-round.acceptance.test.tsx when Gate 1 split LP1
// (request.md:208-212): it opens practice from Today's row, which LP1b adds. Expected behaviour only
// from request.md (the user's words):
// - :17 the row opens practice; :23-24 "up to 10 of that level's open words … hardest first …
//   each in the level's own games as Review ahead deals them."
// - :25-26 "It saves nothing, as Practise weak words: no schedule, log, answer, Stats, steps or
//   Journey change, and it never counts towards cards left, minutes, Day complete or the streak."
// - Gate 1 G4 (:188-189): the round's title "Recall practice".
//
// No DOM: TodayScreen and Round are called as functions under a stand-in for preact/hooks that keeps
// each one's state in its own slots; TodayScreen's effects run after each render (trackToday loads
// from IndexedDB), Round's don't (as review-ahead-today.acceptance and mix-ups-today.acceptance).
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

// --- the play-through: Today → Practise Recall → Round done → Today -------------------------------
// Today: a Recognise round of 4 due today, not yet answered; 3 Recall words due next month, so
// Recall has nothing due and offers Practise. Fronts are Russian words, backs their meanings.
const pairs = (level: ReviewLevel, list: string, due = LATER) =>
  list.split(' ').map((pair, i) => {
    const [front, back] = pair.split(':');
    return word(`id:${level}${i}`, level, { due, front, back, stability: i + 1 });
  });
const RECOGNISE = pairs('recognise', 'окно:window стол:table город:city море:sea', DUE_TODAY);
const RECALL = pairs('recall', 'кошка:cat собака:dog книга:book');
const ANSWERS = Object.fromEntries([...RECOGNISE, ...RECALL].map((w) => [w.front, w.back]));
const seed = async (answered: string[]) => {
  const db = await getDb();
  for (const card of [...RECOGNISE, ...RECALL]) await db.put('cards', card);
  const { day } = today({ recognise: RECOGNISE }, [], { answered });
  const done = answered.length === RECOGNISE.length;
  await db.put('days', { ...day!, stepsAtStart: 0, ...(done && { complete: true as const }) });
};
// Read through a second connection, as review-ahead-today.acceptance does.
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
/** The Today line ("4 cards left · 1 min") and the streak. */
const todayLine = (today: Shown) => {
  const count = elements(view(today)).find((el) => classes(el).includes('today-job__count'));
  return [shown(text(count?.props.children)), (today.props.state as Ready).streak];
};
/** Taps Today's row that VoiceOver leads with `name` ("Practise Recall"); the Round it opens. */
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
/** Types the answer to the question on screen, right or wrong, then taps Next. */
const answer = async (render: Render, right: boolean) => {
  const tree = render();
  const question = text(elements(tree).find((el) => el.props['data-focus'] === 'question'));
  expect(ANSWERS[question], `a fixture answer for "${question}"`).toBeDefined();
  const form = elements(tree).find((el) => el.type === 'form');
  const input = { value: right ? ANSWERS[question] : 'zzz', blur: () => {} };
  (form?.props.onSubmit as (e: object) => void)({
    preventDefault() {},
    currentTarget: { elements: { namedItem: () => input } },
  });
  await flush();
  await tap(render, 'Next');
};
/** Plays to Round done: the first answer wrong (it is asked again), every other right. */
const playThrough = async (render: Render) => {
  for (let n = 0; n < 20 && !button(render(), 'Back to today'); n += 1) await answer(render, n > 0);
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

describe('Practise Recall, from Today to Round done and back, saving nothing (plan Step 3)', () => {
  // request.md:17 the row opens practice; :23-24 Recall's 3 words, hardest first, in Recall's game
  // as Review ahead deals it (typing with a hint: no examples); :25 "It saves nothing, as Practise
  // weak words": Round's practice.
  it("opens a practice round of Recall's words in Recall's game", async () => {
    await seed([]);
    const round = tapRow(await settle(), 'Practise Recall');
    expect(round.type).toBe(Round);
    expect(round.props.practice).toBe(true);
    expect(stagesOf(round.props.stages as Stage[])).toEqual([['hint', keysOf(RECALL)]]);
  });

  // request.md:25-26 "no schedule, log, answer, Stats, steps or Journey change" (each is read from
  // the stored cards, days and log), "never counts towards cards left, minutes, Day complete or
  // the streak", on a day with a round still to do and on a day already complete. A miss saves
  // nothing either.
  it.each([
    ['a day with a round to do', [] as string[], ['4 cards left · 1 min', 0]],
    ['a complete day', keysOf(RECOGNISE), ['4 cards done', 1]],
  ])(
    '%s: Round done saves nothing; back on Today, no celebration, the same line',
    async (_, answered, line) => {
      await seed(answered);
      const today = await settle();
      const before = await stored();
      expect(todayLine(today)).toEqual(line);

      const render = mountRound(tapRow(today, 'Practise Recall'));
      await playThrough(render);
      expect(recordAnswer).not.toHaveBeenCalled();
      expect(await stored()).toEqual(before);

      await tap(render, 'Back to today');
      const back = renderScreen();
      expect([back.key, back.screen.props.celebrate]).toEqual(['today', false]);
      expect(todayLine(await settle())).toEqual(line);
      expect(await stored()).toEqual(before);
      expect(celebrateHaptic).not.toHaveBeenCalled();
    },
  );
});

// Gate 1 G4 (request.md:188-189): "The practice round's title. Options: "Recall practice" · none.
// Picked: "Recall practice"". Round's line names it with the cards left (Round.tsx at 37cc90a).
describe('the practice round shows its title (Gate 1 G4; plan Step 3)', () => {
  it('Practise Recall opens a round whose line reads "Recall practice · 3 left"', async () => {
    await seed([]);
    const tree = mountRound(tapRow(await settle(), 'Practise Recall'))();
    const lines = elements(tree).map((el) => shown(text(el.props.children)));
    expect(lines).toContain('Recall practice · 3 left');
  });
});
