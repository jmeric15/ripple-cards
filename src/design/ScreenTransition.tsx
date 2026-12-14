import type { ComponentChildren, RefObject } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { useFocusOnChange } from './focus';
import { nextScreens, withoutLeaving, type Screens } from './screenLayers';
import { motion } from './tokens';

const SCREEN_TARGET = '[data-focus="screen"]';
// The slide's length, from the one motion token, so the old screen goes as its animation ends.
const EXIT_MS = parseInt(motion.base, 10);

interface ScreenLayersProps {
  screens: Screens;
  /** False on the first render: the launch shows its screen still. */
  animate: boolean;
  currentRef?: RefObject<HTMLDivElement | null>;
}

/**
 * The current screen, then (during a change) the leaving one on top of it. The leaving screen is
 * inert and hidden from VoiceOver; it comes second so ids and labels resolve to the live screen.
 */
export function ScreenLayers({ screens, animate, currentRef }: ScreenLayersProps) {
  const { leaving } = screens;
  const enter = animate && leaving ? ` screen-in--${leaving.direction}` : '';
  return (
    <div class="screens">
      <div key={`${screens.key}#${screens.visit}`} ref={currentRef} class={`screen${enter}`}>
        {screens.node}
      </div>
      {leaving && (
        <div
          key={`${leaving.key}#${screens.visit - 1}`}
          class={`screen screen-out--${leaving.direction}`}
          inert
          aria-hidden="true"
        >
          {leaving.node}
        </div>
      )}
    </div>
  );
}

interface ScreenTransitionProps {
  /** A new key slides the new screen in and the old one out. */
  screenKey: string;
  /** How deep the screen sits (Today 0): deeper slides forward, shallower back. */
  depth: number;
  children: ComponentChildren;
}

/**
 * Slides between screens (still under Reduce Motion) and moves focus to the new screen's
 * `data-focus="screen"` heading. Keys keep the leaving screen's components alive, never
 * remounted, until a timer removes it: animationend never fires under Reduce Motion.
 */
export function ScreenTransition({ screenKey, depth, children }: ScreenTransitionProps) {
  const root = useRef<HTMLDivElement>(null);
  const last = useRef<Screens | undefined>(undefined);
  const [, rerender] = useState(0);
  // During render, not in an effect: the new screen must never mount in the old key's wrapper.
  const animate = last.current !== undefined;
  const screens = nextScreens(last.current, screenKey, children, depth);
  last.current = screens;
  useFocusOnChange(root, screenKey, SCREEN_TARGET);
  const leavingVisit = screens.leaving ? screens.visit : undefined;
  useEffect(() => {
    if (leavingVisit === undefined) return;
    const timer = setTimeout(() => {
      if (last.current) last.current = withoutLeaving(last.current);
      rerender((n) => n + 1);
    }, EXIT_MS);
    return () => clearTimeout(timer);
  }, [leavingVisit]);
  return <ScreenLayers screens={screens} animate={animate} currentRef={root} />;
}
