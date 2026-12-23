import { Fragment, type ComponentChildren, type ComponentProps, type VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { Round, RoundDone, RoundView } from './Round';
import type { Game } from './rounds';
import type { Stage } from './session';
import { buttons, classes, elements, text } from './testVnodes';
import { recordAnswer, undoAnswer, type UndoToken } from './todayActions';

// Acceptance, plan step 1 (Undo on Round done). request.md:44-46 "Undo the last answer. Reverts
// ... in one transaction. Available until the next answer."; :91 (Gate 1) "Next question + Round
// done". Names are the plan's. Harness: undo-round.acceptance.test.tsx.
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
  ...{ recordAnswer: vi.fn(), undoAnswer: vi.fn() },
}));
vi.mock('../sound/sound', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../sound/sound')>()),
  ...{ playCue: vi.fn(), appAudio: vi.fn(() => ({})) },
}));
vi.mock('../design/focus', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../design/focus')>()),
  useFocusOnChange: vi.fn(),
}));

const ENTER_MS = 240; // motion.base: Round done's taps wait this long (exitReady)
const UNDO = 'Undo last answer'; // plan step 1: the button's visible text on Round done
const BACK = 'Back to today';
const card = (key: string): StoredCard => ({
  ...{ key, front: `word ${key}`, back: `meaning ${key}` },
  ...{ tags: [], archived: false, createdAt: 1 },
});
// Six backs, so choice asks multiple choice (under 4 asks flip cards).
const CARDS = ['k0', 'k1', 'k2', 'k3', 'k4', 'k5'].map(card);
const DAY: DayRecord = {
  ...{ day: '2026-12-23', reviews: CARDS.map((c) => c.key) },
  ...{ newCards: [], answered: {} },
};
const ok = { ok: true, day: DAY } as const;
type Games = { stages: Stage[] } | { live: StoredCard[]; game: Game };

const mount = (
  games: Games,
  { practice = false, onExit = (() => {}) as (reasks: string[]) => void } = {},
) => {
  const props = { ...games, day: DAY, pool: CARDS.map((c) => c.back), onExit, practice };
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
const one = (game: Game, n = 2, practice = false) =>
  mount({ live: CARDS.slice(0, n), game }, { practice });

let clock = 1_000_000;
let now: MockInstance<() => number>;
let logKey = 0;
beforeEach(() => {
  clock = 1_000_000;
  now = vi.spyOn(Date, 'now').mockImplementation(() => clock);
  vi.mocked(recordAnswer)
    .mockReset()
    .mockImplementation(async (_day, key) => ({
      ...ok,
      undo: { key, logKey: ++logKey } as unknown as UndoToken,
    }));
  vi.mocked(undoAnswer).mockReset().mockResolvedValue(ok);
});
afterEach(() => now.mockRestore());

const ofClass = (tree: ComponentChildren, cls: string) =>
  elements(tree).filter((el) => classes(el).includes(cls));
const byFocus = (tree: ComponentChildren, name: string) =>
  elements(tree).filter((el) => el.props['data-focus'] === name);
const flat = (node: ComponentChildren) => text(node).replace(/\s+/g, ' ').trim();
const button = (tree: ComponentChildren, label: string) =>
  buttons(tree).find((b) => flat(b.props.children) === label);
const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};
/** 'done', a Next card's title, or the game and word asked. */
const onStage = (tree: ComponentChildren): string => {
  if (byFocus(tree, 'done').length > 0) return 'done';
  const next = ofClass(tree, 'stage-card')[0];
  if (next) return flat(byFocus(next, 'question')[0]?.props.children);
  const word = flat(byFocus(tree, 'question')[0]?.props.children);
  if (ofClass(tree, 'choice').length > 0) return `choice ${word}`;
  if (ofClass(tree, 'typing').length > 0) return `typing ${word}`;
  return `other ${word}`;
};
/** The RoundView vnode Round renders (host elements and fragments walked), for its handlers. */
const findView = (node: ComponentChildren): VNode | undefined => {
  if (node == null || typeof node !== 'object') return undefined;
  if (Array.isArray(node)) return node.map(findView).find(Boolean);
  const vnode = node as VNode<{ children?: ComponentChildren }>;
  if (vnode.type === RoundView) return vnode;
  const walk = typeof vnode.type === 'string' || vnode.type === Fragment;
  return walk ? findView(vnode.props.children) : undefined;
};
/** Answers the question on stage, then taps Next. */
const answerNext = async (render: Render, right = true) => {
  const tree = render();
  const stage = onStage(tree);
  const key = stage.split(' ').at(-1)!;
  if (stage.startsWith('choice')) {
    buttons(ofClass(tree, 'choice')[0])
      .find((b) => (text(b.props.children) === `meaning ${key}`) === right)!
      .props.onClick?.();
  } else if (stage.startsWith('typing')) {
    const props = findView(tree)!.props as unknown as { onSubmit: (s: string) => void };
    props.onSubmit(right ? `meaning ${key}` : 'zzz');
  } else throw new Error(`not a question: ${stage}`);
  await flush();
  button(render(), 'Next')?.props.onClick?.();
  await flush();
  return render();
};
const tap = async (render: Render, label: string) => {
  const found = button(render(), label);
  expect(found, label).toBeDefined();
  found!.props.onClick?.();
  await flush();
  return render();
};
const tokenOf = async (call: number) =>
  ((await vi.mocked(recordAnswer).mock.results[call].value) as { undo: UndoToken }).undo;
