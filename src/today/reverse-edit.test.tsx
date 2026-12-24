import { Fragment, type ComponentChildren, type VNode } from 'preact';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CardFormScreen } from '../cards/CardForm';
import type { DayRecord, StoredCard } from '../storage/db';
import type { FrontGroups } from './choice';
import { Round, RoundView } from './Round';
import { keptAfterEdit } from './TodayScreen';
import { buttons, text } from './testVnodes';
import { recordAnswer } from './todayActions';

// M11 9.1d: a reverse card in a round — synonyms typed, Edit word on its word, Round done's count.
// Harness as undo-round.acceptance.test.tsx: Round called as a function under a hooks stand-in.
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
}));
vi.mock('../sound/sound', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../sound/sound')>()),
  ...{ playCue: vi.fn(), appAudio: vi.fn(() => ({})) },
}));
vi.mock('../design/focus', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../design/focus')>()),
  useFocusOnChange: vi.fn(),
}));

const WORD: StoredCard = {
  ...{ key: 'id:0', id: '0', front: 'perro', back: 'dog', tags: [], archived: false },
  createdAt: 1,
};
const REVERSE: StoredCard = { ...WORD, key: 'rev:id:0', front: 'dog', back: 'perro' };
const FRONTS: FrontGroups = { 'my words\ndog': ['perro', 'can'] };
const DAY: DayRecord = {
  day: '2026-12-24',
  reviews: ['rev:id:0', 'id:0'],
  newCards: [],
  answered: {},
};
const ok = { ok: true, day: DAY } as const;

const mount = (
  live: StoredCard[],
  extra: { intro?: boolean; onEdited?: () => void; fronts?: FrontGroups } = {},
) => {
  const props = { live, game: 'typing' as const, day: DAY, pool: ['dog'], fronts: FRONTS };
  const all = { ...props, ...extra, onExit: () => {} };
  hooks.slots = [];
  return () => {
    hooks.i = 0;
    hooks.owned = true;
    try {
      return (Round as unknown as (p: typeof all) => ComponentChildren)(all);
    } finally {
      hooks.owned = false;
    }
  };
};
type Render = ReturnType<typeof mount>;
const findOf = (node: ComponentChildren, type: unknown): VNode | undefined => {
  if (node == null || typeof node !== 'object') return undefined;
  if (Array.isArray(node)) return node.map((n) => findOf(n, type)).find(Boolean);
  const vnode = node as VNode<{ children?: ComponentChildren }>;
  if (vnode.type === type) return vnode;
  const walk = typeof vnode.type === 'string' || vnode.type === Fragment;
  return walk ? findOf(vnode.props.children, type) : undefined;
};
type FormProps = {
  card: StoredCard;
  onSaved: (c: StoredCard, from?: string) => Promise<void>;
};
const form = (render: Render) => findOf(render(), CardFormScreen) as VNode<FormProps> | undefined;
const view = (render: Render) =>
  findOf(render(), RoundView)!.props as unknown as {
    onSubmit: (s: string) => void;
    started: { newWords: number };
  };
const button = (render: Render, label: string) =>
  buttons(render()).find((b) => text(b.props.children).trim() === label);
const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};
const type = async (render: Render, answer: string) => {
  view(render).onSubmit(answer);
  await flush();
};
const saved = () => vi.mocked(recordAnswer).mock.calls.map((c) => [c[1], c[2]]);

beforeEach(() => {
  vi.mocked(recordAnswer).mockReset().mockResolvedValue(ok);
});

describe('a reverse card in a round', () => {
  it('takes a synonym from the same deck as right', async () => {
    const render = mount([REVERSE]);
    await type(render, 'can');
    button(render, 'Next')!.props.onClick?.();
    await flush();
    expect(saved()).toEqual([['rev:id:0', 'right']]);
  });

  it('opens Edit word on its word, and saves the answer on the moved reverse card', async () => {
    const onEdited = vi.fn();
    const render = mount([REVERSE, WORD], { onEdited });
    await type(render, 'perro');
    button(render, 'Edit word')!.props.onClick?.();
    expect(form(render)?.props.card).toMatchObject({ key: 'id:0', front: 'perro', back: 'dog' });
    const moved = { ...WORD, key: 'id:1', front: 'perrito' };
    await form(render)!.props.onSaved(moved, 'id:0');
    await flush();
    expect(saved()).toEqual([['rev:id:1', 'right']]);
    expect(onEdited).toHaveBeenCalledWith('id:0', 'id:1');
    // The word's own question, later in the round, moved with it.
    await type(render, 'dog');
    button(render, 'Next')!.props.onClick?.();
    await flush();
    expect(saved().at(-1)).toEqual(['id:1', 'right']);
  });

  it('keeps the reverse card through Save again after a failed save', async () => {
    const render = mount([REVERSE]);
    await type(render, 'perro');
    button(render, 'Edit word')!.props.onClick?.();
    vi.mocked(recordAnswer).mockResolvedValueOnce({ ok: false, message: 'Disk full' });
    const moved = { ...WORD, key: 'id:1' };
    await form(render)!.props.onSaved(moved, 'id:0');
    await flush();
    expect(form(render)?.props.card.key).toBe('id:1');
    await form(render)!.props.onSaved(moved);
    await flush();
    expect(saved()).toEqual([
      ['rev:id:1', 'right'],
      ['rev:id:1', 'right'],
    ]);
  });

  it("takes an edited word's old front out of its synonyms for the rest of the round", async () => {
    const typo = { ...WORD, key: 'id:a', id: 'a', front: 'chucho' };
    const can = { ...WORD, key: 'id:c', id: 'c', front: 'can' };
    const reverseOf = (w: StoredCard) => ({
      ...w,
      key: `rev:${w.key}`,
      front: w.back,
      back: w.front,
    });
    const fronts = { 'my words\ndog': ['chucho', 'can'] };
    const render = mount([reverseOf(typo), reverseOf(can)], { fronts });
    await type(render, 'chucho');
    button(render, 'Edit word')!.props.onClick?.();
    await form(render)!.props.onSaved({ ...typo, key: 'id:a2', front: 'perro' }, 'id:a');
    await flush();
    await type(render, 'chucho'); // the old front, no longer a word of the deck
    button(render, 'Next')!.props.onClick?.();
    await flush();
    expect(saved()).toEqual([
      ['rev:id:a2', 'right'],
      ['rev:id:c', 'wrong'],
    ]);
  });

  it("counts Round done's new words without new reverse cards", () => {
    const fresh = { ...WORD, key: 'id:2', front: 'gato', back: 'cat' };
    expect(view(mount([REVERSE, fresh], { intro: true })).started.newWords).toBe(1);
  });
});

describe('keptAfterEdit', () => {
  it("moves a kept re-ask of the word's reverse card too", () => {
    const kept = { day: DAY.day, keys: ['rev:id:0', 'id:0', 'id:9'] };
    expect(keptAfterEdit(kept, [], 'id:0', 'id:1').keys).toEqual(['rev:id:1', 'id:1', 'id:9']);
  });

  it("leaves the running round's own keys, either direction", () => {
    const kept = { day: DAY.day, keys: ['rev:id:0', 'id:0'] };
    expect(keptAfterEdit(kept, ['rev:id:0'], 'id:0', 'id:1').keys).toEqual(['rev:id:0', 'id:1']);
  });
});
