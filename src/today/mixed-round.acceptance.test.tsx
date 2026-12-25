import type { ComponentChildren, VNode } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { useFocusOnChange } from '../design/focus';
import type { DayRecord, StoredCard } from '../storage/db';
import { Round } from './Round';
import type { Stage } from './session';
import { buttons, classes, elements, text } from './testVnodes';

// Acceptance, plan.md step 2 and amendment C3 (Round takes `stages`: its cards are all stages'
// cards in stage order, its game stages[0].game), with the plan's Tests list ("a three-stage Round
// through Round.tsx: Next: Typing and Next: New words lines, intro after Start, board only once
// the head reaches matching, Continue into a later stage shows no Next card, Stop on a Next card
// returns pending re-asks, double-tap guard") and the amendments' extra tests (the matching board
// behind earlier stages first, as the riskiest; progress colour; re-asks across stages; a stage
// with one live card; Keep going's intro via `stages`). request.md:21 "Inside a round the games
// run in stages: multiple choice → typing → new words (intro, then matching). A short "Next:
// Typing" style card marks each change of game"; request.md:26 "Continue with kept re-asks ...
// Keep going".
//
// No DOM: Round is called as a function under a stand-in for preact/hooks that keeps its state
// between calls (pattern from staged-round.acceptance.test.tsx). Date.now is stubbed for the
// 240 ms guards on Start and Got it.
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
vi.mock('./todayActions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./todayActions')>()),
  recordAnswer: vi.fn(async () => ({ ok: true })),
}));
vi.mock('../sound/sound', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../sound/sound')>()),
  playCue: vi.fn(),
  appAudio: vi.fn(() => ({})),
}));
vi.mock('../design/focus', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../design/focus')>()),
  useFocusOnChange: vi.fn(),
}));

/** motion.base: Start and Got it wait this long after their card appears. */
const ENTER_MS = 240;
const card = (key: string): StoredCard => ({
  ...{ key, front: `word ${key}`, back: `meaning ${key}` },
  ...{ tags: [], archived: false, createdAt: 1 },
});
const M = ['m0', 'm1'].map(card);
const T = ['t0', 't1'].map(card);
const N = ['n0', 'n1', 'n2', 'n3'].map(card);
const POOL = [...M, ...T, ...N].map((c) => c.back);
/** A round of 2 multiple choice, 2 typed and 4 new words (Round plays whatever stages it gets). */
const THREE: Stage[] = [
  { game: 'choice', cards: M },
  { game: 'typing', cards: T },
  { game: 'matching', cards: N, intro: true },
];

interface Options {
  answered?: string[];
  reasks?: string[];
  onExit?: (reasks: string[]) => void;
}
/** Mounts Round as TodayScreen does for today's rounds: `stages` only (amendment C3). */
const mount = (
  stages: Stage[],
  { answered = [], reasks = [], onExit = () => {} }: Options = {},
) => {
  const day: DayRecord = {
    ...{ day: '2026-12-15', reviews: [...M, ...T].map((c) => c.key) },
    ...{ newCards: N.map((c) => c.key), typing: T.map((c) => c.key) },
    answered: Object.fromEntries(answered.map((k) => [k, 'recognised' as const])),
  };
  const props = { day, stages, pool: POOL, onExit, reasks, sound: false };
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

let clock = 1_000_000;
let now: MockInstance<() => number>;
beforeEach(() => {
  clock = 1_000_000;
  now = vi.spyOn(Date, 'now').mockImplementation(() => clock);
  vi.mocked(useFocusOnChange).mockClear();
});
afterEach(() => now.mockRestore());

const ofClass = (tree: ComponentChildren, cls: string) =>
  elements(tree).filter((el) => classes(el).includes(cls));
const flat = (node: ComponentChildren) => text(node).replace(/\s+/g, ' ').trim();
const question = (tree: ComponentChildren) =>
  elements(tree).find((el) => el.props['data-focus'] === 'question');
const button = (tree: ComponentChildren, label: string) =>
  buttons(tree).find((b) => text(b.props.children).trim() === label);
const stageCard = (tree: ComponentChildren) => ofClass(tree, 'stage-card')[0];
/** What is on stage: a Next card's title, an intro word, the board, a question, or 'done'. */
const onStage = (tree: ComponentChildren): string => {
  if (elements(tree).some((el) => el.props['data-focus'] === 'done')) return 'done';
  if (stageCard(tree)) return flat(question(stageCard(tree))?.props.children);
  if (ofClass(tree, 'intro-card').length) return `intro ${flat(question(tree)?.props.children)}`;
  if (ofClass(tree, 'match').length) return 'board';
  const word = flat(question(tree)?.props.children);
  if (ofClass(tree, 'choice').length) return `choice ${word}`;
  if (ofClass(tree, 'typing').length) return `typing ${word}`;
  return `other ${word}`;
};
const view = (tree: ComponentChildren) =>
  (tree as VNode<{ children: VNode<{ onSubmit: (s: string) => void }> }>).props.children;
const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};
const fill = (tree: ComponentChildren) =>
  ofClass(tree, 'round-progress__fill')
    .flatMap(classes)
    .find((c) => c.startsWith('round-progress__fill--'));
