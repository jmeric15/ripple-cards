import { describeError } from '../import/importActions';
import { recordBackup } from './lastBackup';

export type SaveResult =
  | { status: 'saved'; how: 'shared' | 'downloaded' }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

interface SaveDeps {
  nav?: Pick<Navigator, 'share'> & Partial<Pick<Navigator, 'canShare'>>;
  download?: (file: File) => void;
  store?: Pick<Storage, 'getItem' | 'setItem'>;
  /** False when the user asked to download instead of sharing. */
  share?: boolean;
}

/**
 * Saves `file` through the share sheet where the browser can share it, else as a download, and
 * records the time when saved. Never throws. Must be called straight from a tap: iOS only lets
 * `share()` run while the tap's permission lasts, so it is called before anything is awaited.
 * A share error other than closing the sheet doesn't fall back to a download: in an iOS Home
 * Screen app a download can silently do nothing, and the reminder would then go quiet.
 */
export async function saveBackup(
  file: File,
  now: number,
  { nav = navigator, download = downloadFile, store, share = true }: SaveDeps = {},
): Promise<SaveResult> {
  try {
    if (share && nav.canShare?.({ files: [file] })) {
      try {
        await nav.share({ files: [file] }); // files only: a title becomes a second item on iOS
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return { status: 'cancelled' };
        }
        return { status: 'error', message: "Couldn't open the share sheet. Tap Save again." };
      }
      recordBackup(now, store);
      return { status: 'saved', how: 'shared' };
    }
    download(file);
    recordBackup(now, store);
    return { status: 'saved', how: 'downloaded' };
  } catch (error) {
    return { status: 'error', message: describeError('save the backup', error) };
  }
}

const REVOKE_AFTER_MS = 10_000;

/** Downloads `file` through a temporary link. */
function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = Object.assign(document.createElement('a'), { href: url, download: file.name });
  link.click();
  // Revoking at once can cancel the download in Safari and Firefox.
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}
