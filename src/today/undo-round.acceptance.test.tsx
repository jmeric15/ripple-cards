import { Fragment, type ComponentChildren, type VNode } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { CardFormScreen } from '../cards/CardForm';
import { useFocusOnChange } from '../design/focus';
import type { DayRecord, StoredCard } from '../storage/db';
import { Round, RoundView } from './Round';
import type { Game } from './rounds';
import type { Stage } from './session';
import { buttons, classes, elements, text } from './testVnodes';
import { recordAnswer, undoAnswer, type AnswerResult, type UndoToken } from './todayActions';

// Acceptance, plan steps 1–2 (Round keeps the last saved answer; the Undo button in the head).
// request.md:44-46 "6.3 Undo the last answer. Reverts the schedule, the log entry and the day's
// answer in one transaction. Available until the next answer."; request.md:89-94 (Gate 1) "Choice,
// typing and flip answers, until the next answer or leaving the round; not on a matching board.
// Button in the round's head beside Stop." Harness: i-was-right.acceptance.test.tsx (Round called
// as a function under a preact/hooks stand-in; todayActions, focus and sound mocked).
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
  recordAnswer: vi.fn(),
  undoAnswer: vi.fn(),
}));
vi.mock('../sound/sound', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../sound/sound')>()),
  ...{ playCue: vi.fn(), appAudio: vi.fn(() => ({})) },
}));
vi.mock('../design/focus', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../design/focus')>()),
  useFocusOnChange: vi.fn(),
}));

const ENTER_MS = 240; // motion.base: Start waits this long after its card appears
const FLIP_MS = 400; // motion.flip: a flip card can be graded once it has turned
const UNDO_NAME = 'Undo last answer'; // plan step 2 (request.md:93 "Button in the round's head")
const card = (key: string): StoredCard => ({
  ...{ key, front: `word ${key}`, back: `meaning ${key}` },
  ...{ tags: [], archived: false, createdAt: 1 },
});
const CARDS = ['k0', 'k1', 'k2', 'k3', 'k4', 'k5'].map(card);
const POOL = CARDS.map((c) => c.back);
const DAY: DayRecord = {
  ...{ day: '2026-12-23', reviews: CARDS.map((c) => c.key) },
  ...{ newCards: [], answered: {} },
};
const ok = { ok: true, day: DAY } as const;
type Games = { stages: Stage[] } | { live: StoredCard[]; game: Game };

