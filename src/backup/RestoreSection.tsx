import { plural } from '../import/ImportScreen';
import { FilePicker } from '../design/FilePicker';
import type { Backup, ParsedBackup } from './format';

export type RestoreState =
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'invalid'; message: string }
  | { status: 'confirm'; backup: Backup; droppedPictures?: number }
  | { status: 'restoring'; backup: Backup; droppedPictures?: number }
  | { status: 'restored'; cards: number; pictures: number }
  | { status: 'failed'; message: string };

export interface RestoreSectionProps {
  /** False in a browser tab, whose storage is separate from the installed app's: shows a note. */
  installed: boolean;
  /** What this phone holds now, for the confirm card; undefined until read. */
  snapshot: BackupCounts | undefined;
  restore: RestoreState;
  onPickBackup: (file: File) => void;
  onReplace: () => void;
  onCancelRestore: () => void;
}

export const formatDay = (at: number) =>
  new Date(at).toLocaleDateString('en-GB', { dateStyle: 'medium' });

/** What a backup or this device holds, as Restore counts it. */
export interface BackupCounts {
  cards: number;
  days: number;
  pictures: number;
}

export const countsOf = ({ cards, days, pictures = [] }: Backup): BackupCounts => ({
  cards: cards.length,
  days: days.length,
  pictures: pictures.length,
});

/** The state once a picked file is checked: confirm what it holds, or say why it can't be used. */
export const checkedState = (parsed: ParsedBackup): RestoreState =>
  parsed.ok
    ? { status: 'confirm', backup: parsed.backup, droppedPictures: parsed.droppedPictures }
    : { status: 'invalid', message: parsed.message };

/** The state once `backup` is restored: what it wrote. */
export function restoredState(backup: Backup): RestoreState {
  const { cards, pictures } = countsOf(backup);
  return { status: 'restored', cards, pictures };
}

// Pictures are named only when there are some, so older backups read as they always have.
const andPictures = (pictures: number, joiner: string) =>
  pictures > 0 ? `${joiner}${plural(pictures, 'picture')}` : '';

const contents = ({ cards, days, pictures }: BackupCounts) =>
  `${plural(cards, 'card')}, ${plural(days, 'day')} of history${andPictures(pictures, ', ')}`;

/** Restore from a backup file: pick, check, confirm, replace. */
export function RestoreSection(props: RestoreSectionProps) {
  const { installed, restore, onCancelRestore } = props;
  const picker = (label: string) => (
    <FilePicker
      label={label}
      accept=".json,application/json"
      onPick={props.onPickBackup}
      secondary
      block
      inBrowserTab={!installed}
    />
  );
  switch (restore.status) {
    case 'idle':
      return picker('Restore from a backup');
    case 'invalid':
    case 'failed':
      return (
        <>
          <p class="inline-alert" role="alert">
            {restore.message}
          </p>
          {restore.status === 'invalid' ? (
            picker('Choose another file')
          ) : (
            <button type="button" class="btn btn--secondary btn--block" onClick={onCancelRestore}>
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
      return (
        <Confirm
          {...props}
          backup={restore.backup}
          droppedPictures={restore.droppedPictures ?? 0}
          busy={restore.status === 'restoring'}
        />
      );
    case 'restored':
      return (
        <p role="status">
          {`Restored ${plural(restore.cards, 'card')}${andPictures(restore.pictures, ' and ')}`}
        </p>
      );
  }
}

interface ConfirmProps extends RestoreSectionProps {
  backup: Backup;
  droppedPictures: number;
  busy: boolean;
}

function Confirm(props: ConfirmProps) {
  const { snapshot, backup, droppedPictures, busy, onReplace, onCancelRestore } = props;
  const leftOut = backup.picturesLeftOut ?? 0;
  return (
    <>
      <p>{`Backup from ${formatDay(backup.exportedAt)}: ${contents(countsOf(backup))}.`}</p>
      {droppedPictures > 0 && (
        <p>{`${plural(droppedPictures, 'picture')} in this backup can't be used and will be left out.`}</p>
      )}
      {leftOut > 0 && (
        <p>{`This backup was saved without its ${plural(leftOut, 'picture')}, so restoring leaves none.`}</p>
      )}
      {snapshot && <p>{`This device has ${contents(snapshot)}.`}</p>}
      <p>Restoring replaces them; save a backup first if you might want them.</p>
      <button type="button" class="btn btn--danger btn--block" disabled={busy} onClick={onReplace}>
        Replace everything
      </button>
      <button
        type="button"
        class="btn btn--ghost btn--block"
        disabled={busy}
        onClick={onCancelRestore}
      >
        Cancel
      </button>
      {busy && <p role="status">Restoring…</p>}
    </>
  );
}