/** Gives the answers, then waits out Round done's tap-through wait. */
const finish = async (render: Render, answers: boolean[]) => {
  let tree = render();
  for (const right of answers) tree = await answerNext(render, right);
  clock += ENTER_MS;
  return tree;
};

describe('Undo the last answer from Round done (plan step 1)', () => {
  // request.md:91 "Next question + Round done"; plan: "Undo last answer" under Back to today
  it('Round done after a saved answer shows Undo last answer under Back to today', async () => {
    const done = await finish(one('choice'), [true, true]);
    expect(onStage(done)).toBe('done');
    const actions = ofClass(done, 'round-actions')[0];
    expect(buttons(actions).map((b) => flat(b.props.children))).toEqual([BACK, UNDO]);
  });

  // request.md:44-45 "Undo the last answer. Reverts ..."; :91 from Round done
  it('Undo on Round done takes back the last answer and asks that card again', async () => {
    const render = one('choice');
    await finish(render, [true, true]);
    const after = await tap(render, UNDO);
    expect(vi.mocked(undoAnswer).mock.calls).toEqual([[await tokenOf(1)]]);
    expect(onStage(after)).toBe('choice word k1');
    expect(button(after, 'Next'), 'asked fresh, no answer shown').toBeUndefined();
  });

  // request.md:44 the undone answer is gone: Round done counts the new one instead
  it('answering again reaches Round done with the new answer’s counts and best run', async () => {
    const render = one('choice');
    const first = await finish(render, [true, true]);
    expect(flat(first)).toContain('2 / 2 right first time');
    expect(flat(first)).toContain('2 right in a row');
    await tap(render, UNDO);
    await answerNext(render, false); // k1 missed, then its re-ask
    const done = await answerNext(render, true);
    expect(onStage(done)).toBe('done');
    expect(flat(done)).toContain('1 / 2 right first time');
    expect(flat(done)).not.toContain('2 right in a row');
  });

  // request.md:91 from Round done: the card is asked in its own stage, no Next card first
  it('multi-stage: Undo on Round done asks the last stage’s card, no Next card', async () => {
    const render = mount({
      stages: [
        { game: 'choice', cards: [CARDS[0]] },
        { game: 'typing', cards: [CARDS[1]] },
      ],
    });
    expect(onStage(await answerNext(render))).toBe('Next: Typing');
    clock += ENTER_MS;
    await tap(render, 'Start');
    expect(onStage(await finish(render, [true]))).toBe('done');
    expect(onStage(await tap(render, UNDO))).toBe('typing word k1');
  });

  // request.md:45 "in one transaction": a refused undo changes nothing, says why, and goes
  it('a refused undo shows its message on Round done and the button goes', async () => {
    vi.mocked(undoAnswer).mockResolvedValueOnce({ ok: false, message: 'Could not undo.' });
    const render = one('choice');
    await finish(render, [true, true]);
    const after = await tap(render, UNDO);
    expect(onStage(after)).toBe('done');
    const alerts = elements(after).filter((el) => el.props.role === 'alert');
    expect(flat(alerts)).toContain('Could not undo.');
    expect(button(after, UNDO)).toBeUndefined();
  });

  // request.md:91 "until ... leaving the round": Back still leaves after an undo and a new answer
  it('Back after undo and a new answer leaves the round', async () => {
    const onExit = vi.fn();
    const render = mount({ live: CARDS.slice(0, 2), game: 'choice' }, { onExit });
    await finish(render, [true, true]);
    await tap(render, UNDO);
    await finish(render, [true]);
    await tap(render, BACK);
    expect(onExit.mock.calls).toEqual([[[]]]);
  });

  // request.md:45 reverts the schedule, log and day: practice saves none of them
  it('no Undo on Round done in practice', async () => {
    const render = one('choice', 2, true);
    for (let i = 0; i < 8 && onStage(render()) !== 'done'; i += 1) {
      clock += ENTER_MS;
      if (onStage(render()).startsWith('Next:')) await tap(render, 'Start');
      else await answerNext(render);
    }
    clock += ENTER_MS;
    expect(onStage(render())).toBe('done');
    expect(button(render(), UNDO)).toBeUndefined();
  });

  // request.md:91 "until the next answer": a re-ask's answer is an answer, and it saves nothing
  it('no Undo on Round done when the last answer was a re-ask', async () => {
    const done = await finish(one('typing', 1), [false, true]);
    expect(onStage(done)).toBe('done');
    expect(button(done, UNDO)).toBeUndefined();
  });
});

