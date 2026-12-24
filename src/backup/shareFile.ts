import { describeError } from '../import/importActions';

export type SaveResult =
  | { status: 'saved'; how: 'shared' | 'downloaded' }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

/** How a failure is worded: what was being done ("save the backup") and how to retry. */
export interface ShareWords {
  action: string;
  again: string;
}

export interface ShareDeps {
  nav?: Pick<Navigator, 'share'> & Partial<Pick<Navigator, 'canShare'>>;
  download?: (file: File) => void;
  /** False when the user asked to download instead of sharing. */
  share?: boolean;
}

/**
 * Hands `file` to the share sheet where the browser can share it, else downloads it. Never throws.
 * Must be called straight from a tap: iOS only lets `share()` run while the tap's permission
 * lasts, so it is called before anything is awaited. A share error other than closing the sheet
 * doesn't fall back to a download: in an iOS Home Screen app a download can silently do nothing.
 */
export async function shareFile(
  file: File,
  words: ShareWords,
  { nav = navigator, download = downloadFile, share = true }: ShareDeps = {},
): Promise<SaveResult> {
  try {
    if (share && nav.canShare?.({ files: [file] })) {
      try {
        await nav.share({ files: [file] }); // files only: a title becomes a second item on iOS
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return { status: 'cancelled' };
        }
        return { status: 'error', message: `Couldn't open the share sheet. ${words.again}` };
      }
      return { status: 'saved', how: 'shared' };
    }
    download(file);
    return { status: 'saved', how: 'downloaded' };
  } catch (error) {
    return { status: 'error', message: describeError(words.action, error) };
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
