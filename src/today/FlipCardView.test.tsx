import type { ComponentChildren, VNode } from 'preact';
import { renderToString } from 'preact-render-to-string';
import { describe, expect, it, vi } from 'vitest';
import type { StoredCard } from '../storage/db';
import { FlipCardView } from './FlipCardView';

// Sources: plan.md Step 4 (what shows before/after reveal, button labels, label → outcome).
const BASE = { key: 'k', tags: [], archived: false, createdAt: 1 };
const BARE: StoredCard = { ...BASE, front: 'gato', back: 'cat' };
const CARD: StoredCard = { ...BARE, example: 'El gato duerme.', notes: 'masculine noun' };
type Props = Parameters<typeof FlipCardView>[0];
const props = (overrides: Partial<Props>): Props => ({
  card: CARD,
  revealed: false,
  onReveal: () => {},
  onAnswer: () => {},
  ...overrides,
});
const shown = (overrides: Partial<Props>) =>
  renderToString(<FlipCardView {...props(overrides)} />)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#39;|&rsquo;|’/g, "'");

type Node = VNode<{ onClick?: () => void; children?: ComponentChildren }>;
const expand = (node: Node) => (node.type as (p: object) => ComponentChildren)(node.props);
const text = (node: ComponentChildren): string => {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node !== 'object') return String(node);
  if (Array.isArray(node)) return node.map(text).join('');
  const vnode = node as Node;
  return text(typeof vnode.type === 'function' ? expand(vnode) : vnode.props.children);
};
// Every <button> in the vnode tree (function components are called to expand them).
const buttons = (node: ComponentChildren): Node[] => {
  if (node == null || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(buttons);
  const vnode = node as Node;
  if (typeof vnode.type === 'function') return buttons(expand(vnode));
  return [...(vnode.type === 'button' ? [vnode] : []), ...buttons(vnode.props.children)];
};
const click = (overrides: Partial<Props>, label: RegExp) => {
  const button = buttons(FlipCardView(props(overrides))).find((b) => label.test(text(b)));
  if (!button) throw new Error(`no button labelled ${label}`);
  button.props.onClick?.();
};
const GRADES = ['Knew it', "Didn't know"];
const BACK = ['cat', 'El gato duerme.', 'masculine noun', ...GRADES];

describe('FlipCardView', () => {
  // plan Step 4: "the front and 'Show answer'"; the answer buttons only once revealed. M2 PR 11:
  // the back is rendered before reveal, turned away (flip-faces.test.tsx checks it's hidden).
  it('shows the front and Show answer before reveal, and no answer buttons', () => {
    const html = shown({ revealed: false });
    expect([html.includes('gato'), html.includes('Show answer')]).toEqual([true, true]);
    expect(GRADES.filter((s) => html.includes(s))).toEqual([]);
  });

  // plan Step 4: "once revealed, the back plus example and notes (when present) and two buttons"
  it('shows the back, example, notes and both answer buttons once revealed', () => {
    const html = shown({ revealed: true });
    expect(BACK.filter((s) => !html.includes(s))).toEqual([]);
  });

  // plan Step 4: example and notes only "when present"
  it('renders a card without example or notes, with no placeholder', () => {
    const html = shown({ card: BARE, revealed: true });
    expect(html).toContain('cat');
    expect(html).not.toMatch(/undefined|null/);
  });

  // plan Step 4: "'Didn't know' → onAnswer('wrong') and 'Knew it' → onAnswer('right')"
  it.each([
    [/Didn.t know/, 'wrong'],
    [/Knew it/, 'right'],
  ])('%s answers %s', (label, outcome) => {
    const onAnswer = vi.fn();
    click({ revealed: true, onAnswer }, label);
    expect(onAnswer.mock.calls).toEqual([[outcome]]);
  });

  // plan Step 4: "Show answer" reveals; it doesn't answer
  it('Show answer calls onReveal', () => {
    const [onReveal, onAnswer] = [vi.fn(), vi.fn()];
    click({ onReveal, onAnswer }, /Show answer/);
    expect([onReveal.mock.calls.length, onAnswer.mock.calls.length]).toEqual([1, 0]);
  });
});
