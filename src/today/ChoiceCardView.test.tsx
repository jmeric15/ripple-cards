import type { ComponentChildren, VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { ChoiceCardView } from './ChoiceCardView';

// Sources: plan.md Step 2 (props, markup, feedback text, Next only after a pick); request.md
// "pick the back from 4 options".
const BASE = { key: 'k', tags: [], archived: false, createdAt: 1 };
const CARD: StoredCard = { ...BASE, front: 'gato', back: 'cat', example: 'El gato duerme.' };
const OPTIONS = ['dog', 'cat', 'owl', 'fox'];
type Props = Parameters<typeof ChoiceCardView>[0];
const props = (overrides: Partial<Props>): Props => ({
  ...{ card: { ...CARD, notes: 'masculine noun' }, options: OPTIONS, answer: 1 },
  ...{ onPick: () => {}, onNext: () => {}, ...overrides },
});
const html = (o: Partial<Props>) => renderToString(<ChoiceCardView {...props(o)} />);
const shown = (o: Partial<Props>) =>
  html(o)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ');
const status = (o: Partial<Props>) =>
  /<p[^>]*role="status"[^>]*>([\s\S]*?)<\/p>/
    .exec(html(o))?.[1]
    .replace(/<[^>]*>/g, '')
    .trim();

// Walks the vnode tree, calling function components, to find the buttons.
type Node = VNode<{ onClick?: () => void; disabled?: boolean; children?: ComponentChildren }>;
const expand = (node: Node) => (node.type as (p: object) => ComponentChildren)(node.props);
const text = (node: ComponentChildren): string => {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node !== 'object') return String(node);
  if (Array.isArray(node)) return node.map(text).join('');
  const vnode = node as Node;
  return text(typeof vnode.type === 'function' ? expand(vnode) : vnode.props.children);
};
const buttons = (node: ComponentChildren): Node[] => {
  if (node == null || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(buttons);
  const vnode = node as Node;
  if (typeof vnode.type === 'function') return buttons(expand(vnode));
  return [...(vnode.type === 'button' ? [vnode] : []), ...buttons(vnode.props.children)];
};
// The options come first in DOM order (plan Unsettled: "Next follows the options").
const optionButtons = (o: Partial<Props>) => buttons(ChoiceCardView(props(o))).slice(0, 4);
const next = (o: Partial<Props>) =>
  buttons(ChoiceCardView(props(o))).find((b) => /Next/.test(text(b)));
const squash = (s: string) => s.replace(/\s+/g, '');

describe('ChoiceCardView', () => {
  // plan Step 2: the front as .flip-card__front; option buttons in a role="group" labelled by
  // the front; an empty status line; no Next, example or notes before a pick
  it('shows the front and four enabled options in a labelled group before a pick', () => {
    const page = html({});
    expect(page).toMatch(/class="flip-card__front"[^>]*>gato</);
    expect(page).toMatch(/role="group"[^>]*aria-label="gato"|aria-label="gato"[^>]*role="group"/);
    expect(page.match(/<button[^>]*type="button"/g)).toHaveLength(4);
    expect(optionButtons({}).map((b) => text(b).trim())).toEqual(OPTIONS);
    expect(optionButtons({}).some((b) => b.props.disabled)).toBe(false);
    expect(status({})).toBe('');
    expect(next({})).toBeUndefined();
    expect(shown({})).not.toMatch(/El gato duerme|masculine noun|Correct|Not quite/);
  });

  // plan Step 2: "before a pick each calls onPick(i)"
  it.each([0, 1, 3])('option %i calls onPick with its index', (i) => {
    const onPick = vi.fn();
    optionButtons({ onPick })[i].props.onClick?.();
    expect(onPick.mock.calls).toEqual([[i]]);
  });

  // plan Step 2: after a pick, ✓ + " (correct answer)" on the right option, ✗ + " (your answer)"
  // on a wrong pick; the status line; example and notes; every option disabled
  const RIGHT = 'cat ✓ (correct answer)';
  it.each([
    ['right', 1, 'Correct!', ['dog', RIGHT, 'owl', 'fox']],
    ['wrong', 3, 'Not quite — the answer is cat', ['dog', RIGHT, 'owl', 'fox ✗ (your answer)']],
  ] as const)(
    'after a %s pick shows feedback and disables the options',
    (_, picked, line, want) => {
      expect(optionButtons({ picked }).map((b) => squash(text(b)))).toEqual(want.map(squash));
      expect(optionButtons({ picked }).every((b) => b.props.disabled)).toBe(true);
      expect(status({ picked })).toBe(line);
      expect(shown({ picked })).toMatch(/El gato duerme\..*masculine noun/);
    },
  );

  // plan Step 2: "'Next' (calls onNext) appears only after a pick. No auto-advance."
  it('Next calls onNext after a pick, and does not pick', () => {
    const [onNext, onPick] = [vi.fn(), vi.fn()];
    next({ picked: 0, onNext, onPick })?.props.onClick?.();
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(onPick).not.toHaveBeenCalled();
  });
});
