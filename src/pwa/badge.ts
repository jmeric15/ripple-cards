import { isInstalledApp } from './isInstalledApp';

/** Where the icon count can work: the Home Screen app, a browser tab (it can't), or nowhere. */
export type BadgeSupport = 'app' | 'tab' | 'none';

/** What iPhone would say if Ripple asked to show a number now. */
export type Permission = 'ask' | 'granted' | 'denied';

/** The part of a window the permission calls read (`Window` doesn't declare Notification). */
type NotifyingWindow = {
  Notification?: Pick<typeof Notification, 'permission' | 'requestPermission'>;
};

/**
 * The icon count's support here. A tab is checked first: a Safari tab may lack the API but its
 * row still says where the count works. Installed without the API is iOS before 16.4.
 */
export function badgeSupport(win: Window | undefined = globalThis.window): BadgeSupport {
  if (!win) return 'none';
  if (!isInstalledApp(win)) return 'tab';
  return typeof win.navigator.setAppBadge === 'function' ? 'app' : 'none';
}

/**
 * Shows `count` on the app icon, or clears it for anything but a whole number above 0 (a bare
 * setAppBadge() shows nothing on iPhone). A missing or refusing API does nothing. Never throws.
 */
export function showCount(count: number, nav: Navigator = globalThis.navigator): void {
  const show = Number.isInteger(count) && count > 0;
  try {
    const shown = show ? nav.setAppBadge?.(count) : nav.clearAppBadge?.();
    void shown?.catch(() => {});
  } catch {
    // The API refused at once (a Safari tab, a revoked permission): the icon stays as it was.
  }
}

/** iPhone's notification permission as the switch needs it; no Notification (Chrome on a Mac
 * shows a badge without one) reads as granted. */
export function permissionNow(win: NotifyingWindow | undefined = globalThis.window): Permission {
  const permission = win?.Notification?.permission ?? 'granted';
  return permission === 'default' ? 'ask' : permission;
}

/**
 * Asks iPhone to allow notifications, which is what lets the icon show a number. Call it inside
 * the tap: iOS ignores a request made after an await. A dismissed prompt or a throw reads as denied.
 */
export async function askToShow(
  win: NotifyingWindow = globalThis.window,
): Promise<'granted' | 'denied'> {
  try {
    const answer = await win.Notification?.requestPermission();
    return answer === 'granted' ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}
