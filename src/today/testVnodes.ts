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

/** `node`'s text without its aria-hidden parts: what VoiceOver reads (visually-hidden words kept). */
export const spoken = (node: ComponentChildren): string => {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node !== 'object') return String(node);
  if (Array.isArray(node)) return node.map(spoken).join('');
  const vnode = node as ButtonNode;
  if (typeof vnode.type === 'function') return spoken(expand(vnode));
  const hidden = (vnode.props as { 'aria-hidden'?: string | boolean })['aria-hidden'];
  return hidden === 'true' || hidden === true ? '' : spoken(vnode.props.children);
};

export const buttons = (node: ComponentChildren): ButtonNode[] => {
  if (node == null || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(buttons);
  const vnode = node as ButtonNode;
  if (typeof vnode.type === 'function') return buttons(expand(vnode));
  return [...(vnode.type === 'button' ? [vnode] : []), ...buttons(vnode.props.children)];
};

/** The first Icon's name among `node`'s children, at any depth (a tile's sits in its colour square). */
export const iconOf = (node: ComponentChildren): string | undefined => {
  for (const c of [node].flat(Infinity as 1) as ComponentChildren[]) {
    if (typeof c !== 'object' || c === null || !('props' in c)) continue;
    const v = c as VNode<{ name?: string; children?: ComponentChildren }>;
    const found = v.props.name ?? iconOf(v.props.children);
    if (found) return found;
  }
  return undefined;
};

export type ElementNode = VNode<Record<string, unknown> & { children?: ComponentChildren }>;

/** Every host element in the tree, in document order (function components and fragments expanded). */
export const elements = (node: ComponentChildren): ElementNode[] => {
  if (node == null || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(elements);
  const vnode = node as ElementNode;
  if (typeof vnode.type === 'function') {
    return elements((vnode.type as (p: object) => ComponentChildren)(vnode.props));
  }
  return [...(typeof vnode.type === 'string' ? [vnode] : []), ...elements(vnode.props.children)];
};

export const classes = (el: ElementNode) =>
  String(el.props.class ?? el.props.className ?? '').split(/\s+/);

export const byClass = (root: ComponentChildren, name: string) =>
  elements(root).filter((el) => classes(el).includes(name));

export const inside = (ancestor: ElementNode, el: ElementNode) =>
  elements(ancestor.props.children).includes(el);
