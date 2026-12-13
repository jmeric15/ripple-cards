import { describe, expect, it, vi } from 'vitest';
import { readLastBackupAt } from './lastBackup';
import { saveBackup } from './saveBackup';

// Sources: plan.md step 3 (lines 54–80); plan item 12 (request.md:67) "shared mainly via
// navigator.share({files}), with a download as the fallback".
const NOW = Date.UTC(2026, 11, 13, 3);
const FILE = new File(['{}'], 'ripple-backup-2026-12-13.ripple.json', { type: 'application/json' });
const SHARE_ERROR = "Couldn't open the share sheet. Tap Save again."; // plan.md:62–63
const fakeStore = () => {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  };
};
type Share = (data: ShareData) => Promise<void>;
const setup = (canShare: boolean | undefined, share = vi.fn<Share>(async () => {})) => {
  const nav = canShare === undefined ? { share } : { share, canShare: vi.fn(() => canShare) };
  const deps = { nav: nav as never, download: vi.fn(), store: fakeStore() as never };
  const recorded = () => readLastBackupAt(deps.store);
  return { nav, share, deps, recorded };
};
const failing = (name: string) =>
  vi.fn<Share>(async () => Promise.reject(new DOMException('x', name)));

describe('saveBackup', () => {
  // plan.md:59–60 files only; plan.md:72 saved → recordBackup(now)
  it('shares the file alone and records the time', async () => {
    const { nav, share, deps, recorded } = setup(true);
    expect(await saveBackup(FILE, NOW, deps)).toEqual({ status: 'saved', how: 'shared' });
    expect('canShare' in nav && nav.canShare).toHaveBeenCalledWith({ files: [FILE] });
    expect(share).toHaveBeenCalledWith({ files: [FILE] });
    expect(deps.download).not.toHaveBeenCalled();
    expect(recorded()).toBe(NOW);
  });

  // plan.md:56–58, 75–76: share before any await (iOS transient activation)
  it('calls share synchronously', async () => {
    const { share, deps } = setup(true);
    const pending = saveBackup(FILE, NOW, deps);
    expect(share).toHaveBeenCalledTimes(1);
    await pending;
  });

  // plan.md:61 AbortError (sheet closed) → cancelled; plan.md:61–64, 77–78 any other share
  // error → the error line. Either way nothing is recorded and nothing downloads.
  it.each([
    ['AbortError', { status: 'cancelled' }],
    ['NotAllowedError', { status: 'error', message: SHARE_ERROR }],
    ['InvalidStateError', { status: 'error', message: SHARE_ERROR }],
  ])('reports a share %s without downloading', async (name, want) => {
    const { deps, recorded } = setup(true, failing(name));
    expect(await saveBackup(FILE, NOW, deps)).toEqual(want);
    expect(deps.download).not.toHaveBeenCalled();
    expect(recorded()).toBeUndefined();
  });

  // plan.md:68, 78–79 download only when canShare is missing or false; plan.md:64–67 share: false
  it.each([
    ['canShare is missing', undefined, {}],
    ['canShare is false', false, {}],
    ['the user chose Download instead', true, { share: false }],
  ])('downloads and records when %s', async (_, canShare, extra) => {
    const { share, deps, recorded } = setup(canShare);
    expect(await saveBackup(FILE, NOW, { ...deps, ...extra })).toEqual({
      status: 'saved',
      how: 'downloaded',
    });
    expect(deps.download).toHaveBeenCalledWith(FILE);
    expect(share).not.toHaveBeenCalled();
    expect(recorded()).toBe(NOW);
  });

  // plan.md:55–56 never throws; plan.md:79 download throws → error, nothing recorded
  it('reports a failed download as an error', async () => {
    const { deps, recorded } = setup(false);
    deps.download.mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(await saveBackup(FILE, NOW, deps)).toMatchObject({
      status: 'error',
      message: expect.any(String),
    });
    expect(recorded()).toBeUndefined();
  });
});
