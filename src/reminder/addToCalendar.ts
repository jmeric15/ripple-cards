import { shareFile, type SaveResult, type ShareDeps } from '../backup/shareFile';

export type CalendarResult = SaveResult | { status: 'noShare' };

const WORDS = { action: 'add the reminder', again: 'Try Add to Calendar again.' };

/**
 * Hands the reminder file to the share sheet, or in a browser tab without file sharing downloads
 * it. In the Home Screen app without file sharing it returns noShare instead of downloading: a
 * download there can leave the app stuck (WebKit bug 290847). Call it straight from the tap.
 */
export function addToCalendar(
  file: File,
  { installed, nav = navigator }: { installed: boolean; nav?: ShareDeps['nav'] },
): Promise<CalendarResult> {
  if (installed && !nav?.canShare?.({ files: [file] })) {
    return Promise.resolve({ status: 'noShare' });
  }
  return shareFile(file, WORDS, { nav });
}

/** Opens the file in this tab, where Safari shows its calendar preview with Add All. */
export function openCalendarFile(file: File, win: Pick<Window, 'location'> = window): void {
  // Not revoked: the page leaves, and revoking early could cancel the preview's read.
  win.location.assign(URL.createObjectURL(file));
}
