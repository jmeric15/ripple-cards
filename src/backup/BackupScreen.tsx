import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../design/Icon';
import { describeError } from '../import/importActions';
import { plural } from '../import/ImportScreen';
import { isInstalledApp } from '../pwa/isInstalledApp';
import { applyRestore, readBackup, readBackupFile } from './backupActions';
import { chooseSave, MAX_BACKUP_BYTES, type SaveChoice } from './format';
import { readLastBackupAt } from './lastBackup';
import {
  checkedState,
  countsOf,
  formatDay,
  RestoreSection,
  restoredState,
  type BackupCounts,
  type RestoreSectionProps,
  type RestoreState,
} from './RestoreSection';
import { saveBackup, type SaveResult } from './saveBackup';

interface BackupViewProps extends RestoreSectionProps {
  /** What Save offers, worked out when the screen opens; undefined until then. */
  save: SaveChoice | undefined;
  lastBackupAt: number | undefined;
  saving: boolean;
  result: SaveResult | undefined;
  onSave: () => void;
  onDownload: () => void;
  onBack: () => void;
}

const RESULT_LINES = { shared: 'Backup saved', downloaded: 'Backup file created' } as const;
const OVER_LIMIT = `over the ${MAX_BACKUP_BYTES / 1_000_000} MB a backup can hold`;

// Decimal and rounded up, so a file over the limit never reads as "50.0 MB".
function sizeText(bytes: number): string {
  const kb = Math.ceil(bytes / 1_000);
  return kb < 1_000 ? `${kb} KB` : `${(Math.ceil(bytes / 100_000) / 10).toFixed(1)} MB`;
}

interface SaveChoiceProps {
  save: SaveChoice;
  saving: boolean;
  onSave: () => void;
}

/** The Save card's size line and button, or why nothing can be saved. */
function SaveChoiceView({ save, saving, onSave }: SaveChoiceProps) {
  const button = (label: string) => (
    <button type="button" class="btn btn--block" disabled={saving} onClick={onSave}>
      {label}
    </button>
  );
  switch (save.kind) {
    case 'whole': {
      const size = sizeText(save.file.size);
      return (
        <>
          <p class="muted">
            {save.pictures ? `${size} · ${plural(save.pictures, 'picture')}` : size}
          </p>
          {button('Save a backup')}
        </>
      );
    }
    case 'withoutPictures':
      return (
        <>
          <p>{`With its ${plural(save.pictures, 'picture')} this backup would be ${sizeText(save.wholeBytes)}, ${OVER_LIMIT}.`}</p>
          <p class="muted">{`Without pictures: ${sizeText(save.file.size)}`}</p>
          {button('Save without pictures')}
          <p class="muted">
            Your words, progress and history are saved; restoring this file leaves no pictures.
          </p>
        </>
      );
    case 'tooBig':
      return (
        <p class="inline-alert" role="alert">
          {`Your backup would be ${sizeText(save.bytes)}, ${OVER_LIMIT}, so it can't be saved.`}
        </p>
      );
  }
}

/** The Backup screen for a given state; `BackupScreen` supplies it. */
export function BackupView(props: BackupViewProps) {
  const { save, lastBackupAt, saving, result } = props;
  const failed = result?.status === 'error' ? result.message : undefined;
  const file = save && 'file' in save ? save.file : undefined;
  // Also after a closed share sheet: desktop share menus may offer nowhere to save a file.
  const offerDownload = file && (failed || result?.status === 'cancelled');
  return (
    <section class="backup" aria-labelledby="backup-title">
      <h2 id="backup-title" class="screen-title" data-focus="screen" tabIndex={-1}>
        Backup
      </h2>
      <section class="card backup-card">
        <h3>Save a backup</h3>
        <p class="muted">
          {lastBackupAt === undefined ? 'No backup yet' : `Last backup: ${formatDay(lastBackupAt)}`}
        </p>
        {save ? (
          <SaveChoiceView save={save} saving={saving} onSave={props.onSave} />
        ) : (
          !failed && (
            <p class="muted" role="status">
              Preparing…
            </p>
          )
        )}
        <p role="status">{result?.status === 'saved' && RESULT_LINES[result.how]}</p>
        {failed && (
          <p class="inline-alert" role="alert">
            {failed}
          </p>
        )}
        {offerDownload && (
          <button type="button" class="btn btn--secondary btn--block" onClick={props.onDownload}>
            Download instead
          </button>
        )}
      </section>
      <section class="card backup-card">
        <h3>Restore</h3>
        <RestoreSection {...props} />
      </section>
      {/* Disabled mid-restore: Today's reload could read the old data and a round write it back. */}
      <button
        type="button"
        class="btn btn--ghost btn--block"
        disabled={props.restore.status === 'restoring'}
        onClick={props.onBack}
      >
        <Icon name="arrow-left" />
        Back
      </button>
    </section>
  );
}

// Builds the Save choice's file on open, so a tap can share it before anything is awaited, and
// again after a restore (`restores`), so Save never shares the data the restore replaced.
export function BackupScreen({ onBack }: { onBack: () => void }) {
  // Counts only: the read backup, every picture's bytes included, is freed once the file is built.
  const [snapshot, setSnapshot] = useState<BackupCounts>();
  const [save, setSave] = useState<SaveChoice>();
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<SaveResult>();
  const [restore, setRestore] = useState<RestoreState>({ status: 'idle' });
  const [restores, setRestores] = useState(0);
  useEffect(() => {
    let current = true;
    const now = Date.now();
    setSnapshot(undefined);
    setSave(undefined);
    readBackup(now).then(
      (backup) => {
        if (!current) return;
        setSnapshot(countsOf(backup));
        setSave(chooseSave(backup, now));
      },
      (error: unknown) =>
        current && setResult({ status: 'error', message: describeError('read your data', error) }),
    );
    return () => {
      current = false;
    };
  }, [restores]);
  const saveFile = (share: boolean) => {
    if (!save || !('file' in save)) return;
    setSaving(true);
    void saveBackup(save.file, Date.now(), { share }).then((saved) => {
      setResult(saved);
      setSaving(false);
    });
  };
  // The picker only shows while idle or invalid, so no second check can start before this ends.
  const pickBackup = (picked: File) => {
    setRestore({ status: 'checking' });
    void readBackupFile(picked).then((parsed) => setRestore(checkedState(parsed)));
  };
  const replace = () => {
    // Preact re-renders between taps, so a second tap meets 'restoring' and a disabled button.
    if (restore.status !== 'confirm') return;
    const { backup } = restore;
    setRestore({ ...restore, status: 'restoring' });
    applyRestore(backup, { now: Date.now() }).then(
      () => {
        setRestore(restoredState(backup));
        setResult(undefined);
        setRestores((n) => n + 1);
      },
      (error: unknown) =>
        setRestore({ status: 'failed', message: describeError('restore the backup', error) }),
    );
  };
  return (
    <BackupView
      save={save}
      lastBackupAt={readLastBackupAt()}
      saving={saving}
      result={result}
      onSave={() => saveFile(true)}
      onDownload={() => saveFile(false)}
      onBack={onBack}
      installed={isInstalledApp()}
      snapshot={snapshot}
      restore={restore}
      onPickBackup={pickBackup}
      onReplace={replace}
      onCancelRestore={() => setRestore({ status: 'idle' })}
    />
  );
}
