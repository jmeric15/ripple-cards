import type { ComponentChildren } from 'preact';

interface ScreenTransitionProps {
  /** Changing the key remounts the wrapper, which replays the enter animation. */
  screenKey: string;
  children: ComponentChildren;
}

/** Plays the screen-enter animation each time the screen changes (none with Reduce Motion). */
export function ScreenTransition({ screenKey, children }: ScreenTransitionProps) {
  return (
    <div key={screenKey} class="screen-enter">
      {children}
    </div>
  );
}
