import { Fragment, type ComponentChildren, type VNode } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CardFormScreen } from '../cards/CardForm';
import type { DayRecord, StoredCard } from '../storage/db';
import type { FrontGroups } from './choice';
import { Round } from './Round';
import { buttons, classes, text } from './testVnodes';
import { recordAnswer, undoAnswer, type UndoToken } from './todayActions';

// Acceptance, M13 13.3 plan.md step 2 "A wrong Multiple choice pick saves the option": Round is
// driven without a DOM, as in choice-scoring.acceptance.test.tsx (a stand-in for preact/hooks keeps
// Round's own state between calls); saves and undos (todayActions), tones and focus are the seams.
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
  return { ...real, recordAnswer: vi.fn(), undoAnswer: vi.fn() };
});
vi.mock('../sound/sound', async (importOriginal) => {
  const real = await importOriginal<typeof import('../sound/sound')>();
  return { ...real, playCue: vi.fn(), appAudio: vi.fn(() => ({})) };
});
vi.mock('../design/focus', async (importOriginal) => {
  const real = await importOriginal<typeof import('../design/focus')>();
  return { ...real, useFocusOnChange: vi.fn() };
});

const DAY = '2026-12-14';
const card = (key: string): StoredCard => ({
  ...{ key, front: `word ${key}`, back: `meaning ${key}` },
  ...{ tags: [], archived: false, createdAt: 1 },
});
const CARDS = ['k0', 'k1', 'k2', 'k3'].map(card);
// Exactly 4 backs, so every one is an option on every question (Multiple choice shows 4).
const POOL = CARDS.map((c) => c.back);

interface Options {
  practice?: boolean;
  pool?: string[];
  fronts?: FrontGroups;
}
/** Mounts Round over `live`; render() calls it again with the state its handlers have set. */
const mount = (live: StoredCard[], { practice = false, pool = POOL, fronts }: Options = {}) => {
  const day: DayRecord = { day: DAY, reviews: live.map((c) => c.key), newCards: [], answered: {} };
  const props = { day, live, pool, fronts, game: 'choice' as const, onExit: () => {}, practice };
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
const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};
const button = (tree: ComponentChildren, label: string) =>
  buttons(tree).find((b) => text(b.props.children).trim() === label);
/** Taps the option the view shows with exactly this text. */
const pick = (render: Render, shown: string) => {
  const options = buttons(render()).filter((b) => classes(b).includes('choice__option'));
  const option = options.find((b) => text(b.props.children).trim() === shown);
  expect(
    option,
    `option "${shown}" among ${options.map((o) => text(o.props.children))}`,
  ).toBeDefined();
  option!.props.onClick?.();
};
const next = async (render: Render) => {
  const found = button(render(), 'Next');
  expect(found, 'a Next button').toBeDefined();
  found!.props.onClick?.();
  await flush();
};
/** Each save: its card key, outcome and the picked argument (recordAnswer's 5th). */
const logged = () => vi.mocked(recordAnswer).mock.calls.map((c) => [c[1], c[2], c[4]]);
const findOf = (node: ComponentChildren, type: unknown): VNode | undefined => {
  if (node == null || typeof node !== 'object') return undefined;
  if (Array.isArray(node)) return node.map((n) => findOf(n, type)).find(Boolean);
  const vnode = node as VNode<{ children?: ComponentChildren }>;
  if (vnode.type === type) return vnode;
  const walk = typeof vnode.type === 'string' || vnode.type === Fragment;
  return walk ? findOf(vnode.props.children, type) : undefined;
};
type FormProps = { onSaved: (c: StoredCard, from?: string) => Promise<void> };

