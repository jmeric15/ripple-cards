import { DAY_MS } from '../schedule/day';
import { readKey, writeKey, type KeyValueStore } from '../storage/keyValue';
import { isInstalledApp } from './isInstalledApp';

/** Days that Today's "Not now" hides the Add to Home Screen coach. */
export const COACH_HIDE_DAYS = 7;

// A fact about this phone, like the backup prompt's: in localStorage, outside the backup file.
const HIDDEN_UNTIL = 'ripple.installCoach.hiddenUntil';

/** iPhone, iPad or iPod: iPadOS reports a Mac, told apart from one by its touch points. */
export function onAppleTouchDevice(nav: Navigator): boolean {
  const ua = nav.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && nav.maxTouchPoints > 1);
}

/**
 * Whether Today shows the coach: in a browser tab on an iPhone or iPad, not in the Home Screen app,
 * and not hidden by Not now. Unset, unreadable or garbled storage shows it, so it's never hidden
 * for good. False with no window.
 */
export function coachShown(win: Window | undefined, now: number, store?: KeyValueStore): boolean {
  if (!win || !onAppleTouchDevice(win.navigator) || isInstalledApp(win)) return false;
  return !(Number(readKey(HIDDEN_UNTIL, store)) > now);
}

/** Not now: hides the coach for COACH_HIDE_DAYS. A refused write only loses the hiding. */
export function hideCoach(now: number, store?: KeyValueStore): void {
  writeKey(HIDDEN_UNTIL, String(now + COACH_HIDE_DAYS * DAY_MS), store);
}
