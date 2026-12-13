import type { TargetedEvent } from 'preact';
import { plural } from '../import/ImportScreen';
import { NotInstalled } from '../pwa/NotInstalled';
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
  /** Restoring in a Safari tab would change Safari's storage, not the Home Screen app's. */
  installed: boolean;
  /** What this phone holds now, for the confirm card; undefined until read. */
  snapshot: Backup | undefined;
  restore: RestoreState;
  onPickBackup: (file: File) => void;
  onReplace: () => void;
  /** Back to the picker, from the confirm card or after a failure. */
  onCancelRestore: () => void;
}

/** A date as the Backup screen shows it, e.g. "12 Dec 2026". */
export const formatDay = (at: number) =>
  new Date(at).toLocaleDateString('en-GB', { dateStyle: 'medium' });

const contents = ({ cards, days }: Backup) =>
  `${plural(cards.length, 'card')}, ${plural(days.length, 'day')} of history`;

/** Restore from a backup file: pick, check, confirm, replace. */
export function RestoreSection(props: RestoreSectionProps) {
  const { installed, restore, onCancelRestore } = props;
  if (!installed) return <NotInstalled what="a backup restored here" verb="restore" />;
  switch (restore.status) {
    case 'idle':
      return <Picker onPick={props.onPickBackup} />;
    case 'invalid':
      return (
        <>
          <p class="card" role="alert">
            {restore.message}
          </p>
          <Picker onPick={props.onPickBackup} label="Choose another file" />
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
    case 'failed':
      return (
        <>
          <p class="card" role="alert">
            {restore.message}
          </p>
          <button type="button" class="btn btn--secondary" onClick={onCancelRestore}>
            Choose another file
          </button>
        </>
      );
  }
}

function Picker({
  onPick,
  label = 'Restore from a backup',
}: {
  onPick: (file: File) => void;
  label?: string;
}) {
  const pick = (event: TargetedEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = ''; // so picking the same file again fires `change` again
    if (file) onPick(file);
  };
  return (
    <label class="btn btn--secondary">
      {label}
      <input type="file" accept=".json,application/json" class="visually-hidden" onChange={pick} />
    </label>
  );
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
