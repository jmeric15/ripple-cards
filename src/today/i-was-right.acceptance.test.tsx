import { Fragment, type ComponentChildren, type VNode } from 'preact';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CardFormScreen } from '../cards/CardForm';
import { advanceDelay } from './AnswerPanel';
import type { DayRecord, StoredCard } from '../storage/db';
import { Round, roundFocus, RoundView, type Step } from './Round';
import { buttons, classes, elements, text } from './testVnodes';
import { recordAnswer } from './todayActions';
import { TypeCardView } from './TypeCardView';

// Acceptance, plan step 1 (the re-mark). request.md:42-43 '6.2 "I was right". After a typed miss,
// one tap re-marks it as known but hard, and removes the re-ask.'; request.md:96-100 (Gate 1)
// 'Known but hard — Saved as a typo (Hard), as the roadmap says; no re-ask.'
// Harness: practice-round.acceptance.test.tsx (Round called as a function under a preact/hooks
// stand-in; recordAnswer, focus and sound mocked).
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

const I_WAS_RIGHT = 'I was right'; // request.md:42
const card = (key: string): StoredCard => ({
  ...{ key, front: `word ${key}`, back: `meaning ${key}` },
  ...{ tags: [], archived: false, createdAt: 1 },
});
const CARDS = ['k0', 'k1', 'k2', 'k3', 'k4'].map(card);
const TWO = CARDS.slice(0, 2);
type Game = 'choice' | 'typing';

const mount = (game: Game, practice = false) => {
  const day: DayRecord = { day: '2026-12-23', reviews: ['k0', 'k1'], newCards: [], answered: {} };
  // LT2a: Round no longer builds practice's two stages itself (Practise weak words went), so they're handed in.
  const stages = practice
    ? [
        { game: 'choice' as const, cards: TWO },
        { game: 'typing' as const, cards: TWO },
      ]
    : [{ game, cards: TWO, intro: false }];
  const props = { day, stages, pool: CARDS.map((c) => c.back), onExit: () => {}, practice };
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

const ofClass = (tree: ComponentChildren, cls: string) =>
  elements(tree).filter((el) => classes(el).includes(cls));
const onStage = (tree: ComponentChildren): string => {
  if (elements(tree).some((el) => el.props['data-focus'] === 'done')) return 'done';
  const front = elements(tree).find((el) => el.props['data-focus'] === 'question');
  const kind = ofClass(tree, 'typing').length > 0 ? 'typing' : 'choice';
  return `${kind} ${text(front?.props.children)}`;
};
const button = (tree: ComponentChildren, label: string) =>
  buttons(tree).find((b) => text(b.props.children).trim() === label);
/** The first vnode of `type` under `node`, host elements and fragments walked, components not called. */
const findVnode = (node: ComponentChildren, type: unknown): VNode | undefined => {
  if (node == null || typeof node !== 'object') return undefined;
  if (Array.isArray(node)) return node.map((n) => findVnode(n, type)).find(Boolean);
  const vnode = node as VNode<{ children?: ComponentChildren }>;
  if (vnode.type === type) return vnode;
  const walk = typeof vnode.type === 'string' || vnode.type === Fragment;
  return walk ? findVnode(vnode.props.children, type) : undefined;
};
const roundView = (tree: ComponentChildren) =>
  findVnode(tree, RoundView) as VNode<{ onSubmit: (s: string) => void }>;
const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};
const type = (render: Render, typed: string) => {
  roundView(render()).props.onSubmit(typed);
  return render();
};
const tap = async (render: Render, label: string) => {
  const found = button(render(), label);
  expect(found, `a "${label}" button`).toBeDefined();
  found!.props.onClick?.();
  await flush();
  // A practice round shows a "Next: Typing" card between its passes; Start it past its guard.
  const start = ofClass(render(), 'stage-card').flatMap((c) => buttons(c))[0];
  if (start) {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
    start.props.onClick?.();
    clock.mockRestore();
  }
  return render();
};
const pickRight = async (render: Render, key: string) => {
  const options = buttons(ofClass(render(), 'choice')[0]);
  options.find((b) => text(b.props.children) === `meaning ${key}`)!.props.onClick?.();
  return tap(render, 'Next');
};
const saved = () => vi.mocked(recordAnswer).mock.calls.map((c) => [c[1], c[2]]);

beforeEach(() => vi.mocked(recordAnswer).mockClear());

