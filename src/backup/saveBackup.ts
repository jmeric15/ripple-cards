import { describeError } from '../import/importActions';
import type { KeyValueStore } from '../storage/keyValue';
import { recordBackup } from './lastBackup';
import { shareFile, type SaveResult, type ShareDeps } from './shareFile';

export type { SaveResult } from './shareFile';

const BACKUP_WORDS = { action: 'save the backup', again: 'Tap Save again.' };

/**
 * Saves `file` through the share sheet or as a download (see shareFile), and records the time
 * when saved, so the backup reminder goes quiet only after a real save. Never throws.
 */
export async function saveBackup(
  file: File,
  now: number,
  { store, ...deps }: ShareDeps & { store?: KeyValueStore } = {},
): Promise<SaveResult> {
  const saved = await shareFile(file, BACKUP_WORDS, deps);
  if (saved.status !== 'saved') return saved;
  try {
    recordBackup(now, store);
    return saved;
  } catch (error) {
    return { status: 'error', message: describeError(BACKUP_WORDS.action, error) };
  }
}
