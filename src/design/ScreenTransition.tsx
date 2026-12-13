import type { ComponentChildren } from 'preact';
import { useRef } from 'preact/hooks';
import { useFocusOnChange } from './focus';

const SCREEN_TARGET = '[data-focus="screen"]';

interface ScreenTransitionProps {
  /** Changing the key remounts the wrapper, which replays the enter animation. */
  screenKey: string;
  children: ComponentChildren;
}

/**
 * Plays the screen-enter animation each time the screen changes (none with Reduce Motion) and
 * moves focus to the new screen's `data-focus="screen"` heading.
 */
export function ScreenTransition({ screenKey, children }: ScreenTransitionProps) {
  const root = useRef<HTMLDivElement>(null);
  useFocusOnChange(root, screenKey, SCREEN_TARGET);
  return (
    <div key={screenKey} ref={root} class="screen-enter">
      {children}
    </div>
  );
}
