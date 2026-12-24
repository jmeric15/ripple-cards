import { afterEach, describe, expect, it, vi } from 'vitest';
import { readLastBackupAt } from './lastBackup';
import { shareFile } from './shareFile';

// Acceptance, plan step 3 (shareFile). request.md:57-58 "shared through the share sheet
// (`navigator.share` with a file, else download), using saveBackup's share path"; request.md:61 D5
// "`shareFile` pulled out of saveBackup so a deck export doesn't record a backup". The `words`
// argument's text is the plan's (Unsettled), so these words are this suite's.
const FILE = new File(['id,front,back\n'], 'Spanish.csv', { type: 'text/csv' });
const WORDS = { action: 'share the deck', again: 'Tap Share as CSV again.' };
type Share = (data: ShareData) => Promise<void>;
const fakeStore = () => {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  };
};
const setup = (canShare: boolean | undefined, share = vi.fn<Share>(async () => {})) => {
  const nav = canShare === undefined ? { share } : { share, canShare: vi.fn(() => canShare) };
  const store = fakeStore();
  vi.stubGlobal('localStorage', store);
  return { share, store, deps: { nav: nav as never, download: vi.fn() } };
};
const failing = (name: string) =>
  vi.fn<Share>(async () => Promise.reject(new DOMException('x', name)));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('shareFile (plan step 3)', () => {
  // request.md:57 "`navigator.share` with a file"; :61 no backup recorded
  it('shares the file through the share sheet without recording a backup', async () => {
    const { share, store, deps } = setup(true);
    expect(await shareFile(FILE, WORDS, deps)).toEqual({ status: 'saved', how: 'shared' });
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ files: [FILE] }));
    expect(deps.download).not.toHaveBeenCalled();
    expect(readLastBackupAt(store)).toBeUndefined();
  });

  // request.md:57 "else download"; :61 no backup recorded
  it.each([
    ['canShare is missing', undefined],
    ['canShare is false', false],
  ])('downloads when %s, without recording a backup', async (_, canShare) => {
    const { share, store, deps } = setup(canShare);
    expect(await shareFile(FILE, WORDS, deps)).toEqual({ status: 'saved', how: 'downloaded' });
    expect(deps.download).toHaveBeenCalledWith(FILE);
    expect(share).not.toHaveBeenCalled();
    expect(readLastBackupAt(store)).toBeUndefined();
  });

  // request.md:58 "using saveBackup's share path": closing the sheet is a cancel
  it('reports a closed share sheet as cancelled', async () => {
    const { deps } = setup(true, failing('AbortError'));
    expect(await shareFile(FILE, WORDS, deps)).toEqual({ status: 'cancelled' });
    expect(deps.download).not.toHaveBeenCalled();
  });

  // request.md:58 saveBackup's share path: another share error is an error, not a download
  it('reports another share error without downloading', async () => {
    const { deps } = setup(true, failing('NotAllowedError'));
    expect(await shareFile(FILE, WORDS, deps)).toMatchObject({
      status: 'error',
      message: expect.any(String),
    });
    expect(deps.download).not.toHaveBeenCalled();
  });
});