const bar = (tree: ComponentChildren) =>
  elements(tree).find((el) => el.props.role === 'progressbar')?.props['aria-valuemax'];

/** Answers the choice or typed question on stage rightly, then taps Next. */
const answerRight = async (render: () => ComponentChildren) => {
  const tree = render();
  const stage = onStage(tree);
  const key = stage.split(' ').at(-1)!;
  if (stage.startsWith('choice')) {
    buttons(ofClass(tree, 'choice')[0])
      .find((b) => text(b.props.children) === `meaning ${key}`)!
      .props.onClick?.();
  } else if (stage.startsWith('typing')) {
    view(tree).props.onSubmit(`meaning ${key}`);
  } else throw new Error(`not a question: ${stage}`);
  button(render(), 'Next')!.props.onClick?.();
  await flush();
  return render();
};
/** Waits out the guard, then taps `label` (Start or Got it). */
const tap = (render: () => ComponentChildren, label: string, wait = ENTER_MS) => {
  clock += wait;
  const b = button(render(), label);
  expect(b, label).toBeDefined();
  b!.props.onClick?.();
  return render();
};
/** Every screen from the first to the board, and the trees on the way. */
const walkToBoard = async (render: () => ComponentChildren) => {
  const trees = [render()];
  trees.push(await answerRight(render), await answerRight(render));
  trees.push(tap(render, 'Start'));
  trees.push(await answerRight(render), await answerRight(render));
  trees.push(tap(render, 'Start'));
  for (let i = 0; i < 4; i++) trees.push(tap(render, 'Got it'));
  return trees;
};