const mount = (games: Games, practice = false, pool = POOL) => {
  const props = { ...games, day: DAY, pool, onExit: () => {}, practice };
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
/** A one-game round; 'flip': multiple choice with under 4 backs, which asks flip cards. */
const one = (game: Game, n = 2, practice = false) =>
  game === 'flip'
    ? mount({ live: CARDS.slice(0, n), game: 'choice' }, practice, POOL.slice(0, n))
    : mount({ live: CARDS.slice(0, n), game }, practice);

let clock = 1_000_000;
let now: MockInstance<() => number>;
let logKey = 0;
beforeEach(() => {
  clock = 1_000_000;
  now = vi.spyOn(Date, 'now').mockImplementation(() => clock);
  vi.mocked(useFocusOnChange).mockClear();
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
  buttons(tree).find((b) => text(b.props.children).trim() === label);
const undoButton = (tree: ComponentChildren) =>
  ofClass(tree, 'btn--undo').find((el) => el.type === 'button') as
    (ReturnType<typeof button> & { props: Record<string, unknown> }) | undefined;
/** What is on stage: a Next card's title, the board, a question and its word, or 'done'. */
const onStage = (tree: ComponentChildren): string => {
  if (byFocus(tree, 'done').length > 0) return 'done';
  const next = ofClass(tree, 'stage-card')[0];
  if (next) return flat(byFocus(next, 'question')[0]?.props.children);
  if (ofClass(tree, 'match').length > 0) return 'board';
  const word = flat(byFocus(tree, 'question')[0]?.props.children);
  if (ofClass(tree, 'choice').length > 0) return `choice ${word}`;
  if (ofClass(tree, 'typing').length > 0) return `typing ${word}`;
  if (button(tree, 'Show answer')) return `flip ${word}`;
  return `other ${word}`;
};
/** The vnode of `type` Round renders (host elements and fragments walked), for its handlers. */
const findOf = (node: ComponentChildren, type: unknown): VNode | undefined => {
  if (node == null || typeof node !== 'object') return undefined;
  if (Array.isArray(node)) return node.map((n) => findOf(n, type)).find(Boolean);
  const vnode = node as VNode<{ children?: ComponentChildren }>;
  if (vnode.type === type) return vnode;
  const walk = typeof vnode.type === 'string' || vnode.type === Fragment;
  return walk ? findOf(vnode.props.children, type) : undefined;
};
const findView = (node: ComponentChildren) => findOf(node, RoundView);
type Handlers = {
  onSubmit: (s: string) => void;
  matching?: { onTap: (tile: { side: string; key: string }) => void };
};
const viewProps = (render: Render) => findView(render())!.props as unknown as Handlers;
const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};
/** Answers the question on stage (a flip card is graded, which saves); no Next. */
const answer = async (render: Render, right = true) => {
  const tree = render();
  const stage = onStage(tree);
  const key = stage.split(' ').at(-1)!;
  if (stage.startsWith('flip')) {
    button(tree, 'Show answer')!.props.onClick?.();
    clock += FLIP_MS;
    button(render(), right ? 'Knew it' : "Didn't know")!.props.onClick?.();
  } else if (stage.startsWith('choice')) {
    buttons(ofClass(tree, 'choice')[0])
      .find((b) => (text(b.props.children) === `meaning ${key}`) === right)!
      .props.onClick?.();
  } else if (stage.startsWith('typing')) {
    viewProps(render).onSubmit(right ? `meaning ${key}` : 'zzz');
  } else throw new Error(`not a question: ${stage}`);
  await flush();
  return render();
};
const answerNext = async (render: Render, right = true) => {
  await answer(render, right);
  button(render(), 'Next')?.props.onClick?.(); // a graded flip card has no Next
  await flush();
  return render();
};
const start = (render: Render) => {
  clock += ENTER_MS;
  button(render(), 'Start')!.props.onClick?.();
  return render();
};
const tapUndo = async (render: Render) => {
  const found = undoButton(render());
  expect(found, 'an Undo button').toBeDefined();
  found!.props.onClick?.();
  await flush();
  return render();
};
const saved = () => vi.mocked(recordAnswer).mock.calls.map((c) => [c[1], c[2]]);
const tokenOf = async (call: number) =>
  ((await vi.mocked(recordAnswer).mock.results[call].value) as { undo: UndoToken }).undo;
const findForm = (node: ComponentChildren) => findOf(node, CardFormScreen) as VNode<FormProps>;
type FormProps = { onSaved: (c: StoredCard, from?: string) => Promise<void>; onCancel: () => void };
const focusKey = () => vi.mocked(useFocusOnChange).mock.calls.at(-1)?.[1];
/** A promise the test settles: a save or an undo held in flight. */
const held = () => {
  let settle: (r: AnswerResult) => void = () => {};
  const promise = new Promise<AnswerResult>((resolve) => (settle = resolve));
  return { promise, settle };
};
const withRise = (key: string) => {
  const base = vi.mocked(recordAnswer).getMockImplementation()!;
  vi.mocked(recordAnswer).mockImplementation(async (...a) => ({
    ...(await base(...a)),
    ...(a[1] === key && { rise: { from: 1, to: 2, word: `meaning ${key}` } }),
  }));
};

describe('Undo the last answer (plan steps 1–2)', () => {
  // request.md:44 "Undo the last answer": nothing is answered on the first card
  it('shows no Undo on the first card', () => {
    expect(undoButton(one('choice')())).toBeUndefined();
  });

  // request.md:92 "Choice, typing and flip answers"; :93 "Button in the round's head beside
  // Stop"; :45 "Reverts" the save: undoAnswer(token) (plan step 1)
  it.each(['choice', 'typing', 'flip'] as const)(
    '%s: Undo in the head takes back the save and asks the card again',
    async (game) => {
      const render = one(game);
      const tree = await answerNext(render);
      expect(onStage(tree)).toBe(`${game} word k1`);
      const undo = undoButton(tree);
      expect(undo, 'an Undo button').toBeDefined();
      expect(undo!.props['aria-label'] ?? flat(undo!.props.children)).toBe(UNDO_NAME);
      const head = ofClass(tree, 'round-head')[0];
      expect(ofClass(head, 'btn--undo')).toHaveLength(1); // in the head (walks rebuild vnodes)
      expect(ofClass(head, 'btn--close')).toHaveLength(1); // beside Stop
      const after = await tapUndo(render);
      expect(vi.mocked(undoAnswer).mock.calls).toEqual([[await tokenOf(0)]]);
      expect(onStage(after)).toBe(`${game} word k0`);
      expect(button(after, 'Next'), 'asked fresh, no answer shown').toBeUndefined();
      expect(focusKey()).toBe('q|k0|false'); // plan step 2: focus moves to the question
    },
  );

  // request.md:46 "Available until the next answer": the next answer becomes the last one
  it('after the next answer, Undo takes back that one', async () => {
    const render = one('choice', 3);
    await answerNext(render);
    await answerNext(render);
    await tapUndo(render);
    expect(vi.mocked(undoAnswer).mock.calls).toEqual([[await tokenOf(1)]]);
    expect(onStage(render())).toBe('choice word k1');
  });

  // request.md:45 reverts "the day's answer": a miss undone leaves no re-ask behind
  it('a wrong answer undone takes its re-ask with it', async () => {
    const render = one('typing');
    await answerNext(render, false);
    await tapUndo(render);
    await answerNext(render);
    expect(onStage(await answerNext(render))).toBe('done');
    expect(saved()).toEqual([
      ['k0', 'wrong'],
      ['k0', 'right'],
      ['k1', 'right'],
    ]);
  });

  // request.md:44 the answer is undone, so Round done counts it as never given (plan Tests)
  it('Round done counts and best run as if the undone answer never happened', async () => {
    const render = one('choice', 3);
    await answerNext(render);
    await answerNext(render, false);
    await tapUndo(render);
    await answerNext(render);
    const done = await answerNext(render);
    expect(onStage(done)).toBe('done');
    expect(flat(done)).toContain('3 / 3 right first time');
    expect(flat(done)).toContain('3 right in a row');
  });

  // request.md:45 "Reverts the schedule": the undone answer's rise goes, an earlier one stays (F5)
  it('keeps an earlier rise when the undone answer raised nothing', async () => {
    withRise('k0');
    const render = one('choice', 3);
    await answerNext(render);
    await answerNext(render);
    await tapUndo(render);
    await answerNext(render);
    expect(flat(await answerNext(render))).toContain('1 word levelled up');
  });

  it('drops the undone answer’s rise', async () => {
    withRise('k0');
    const render = one('choice');
    await answerNext(render);
    await tapUndo(render);
    vi.mocked(recordAnswer).mockImplementation(async (_d, key) => ({
      ...ok,
      undo: { key } as never,
    }));
    await answerNext(render);
    const done = await answerNext(render);
    expect(onStage(done)).toBe('done');
    expect(flat(done)).not.toContain('levelled up');
  });

  // request.md:46 "until the next answer": a re-ask answer is an answer, and it saves nothing
  it('shows Undo on a re-ask after a saved miss, and none once the re-ask is answered', async () => {
    const render = one('typing');
    await answerNext(render, false);
    const reask = await answerNext(render, false);
    expect(onStage(reask)).toBe('typing word k0');
    expect(undoButton(reask), 'Undo for k1’s saved miss').toBeDefined();
    const after = await answerNext(render);
    expect(onStage(after)).toBe('typing word k1');
    expect(undoButton(after)).toBeUndefined();
  });

  // request.md:45 reverts the schedule, the log and the day: practice saves none of them
  it('shows no Undo in practice', async () => {
    const render = one('choice', 2, true);
    expect(onStage(await answerNext(render))).toBe('choice word k1');
    expect(undoButton(render())).toBeUndefined();
  });

  // request.md:92 "not on a matching board"; :46 "until the next answer" (a match is one)
  it('shows Undo on the Next card, none on the board or after its matches', async () => {
    const render = mount({
      stages: [
        { game: 'choice', cards: [CARDS[0]] },
        { game: 'matching', cards: CARDS.slice(1, 5) },
        { game: 'typing', cards: [CARDS[5]] },
      ],
    });
    expect(onStage(await answerNext(render))).toBe('Next: Matching pairs');
    expect(undoButton(render()), 'Undo on the Next card').toBeDefined();
    expect(onStage(start(render))).toBe('board');
    expect(undoButton(render())).toBeUndefined();
    for (const key of ['k1', 'k2', 'k3', 'k4']) {
      for (const side of ['front', 'back']) {
        viewProps(render).matching!.onTap({ side, key });
        await flush();
      }
    }
    button(render(), 'Continue')?.props.onClick?.();
    // The board's last pair is left to a flip card (matching's own rule); a match came last.
    expect(onStage(render())).toBe('flip word k4');
    expect(undoButton(render())).toBeUndefined();
  });

  // request.md:92 undo from the next question; plan step 1 (milestone F3)
  it('Undo after Start on the next stage asks the card again, not the Next card', async () => {
    const stages: Stage[] = [
      { game: 'choice', cards: [CARDS[0]] },
      { game: 'typing', cards: [CARDS[1]] },
    ];
    const render = mount({ stages });
    expect(onStage(await answerNext(render))).toBe('Next: Typing');
    expect(onStage(start(render))).toBe('typing word k1');
    expect(onStage(await tapUndo(render))).toBe('choice word k0');
  });

  // request.md:45 "in one transaction": a refused undo changed nothing (plan step 1, F4)
  it('a refused undo shows its message, keeps the card and hides the button', async () => {
    vi.mocked(undoAnswer).mockResolvedValueOnce({ ok: false, message: 'Could not undo.' });
    const render = one('choice', 3);
    await answerNext(render);
    const before = focusKey();
    const after = await tapUndo(render);
    const alerts = elements(after).filter((el) => el.props.role === 'alert');
    expect(flat(alerts)).toContain('Could not undo.');
    expect(onStage(after)).toBe('choice word k1');
    expect(undoButton(after)).toBeUndefined();
    expect(focusKey(), 'focus nudged back from the gone button').not.toBe(before);
  });

  // request.md:45-46 one answer at a time: Undo tapped while a save runs is ignored (plan step 1)
  it('ignores Undo while the next answer is saving', async () => {
    const render = one('choice', 3);
    await answerNext(render);
    const save = held();
    vi.mocked(recordAnswer).mockImplementationOnce(() => save.promise);
    await answer(render);
    button(render(), 'Next')!.props.onClick?.();
    const undo = undoButton(render());
    expect(undo, 'Undo for k0 while k1 saves').toBeDefined();
    undo!.props.onClick?.();
    await flush();
    expect(undoAnswer).not.toHaveBeenCalled();
    save.settle(ok);
    await flush();
  });

  // request.md:45 "in one transaction": nothing saves under a session about to be rewound
  // (plan review F1): Next on card B while A's undo runs saves nothing
  it('Next tapped while an undo runs saves nothing; the undone card is asked again', async () => {
    const undo = held();
    vi.mocked(undoAnswer).mockImplementationOnce(() => undo.promise);
    const render = one('choice');
    await answerNext(render);
    await answer(render); // k1's answer shown, not saved
    await tapUndo(render);
    button(render(), 'Next')?.props.onClick?.();
    await flush();
    expect(saved()).toEqual([['k0', 'recognised']]);
    undo.settle(ok);
    await flush();
    expect(onStage(render())).toBe('choice word k0');
    expect(button(render(), 'Next')).toBeUndefined();
    await answerNext(render);
    expect(onStage(await answerNext(render))).toBe('done');
    expect(saved()).toEqual([
      ['k0', 'recognised'],
      ['k0', 'recognised'],
      ['k1', 'recognised'],
    ]);
  });

  // Code review round 1: an edit re-keys the card on screen; rewinding to a session from before
  // the edit would ask the old key, whose answer then saves nothing.
  it('an edited word whose answer failed to save ends Undo', async () => {
    const render = one('choice', 3);
    await answerNext(render);
    await answer(render);
    button(render(), 'Edit word')!.props.onClick?.();
    vi.mocked(recordAnswer).mockResolvedValueOnce({ ok: false, message: 'Disk full' });
    const form = findForm(render());
    await form.props.onSaved({ ...card('k1'), key: 'k1b' }, 'k1');
    await flush();
    findForm(render()).props.onCancel();
    expect(undoButton(render())).toBeUndefined();
  });
});
