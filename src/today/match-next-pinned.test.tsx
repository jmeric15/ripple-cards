import type { ComponentChildren, VNode } from 'preact';
import { describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { MatchBoardView } from './MatchBoardView';
import { text } from './testVnodes';

// Sources: request.md:108 ("12 matching polish (miss shake, stagger)"); request.md:82 (focus
// moves kept); plan.md:5-7 (PR 11 note: "PR 12 can put matching's Next board/Continue in
// .round-actions if it should be pinned"); plan.md:48-52 (step 4: the button moves out of the
// card into a `div.round-actions` after it, `btn btn--block`; MatchBoardView returns a fragment;
// `data-focus="next"` stays; rendered only when the board is done); plan.md:57-58 (step 5: "Next
// board in `.round-actions` outside the card, only when done"). Vnode walk as in
// flip-faces.test.tsx; board set-up as in MatchBoardView.test.tsx.

const card = (key: string, front: string, back: string): StoredCard => ({
  ...{ key, front, back, tags: [], archived: false, createdAt: 1 },
});
const [A, B, C, D] = [
  card('a', 'gato', 'cat'),
  card('b', 'perro', 'dog'),
  card('c', 'búho', 'owl'),
  card('d', 'zorro', 'fox'),
];
type Props = Parameters<typeof MatchBoardView>[0];
const view = (overrides: Partial<Props>) =>
  MatchBoardView({
    ...{ fronts: [A, B, C, D], backs: [C, A, D, B], matched: [] },
    ...{ onTap: () => {}, onNext: () => {}, nextLabel: 'Next board', ...overrides },
  });

type El = VNode<Record<string, unknown> & { children?: ComponentChildren }>;
// Every host element in the tree, in document order (function components and fragments expanded).
const all = (node: ComponentChildren): El[] => {
  if (node == null || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(all);
  const vnode = node as El;
  if (typeof vnode.type === 'function') {
    return all((vnode.type as (p: object) => ComponentChildren)(vnode.props));
  }
  return [...(typeof vnode.type === 'string' ? [vnode] : []), ...all(vnode.props.children)];
};
const classes = (el: El) => String(el.props.class ?? el.props.className ?? '').split(/\s+/);
const byClass = (root: ComponentChildren, name: string) =>
  all(root).filter((el) => classes(el).includes(name));
const inside = (ancestor: El, el: El) => all(ancestor.props.children).includes(el);
const nextButton = (root: ComponentChildren) =>
  all(root).find((el) => el.type === 'button' && /Next board|Continue/.test(text(el)));
const DONE = ['a', 'b', 'c', 'd'];

describe('Next board is pinned in .round-actions (plan.md:48-52)', () => {
  // plan.md:48-50 "moves out of the card into a `div.round-actions` after it"
  it.each(['Next board', 'Continue'])(
    'puts %s in a div.round-actions outside .card.match',
    (label) => {
      const root = view({ matched: DONE, nextLabel: label });
      const next = nextButton(root);
      const [actions] = byClass(root, 'round-actions');
      const [board] = byClass(root, 'match');
      expect(next && text(next).trim()).toBe(label);
      expect(actions?.type).toBe('div');
      expect(actions && next && inside(actions, next)).toBe(true);
      expect(classes(board)).toContain('card');
      expect(next && inside(board, next)).toBe(false);
      expect(inside(board, actions)).toBe(false);
    },
  );

  // plan.md:49 "after it": the action row comes after the card in document order
  it('comes after the card', () => {
    const order = all(view({ matched: DONE }));
    const [board] = byClass(order, 'match');
    const [actions] = byClass(order, 'round-actions');
    expect(order.indexOf(actions)).toBeGreaterThan(order.indexOf(board));
  });

  // plan.md:50 "(btn btn--block)"; plan.md:51 "`data-focus="next"` stays on the button"
  it('is a block button that keeps data-focus="next"', () => {
    const next = nextButton(view({ matched: DONE }));
    expect(classes(next as El)).toEqual(expect.arrayContaining(['btn', 'btn--block']));
    expect(next?.props['data-focus']).toBe('next');
  });

  // plan.md:51-52 "rendered only when the board is done (as today)"
  it('renders no .round-actions until every pair is matched', () => {
    const root = view({ matched: ['a', 'b', 'c'] });
    expect(byClass(root, 'round-actions')).toEqual([]);
    expect(nextButton(root)).toBeUndefined();
  });

  // the moved button still calls onNext (behaviour kept, request.md:82)
  it('still calls onNext', () => {
    const onNext = vi.fn();
    (nextButton(view({ matched: DONE, onNext }))?.props.onClick as () => void)();
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});