describe('a three-stage daily round through Round (plan step 2, C3)', () => {
  // amendments "the matching board behind earlier stages (riskiest; first)"; request.md:21
  // "multiple choice → typing → new words (intro, then matching)"
  it('shows the matching board only once the head reaches the matching stage', async () => {
    const trees = await walkToBoard(mount(THREE));
    expect(trees.map(onStage)).toEqual([
      'choice word m0',
      'choice word m1',
      'Next: Typing',
      'typing word t0',
      'typing word t1',
      'Next: New words',
      'intro word n0',
      'intro word n1',
      'intro word n2',
      'intro word n3',
      'board',
    ]);
    expect(trees.slice(0, -1).map((t) => ofClass(t, 'match').length)).toEqual(Array(10).fill(0));
    const tiles = ofClass(trees.at(-1), 'match__tile').map((t) => flat(t.props.children));
    expect(tiles).toEqual(expect.arrayContaining(N.map((c) => c.front)));
  });

  // plan Tests "Next: Typing and Next: New words lines"; PR 2's stageLine and count
  it('each Next card says what comes and how many words', async () => {
    const trees = await walkToBoard(mount(THREE));
    const said = [trees[2], trees[5]].map((t) => flat(stageCard(t)?.props.children));
    expect(said[0]).toContain('Type the answer for each word.');
    expect(said[0]).toContain('2 words');
    expect(said[1]).toContain('Meet each new word, then match them.');
    expect(said[1]).toContain('4 words');
  });

  // plan Tests "intro after Start"; request.md:21 focus must land sensibly
  it('Start on "Next: New words", after 240 ms, brings the first new word, focused', async () => {
    const render = mount(THREE);
    await answerRight(render);
    await answerRight(render);
    tap(render, 'Start');
    await answerRight(render);
    await answerRight(render);
    expect(vi.mocked(useFocusOnChange).mock.calls.at(-1)?.[1]).toBe('stage|2');
    // amendment F3 carried: a double tap on the last Next can't skip the Next card
    expect(onStage(tap(render, 'Start', ENTER_MS - 1))).toBe('Next: New words');
    expect(onStage(tap(render, 'Start', 1))).toBe('intro word n0');
    expect(vi.mocked(useFocusOnChange).mock.calls.at(-1)?.[1]).toBe('intro|n0');
  });

  // amendment "progress bar colour follows the head's stage"; C3 the round's cards are all stages'
  it("colours the bar by the head's stage, over all 8 cards", async () => {
    const trees = await walkToBoard(mount(THREE));
    expect(bar(trees[0])).toBe(8);
    expect([0, 2, 3, 5, 6, 10].map((i) => fill(trees[i]))).toEqual([
      'round-progress__fill--choice',
      'round-progress__fill--typing',
      'round-progress__fill--typing',
      'round-progress__fill--matching',
      'round-progress__fill--matching',
      'round-progress__fill--matching',
    ]);
  });

  // amendment "a stage left with one live card still gets its Next card"
  it('a stage of one card still gets its Next card', async () => {
    const render = mount([THREE[0], { game: 'typing', cards: [T[0]] }]);
    await answerRight(render);
    const tree = await answerRight(render);
    expect(onStage(tree)).toBe('Next: Typing');
    expect(flat(stageCard(tree)?.props.children)).toContain('1 word');
  });
});

describe('Continue and kept re-asks across stages (plan step 2; request.md:26)', () => {
  // plan step 4 "Continue mid-round into a later stage (no Next card, lands on the question)"
  it.each([
    [['m0', 'm1'], 'typing word t0'],
    [['m0', 'm1', 't0', 't1'], 'intro word n0'],
  ])('Continue with %j answered opens on "%s", no Next card', (answered, first) => {
    const tree = mount(THREE, { answered })();
    expect(stageCard(tree)).toBeUndefined();
    expect(onStage(tree)).toBe(first);
  });

  // amendment "Stop on a Next card → onExit gets pending re-asks"
  it('Stop on a Next card leaves with the re-asks still pending', async () => {
    const onExit = vi.fn();
    const render = mount(THREE, { answered: ['t0'], reasks: ['t0'], onExit });
    await answerRight(render);
    const tree = await answerRight(render);
    expect(onStage(tree)).toBe('Next: Typing');
    button(tree, 'Stop')!.props.onClick?.();
    expect(onExit).toHaveBeenCalledWith(['t0']);
  });

  // amendment "exitRound keeps re-asks across stages": each kept miss is asked at its stage's end
  it('asks each kept re-ask at the end of its own stage', async () => {
    const render = mount(THREE, { answered: ['m1', 't0'], reasks: ['m1', 't0'] });
    const seen = [onStage(render())];
    seen.push(onStage(await answerRight(render)), onStage(await answerRight(render)));
    seen.push(onStage(tap(render, 'Start')));
    seen.push(onStage(await answerRight(render)), onStage(await answerRight(render)));
    expect(seen).toEqual([
      'choice word m0',
      'choice word m1',
      'Next: Typing',
      'typing word t1',
      'typing word t0',
      'Next: New words',
    ]);
  });
});

describe("Keep going's one-stage round via stages (amendment C3; request.md:26)", () => {
  it('opens on the intro, with no Next card', () => {
    const tree = mount([{ game: 'matching', cards: N, intro: true }])();
    expect(stageCard(tree)).toBeUndefined();
    expect(onStage(tree)).toBe('intro word n0');
  });
});
