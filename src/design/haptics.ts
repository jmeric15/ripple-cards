/** Buzz, pause, buzz, in milliseconds. */
export const CELEBRATE_PATTERN = [30, 60, 30];

/**
 * A short buzz for the day-complete celebration, where the browser can vibrate (Chrome on
 * Android; iPhone Safari has no vibrate) and Reduce Motion is off. Returns whether it buzzed.
 */
export function celebrateHaptic(
  nav: Pick<Navigator, 'vibrate'> | undefined,
  reduceMotion: boolean,
): boolean {
  if (reduceMotion || !nav?.vibrate) return false;
  nav.vibrate(CELEBRATE_PATTERN);
  return true;
}