describe('"I was right" after a typed miss', () => {
  // request.md:43 "After a typed miss, one tap re-marks it as known but hard, and removes the
  // re-ask"; request.md:98 "Saved as a typo (Hard) … no re-ask"
  it('one tap, then Next: saves typo once, and the word is not asked again', async () => {
    const render = mount('typing');
    type(render, 'zzz');
    await tap(render, I_WAS_RIGHT);
    // plan step 1: TypedAnswer.overruled marks the re-mark; the result Next records is 'typo'.
    const typeCard = findVnode(RoundView(roundView(render()).props as never), TypeCardView);
    expect(typeCard?.props).toMatchObject({ typed: { result: 'typo', overruled: true } });
    expect(onStage(await tap(render, 'Next'))).toBe('typing word k1');
    expect(saved()).toEqual([['k0', 'typo']]);
    type(render, 'meaning k1');
    expect(onStage(await tap(render, 'Next'))).toBe('done');
    expect(saved()).toEqual([
      ['k0', 'typo'],
      ['k1', 'right'],
    ]);
  });

  // request.md:43 "After a typed miss": not before an answer, after a right answer or a slip
  it.each([
    ['before an answer', undefined],
    ['after a right answer', 'meaning k0'],
    ['after a slip (typo)', 'meanng k0'],
  ])('typing: no "I was right" %s', (_, typed) => {
    const render = mount('typing');
    const tree = typed === undefined ? render() : type(render, typed);
    expect(button(tree, I_WAS_RIGHT)).toBeUndefined();
  });

  it('typing: "I was right" shows after a miss', () => {
    expect(button(type(mount('typing'), 'zzz'), I_WAS_RIGHT)).toBeDefined();
  });

  // request.md:43 "a typed miss": a multiple-choice miss gets no button
  it('multiple choice: no "I was right" after a wrong pick', () => {
    const render = mount('choice');
    buttons(ofClass(render(), 'choice')[0])
      .find((b) => text(b.props.children) !== 'meaning k0')!
      .props.onClick?.();
    const tree = render();
    expect(button(tree, 'Next')).toBeDefined();
    expect(button(tree, I_WAS_RIGHT)).toBeUndefined();
  });

  // request.md:98 "Saved as a typo (Hard)": Edit word saves the answer the panel shows, so the
  // re-marked one (plan step 1 "Edit word, which reads the same `answered`, records typo")
  it('Edit word after the re-mark saves typo', async () => {
    const render = mount('typing');
    type(render, 'zzz');
    await tap(render, I_WAS_RIGHT);
    await tap(render, 'Edit word');
    const form = findVnode(render(), CardFormScreen) as VNode<{
      onSaved: (c: StoredCard) => Promise<void>;
    }>;
    expect(form, 'the card form').toBeDefined();
    await form.props.onSaved(TWO[0]);
    await flush();
    expect(saved()).toEqual([['k0', 'typo']]);
  });

  // request.md:43 "removes the re-ask" (practice re-asks a typed miss too; it saves nothing:
  // practice-round.acceptance "practice changes nothing stored")
  it('practice: the re-mark drops the re-ask, and nothing is saved', async () => {
    const render = mount('choice', true);
    await pickRight(render, 'k0');
    expect(onStage(await pickRight(render, 'k1'))).toBe('typing word k0');
    type(render, 'zzz');
    await tap(render, I_WAS_RIGHT);
    expect(onStage(await tap(render, 'Next'))).toBe('typing word k1');
    type(render, 'meaning k1');
    expect(onStage(await tap(render, 'Next'))).toBe('done');
    expect(recordAnswer).not.toHaveBeenCalled();
  });
});

describe('TypeCardView onOverrule (plan step 1)', () => {
  // request.md:43 "one tap re-marks it": the button calls onOverrule once
  it('"I was right" on a typed miss calls onOverrule once, not onNext', () => {
    const [onOverrule, onNext] = [vi.fn(), vi.fn()];
    const props = {
      ...{ card: card('k0'), typed: { text: 'zzz', result: 'wrong' as const } },
      ...{ onSubmit: () => {}, onNext, onOverrule },
    };
    button(TypeCardView(props as never), I_WAS_RIGHT)?.props.onClick?.();
    expect([onOverrule.mock.calls.length, onNext.mock.calls.length]).toEqual([1, 0]);
  });
});

// Gate 1 accepted the plan's rules for the items request.md left open (plan step 1; plan review
// F2, F3). Added after the acceptance run, so they aren't in its index.
describe('"I was right": the plan rules', () => {
  it('waits for Next (held), whatever auto-advance says', async () => {
    const render = mount('typing');
    type(render, 'zzz');
    await tap(render, I_WAS_RIGHT);
    const step = (roundView(render()).props as unknown as { step: Step }).step;
    expect(step.held).toBe(true);
    expect(advanceDelay({ tone: 'right', on: true, held: step.held === true })).toBeUndefined();
    expect(
      roundFocus({ pending: [{ card: TWO[0], reask: false }], missed: 0 }, step, undefined),
    ).toEqual({ key: 'q|k0|false|overruled', selector: '[data-focus="next"]' });
  });

  it('shows no button after a blank submit', () => {
    expect(button(type(mount('typing'), '   '), I_WAS_RIGHT)).toBeUndefined();
  });

  it('shows no button on a re-ask', async () => {
    const render = mount('typing');
    type(render, 'zzz');
    await tap(render, 'Next');
    type(render, 'meaning k1');
    expect(onStage(await tap(render, 'Next'))).toBe('typing word k0');
    expect(button(type(render, 'zzz'), I_WAS_RIGHT)).toBeUndefined();
  });

  it('lets a Next already saving win: one wrong save, and the re-ask stays', async () => {
    let finish: (value: { ok: true; day: DayRecord }) => void = () => {};
    vi.mocked(recordAnswer).mockImplementationOnce(
      () => new Promise((resolve) => (finish = resolve)),
    );
    const render = mount('typing');
    type(render, 'zzz');
    button(render(), 'Next')!.props.onClick?.();
    button(render(), I_WAS_RIGHT)!.props.onClick?.();
    // Ignored while the save runs: the panel still shows the miss and its button.
    expect(button(render(), I_WAS_RIGHT)).toBeDefined();
    finish({ ok: true, day: {} as DayRecord });
    await flush();
    expect(saved()).toEqual([['k0', 'wrong']]);
    type(render, 'meaning k1');
    expect(onStage(await tap(render, 'Next'))).toBe('typing word k0');
  });

  it('says the answer was marked right, without the shake', () => {
    const props = {
      ...{ card: card('k0'), typed: { text: 'zzz', result: 'typo', overruled: true } },
      ...{ onSubmit: () => {}, onNext: () => {}, onOverrule: () => {} },
    };
    const tree = TypeCardView(props as never);
    expect(text(tree)).toContain('Marked right (known but hard) — the answer is meaning k0');
    expect(text(tree)).toContain('You typed: zzz');
    expect(button(tree, I_WAS_RIGHT)).toBeUndefined();
    expect(elements(tree).some((el) => classes(el).includes('motion-shake'))).toBe(false);
  });
});
