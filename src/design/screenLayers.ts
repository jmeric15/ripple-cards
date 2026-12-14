import type { ComponentChildren } from 'preact';

export type Direction = 'forward' | 'back';

/** The screen on show and, during a change, the one sliding away (frozen as it was last shown). */
export type Screens = {
  key: string;
  node: ComponentChildren;
  depth: number;
  /** Counts screen changes, so a screen returned to mid-slide mounts fresh rather than reusing
      its leaving copy. The leaving screen is always the previous visit. */
  visit: number;
  leaving?: { key: string; node: ComponentChildren; direction: Direction };
};

/**
 * The screens to render for `key`. A new key keeps the previous screen as the leaving one,
 * replacing any earlier leaving screen; deeper (or equal) depth slides forward, shallower back.
 */
export function nextScreens(
  prev: Screens | undefined,
  key: string,
  node: ComponentChildren,
  depth: number,
): Screens {
  if (!prev) return { key, node, depth, visit: 0 };
  if (prev.key === key) return { ...prev, node, depth };
  const direction: Direction = depth >= prev.depth ? 'forward' : 'back';
  return {
    key,
    node,
    depth,
    visit: prev.visit + 1,
    leaving: { key: prev.key, node: prev.node, direction },
  };
}

/** The same screens once the leaving one has gone. */
export function withoutLeaving({ key, node, depth, visit }: Screens): Screens {
  return { key, node, depth, visit };
}