let undoKey = 0;
beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 14, 9) });
  vi.mocked(recordAnswer)
    .mockReset()
    .mockImplementation(async (dayKey, key) => ({
      ...{ ok: true, day: { day: dayKey, reviews: [], newCards: [], answered: {} } },
      undo: { key, logKey: ++undoKey } as unknown as UndoToken,
    }));
  vi.mocked(undoAnswer)
    .mockReset()
    .mockResolvedValue({ ok: true, day: { day: DAY, reviews: [], newCards: [], answered: {} } });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('a Multiple choice pick in a round saves the wrong option (plan.md step 2)', () => {
  // plan.md step 2 "a wrong forward pick saves `{ side: 'back', text: <option shown> }`"; 13.2
  // note "the wrong option's text exactly as shown; side ... forward Multiple choice: `back`"
  it('a wrong forward pick saves picked: side back, the option as shown', async () => {
    const render = mount([CARDS[0]]);
    pick(render, 'meaning k2');
    await next(render);
    expect(logged()).toEqual([['k0', 'wrong', { side: 'back', text: 'meaning k2' }]]);
  });

  // plan.md step 2 "a right pick saves none" (GUARD: main saves no picked)
  it('a right pick saves no picked', async () => {
    const render = mount([CARDS[0]]);
    pick(render, 'meaning k0');
    await next(render);
    expect(logged()).toEqual([['k0', 'recognised', undefined]]);
  });

  // plan.md step 2 "a back-to-front wrong pick saves `{ side: 'front', text: '<a> / <b>' }` when
  // the option is a group"; Facts "a back-to-front question's options are front groups joined by
  // " / "" (choice.ts:79-98)
  it('a back-to-front wrong pick of a group saves picked: side front, the group as shown', async () => {
    // perro/dog asked back to front; gato and minino both mean "cat" (one option, a group).
    const reverse: StoredCard = { ...card('id:0'), key: 'rev:id:0', front: 'dog', back: 'perro' };
    const fronts: FrontGroups = {
      'my words\ndog': ['perro'],
      'my words\ncat': ['gato', 'minino'],
      'my words\nhouse': ['casa'],
      'my words\nbird': ['pájaro'],
    };
    const render = mount([reverse], { pool: ['dog', 'cat', 'house', 'bird'], fronts });
    pick(render, 'gato / minino');
    await next(render);
    expect(logged()).toEqual([['rev:id:0', 'wrong', { side: 'front', text: 'gato / minino' }]]);
  });

  // plan.md step 2 "a re-ask saves nothing": only the first answer is saved, with its own pick
  it('a re-ask picked wrong again saves nothing more', async () => {
    const render = mount([CARDS[0]]);
    pick(render, 'meaning k2');
    await next(render);
    pick(render, 'meaning k3'); // the re-ask at the round's end
    await next(render);
    expect(logged()).toEqual([['k0', 'wrong', { side: 'back', text: 'meaning k2' }]]);
  });

  // plan.md step 2 "Practice: `save` is a no-op, so nothing is logged"; "practice calls no save"
  // (GUARD: practice saves nothing on main)
  it('a wrong pick in practice calls no save', async () => {
    const render = mount([CARDS[0]], { practice: true });
    pick(render, 'meaning k2');
    await next(render);
    expect(recordAnswer).not.toHaveBeenCalled();
  });

  // plan.md step 2 "**wrong pick → Edit word → Save saves `picked`**" ("`Editing` carries `picked`,
  // so `saveEdit` saves it")
  it('a wrong pick, then Edit word and Save, saves picked', async () => {
    const render = mount([CARDS[0]]);
    pick(render, 'meaning k2');
    const edit = button(render(), 'Edit word');
    expect(edit, 'an Edit word button').toBeDefined();
    edit!.props.onClick?.();
    const form = findOf(render(), CardFormScreen) as VNode<FormProps> | undefined;
    expect(form, 'the Edit word form').toBeDefined();
    await form!.props.onSaved({ ...CARDS[0], notes: 'a note' }, 'k0');
    await flush();
    expect(logged()).toEqual([['k0', 'wrong', { side: 'back', text: 'meaning k2' }]]);
  });

  // plan.md step 2 "Undo, then a right pick, saves no `picked`"
  it('Undo after a wrong pick, then a right pick, saves no picked', async () => {
    const render = mount([CARDS[0], CARDS[1]]);
    pick(render, 'meaning k2');
    await next(render);
    const undo = buttons(render()).find(
      (b) => (b.props as Record<string, unknown>)['aria-label'] === 'Undo last answer',
    );
    expect(undo, 'an Undo button in the head').toBeDefined();
    undo!.props.onClick?.();
    await flush();
    pick(render, 'meaning k0');
    await next(render);
    expect(undoAnswer).toHaveBeenCalledTimes(1);
    expect(logged()).toEqual([
      ['k0', 'wrong', { side: 'back', text: 'meaning k2' }],
      ['k0', 'recognised', undefined],
    ]);
  });
});
