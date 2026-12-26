import type { ComponentChildren, VNode } from 'preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadPictureKeys } from '../cards/cardActions';
import { CardFormScreen } from '../cards/CardForm';
import { DEFAULT_SETTINGS } from '../settings/settings';
import type { StoredCard } from '../storage/db';
import { elements, type ElementNode } from '../today/testVnodes';
import { WordListScreen } from './WordList';

// 18.4b review c1: the Word list re-reads which words have a picture after each Save from its
// form, and before the list comes back, so the row that takes focus already has its mark right.
const hooks = vi.hoisted(() => ({ slots: [] as unknown[], i: 0 }));
vi.mock('preact/hooks', async (importOriginal) => {
  const real = await importOriginal<typeof import('preact/hooks')>();
  const slot = (make: () => unknown) => {
    const i = hooks.i++;
    if (!(i in hooks.slots)) hooks.slots[i] = make();
    return i;
  };
  return {
    ...real,
    useState: (init: unknown) => {
      const i = slot(() => (typeof init === 'function' ? (init as () => unknown)() : init));
      const set = (next: unknown) => {
        hooks.slots[i] =
          typeof next === 'function' ? (next as (v: unknown) => unknown)(hooks.slots[i]) : next;
      };
      return [hooks.slots[i], set];
    },
    useRef: (init: unknown) => hooks.slots[slot(() => ({ current: init }))],
    useEffect: () => {},
    useLayoutEffect: () => {},
  };
});
vi.mock('../cards/cardActions', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../cards/cardActions')>()),
  loadPictureKeys: vi.fn(),
}));

type ScreenProps = Parameters<typeof WordListScreen>[0];
const card = (front: string): StoredCard => ({
  ...{ key: `front:${front}`, front, back: `${front} meaning`, tags: [], archived: false },
  createdAt: 1,
});
const CARDS = [card('кошка'), card('дом')];
const noop = () => {};
const screen: ScreenProps = { cards: CARDS, day: undefined, now: 1, onBack: noop, onEdited: noop };
const render = () => {
  hooks.i = 0;
  return (WordListScreen as (p: ScreenProps) => VNode)(screen);
};
/** The form's vnode, unexpanded (its own hooks would share the mocked slots). */
const formOf = (node: ComponentChildren): VNode<{ onSaved: (c: StoredCard) => Promise<void> }> => {
  const found = (n: ComponentChildren): VNode | undefined => {
    if (n == null || typeof n !== 'object') return undefined;
    if (Array.isArray(n)) return n.map(found).find(Boolean);
    const vnode = n as VNode<{ children?: ComponentChildren }>;
    return vnode.type === CardFormScreen ? vnode : found(vnode.props.children);
  };
  const form = found(node);
  if (!form) throw new Error('no card form');
  return form as VNode<{ onSaved: (c: StoredCard) => Promise<void> }>;
};
const rows = () => elements(render()).filter((el) => el.props.class === 'word-row');
const marked = () =>
  rows()
    .filter((row) => elements(row).some((el) => el.props.class === 'word-row__picture'))
    .map((row) => row.props['data-key']);
const edit = (key: string) => {
  const row = rows().find((el: ElementNode) => el.props['data-key'] === key);
  (row?.props.onClick as () => void)();
};

describe('the Word list re-reads its picture marks after a Save', () => {
  beforeEach(() => {
    hooks.slots = [];
    const settings = JSON.stringify(DEFAULT_SETTINGS);
    vi.stubGlobal('localStorage', { getItem: () => settings, setItem: noop });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('a picture added in the form marks its word once saved', async () => {
    expect(marked()).toEqual([]);
    edit('front:дом');
    vi.mocked(loadPictureKeys).mockResolvedValue(new Set(['front:дом']));
    await formOf(render()).props.onSaved(CARDS[1]);
    expect(marked()).toEqual(['front:дом']);
  });

  it('a picture removed in the form unmarks its word once saved', async () => {
    edit('front:кошка');
    vi.mocked(loadPictureKeys).mockResolvedValue(new Set(['front:кошка']));
    await formOf(render()).props.onSaved(CARDS[0]);
    expect(marked()).toEqual(['front:кошка']);
    edit('front:кошка');
    vi.mocked(loadPictureKeys).mockResolvedValue(new Set());
    await formOf(render()).props.onSaved(CARDS[0]);
    expect(marked()).toEqual([]);
  });

  it('the list comes back only once the marks are read', async () => {
    edit('front:дом');
    let found: (keys: Set<string>) => void = noop;
    vi.mocked(loadPictureKeys).mockReturnValue(new Promise((resolve) => (found = resolve)));
    const saved = formOf(render()).props.onSaved(CARDS[1]);
    expect(() => formOf(render())).not.toThrow(); // still the form while the keys are read
    found(new Set(['front:дом']));
    await saved;
    expect(marked()).toEqual(['front:дом']);
  });
});
