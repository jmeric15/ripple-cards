import { plural } from '../import/ImportScreen';
import { FilePicker } from '../design/FilePicker';
import { BrowserTabNote } from '../pwa/BrowserTabNote';
import type { Backup } from './format';

export type RestoreState =
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'invalid'; message: string }
  | { status: 'confirm'; backup: Backup }
  | { status: 'restoring'; backup: Backup }
  | { status: 'restored'; count: number }
  | { status: 'failed'; message: string };

export interface RestoreSectionProps {
  /** False in a browser tab, whose storage is separate from the installed app's: shows a note. */
  installed: boolean;
  /** What this phone holds now, for the confirm card; undefined until read. */
  snapshot: Backup | undefined;
  restore: RestoreState;
  onPickBackup: (file: File) => void;
  onReplace: () => void;
  onCancelRestore: () => void;
}

export const formatDay = (at: number) =>
  new Date(at).toLocaleDateString('en-GB', { dateStyle: 'medium' });

const contents = ({ cards, days }: Backup) =>
  `${plural(cards.length, 'card')}, ${plural(days.length, 'day')} of history`;

/** Restore from a backup file: pick, check, confirm, replace. */
export function RestoreSection(props: RestoreSectionProps) {
  const { installed, restore, onCancelRestore } = props;
  const picker = (label: string) => (
    <>
      {!installed && <BrowserTabNote />}
      <FilePicker
        label={label}
        accept=".json,application/json"
        onPick={props.onPickBackup}
        secondary
      />
    </>
  );
  switch (restore.status) {
    case 'idle':
      return picker('Restore from a backup');
    case 'invalid':
    case 'failed':
      return (
        <>
          <p class="card" role="alert">
            {restore.message}
          </p>
          {restore.status === 'invalid' ? (
            picker('Choose another file')
          ) : (
            <button type="button" class="btn btn--secondary" onClick={onCancelRestore}>
              Choose another file
            </button>
          )}
        </>
      );
    case 'checking':
      return (
        <p class="muted" role="status">
          Checking the file…
        </p>
      );
    case 'confirm':
    case 'restoring':
      return <Confirm {...props} backup={restore.backup} busy={restore.status === 'restoring'} />;
    case 'restored':
      return <p role="status">Restored {plural(restore.count, 'card')}</p>;
  }
}

function Confirm({
  snapshot,
  backup,
  busy,
  onReplace,
  onCancelRestore,
}: RestoreSectionProps & { backup: Backup; busy: boolean }) {
  return (
    <div class="card">
      <p>{`Backup from ${formatDay(backup.exportedAt)}: ${contents(backup)}.`}</p>
      {snapshot && <p>{`This phone has ${contents(snapshot)}.`}</p>}
      <p>Restoring replaces them; save a backup first if you might want them.</p>
      <button type="button" class="btn" disabled={busy} onClick={onReplace}>
        Replace everything
      </button>
      <button type="button" class="btn btn--ghost" disabled={busy} onClick={onCancelRestore}>
        Cancel
      </button>
      {busy && <p role="status">Restoring…</p>}
    </div>
  );
}