describe('Round done timing (plan step 1, F2/F3; Unsettled at Gate 1, my tests)', () => {
  it('ignores Undo tapped within the tap-through wait (a double tap on Next)', async () => {
    const render = one('choice');
    await finish(render, [true, true]);
    clock -= ENTER_MS - 1; // Round done has shown for 1 ms
    button(render(), UNDO)!.props.onClick?.();
    await flush();
    expect(undoAnswer).not.toHaveBeenCalled();
    expect(onStage(render())).toBe('done');
  });

  it('keeps its elapsed time when a refused undo re-renders it', async () => {
    vi.mocked(undoAnswer).mockResolvedValueOnce({ ok: false, message: 'Could not undo.' });
    const render = one('choice');
    await finish(render, [true, true]);
    const before = flat(ofClass(render(), 'muted'));
    clock += 60_000;
    const after = await tap(render, UNDO);
    expect(flat(ofClass(after, 'muted'))).toBe(before);
  });
});

describe('RoundDone rendered alone (plan step 1)', () => {
  type Props = ComponentProps<typeof RoundDone>;
  const page = (extra: object) =>
    renderToString(
      <RoundDone
        {...({ cards: 2, missed: 0, startedAt: 0, onExit: () => {}, ...extra } as Props)}
      />,
    );
  const labels = (html: string) =>
    [...html.matchAll(/<button\b[^>]*>([^<]*)<\/button>/g)].map((m) => m[1].trim());

  // nothing to undo: Back is the only way on
  it('with no onUndo shows only Back to today', () => {
    expect(labels(page({}))).toEqual([BACK]);
  });

  // plan: "Undo last answer" under Back; a refused undo's error shows on Round done too
  it('with onUndo shows Undo last answer under Back, and its error', () => {
    const html = page({ onUndo: () => {}, error: 'Could not undo.' });
    expect(labels(html)).toEqual([BACK, UNDO]);
    expect(html).toMatch(/role="alert"[^>]*>\s*<p>Could not undo\./);
  });
});
