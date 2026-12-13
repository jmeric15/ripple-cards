import type { RefObject } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

/** Focus moves only when the key changes after the first render, never on load or a reload. */
export function focusDue(previous: string | undefined, key: string): boolean {
  return previous !== undefined && previous !== key;
}

/**
 * Focuses the first element under `root` matching `selector` each time `key` changes, so a
 * screen reader or keyboard user lands on the new content instead of the page body.
 */
export function useFocusOnChange(
  root: RefObject<HTMLElement | null>,
  key: string,
  selector: string,
) {
  const previous = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (focusDue(previous.current, key)) {
      root.current?.querySelector<HTMLElement>(selector)?.focus();
    }
    previous.current = key;
  }, [root, key, selector]);
}
