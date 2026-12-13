import type { ComponentChildren, VNode } from 'preact';

// Test helpers: walk a vnode tree, calling function components, to read text and find buttons,
// since UI tests render to strings (no DOM) and click by calling a button's onClick.
export type ButtonNode = VNode<{
  onClick?: () => void;
  disabled?: boolean;
  children?: ComponentChildren;
}>;

const expand = (node: ButtonNode) => (node.type as (p: object) => ComponentChildren)(node.props);

export const text = (node: ComponentChildren): string => {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node !== 'object') return String(node);
  if (Array.isArray(node)) return node.map(text).join('');
  const vnode = node as ButtonNode;
  return text(typeof vnode.type === 'function' ? expand(vnode) : vnode.props.children);
};

export const buttons = (node: ComponentChildren): ButtonNode[] => {
  if (node == null || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(buttons);
  const vnode = node as ButtonNode;
  if (typeof vnode.type === 'function') return buttons(expand(vnode));
  return [...(vnode.type === 'button' ? [vnode] : []), ...buttons(vnode.props.children)];
};
