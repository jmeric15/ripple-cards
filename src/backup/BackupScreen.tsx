import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../design/Icon';
import { describeError } from '../import/importActions';
import { isInstalledApp } from '../pwa/isInstalledApp';
import { applyRestore, readBackup, readBackupFile } from './backupActions';
import { backupFile, type Backup } from './format';
import { readLastBackupAt } from './lastBackup';
import {
  formatDay,
  RestoreSection,
  type RestoreSectionProps,
  type RestoreState,
} from './RestoreSection';
import { saveBackup, type SaveResult } from './saveBackup';

interface BackupViewProps extends RestoreSectionProps {
  /** The backup file, built when the screen opens; undefined until then. */
  file: File | undefined;
  lastBackupAt: number | undefined;
  saving: boolean;
  result: SaveResult | undefined;
  onSave: () => void;
  onDownload: () => void;
  onBack: () => void;
}

const RESULT_LINES = { shared: 'Backup saved', downloaded: 'Backup file created' } as const;

/** The Backup screen for a given state; `BackupScreen` supplies it. */
export function BackupView(props: BackupViewProps) {
  const { file, lastBackupAt, saving, result } = props;
  const failed = result?.status === 'error' ? result.message : undefined;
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
        {file ? (
          <button type="button" class="btn btn--block" disabled={saving} onClick={props.onSave}>
            Save a backup
          </button>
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

// Builds the Save file on open, so a tap can share it before anything is awaited, and again after
// a restore (`restores`), so Save never shares the data the restore replaced.
export function BackupScreen({ onBack }: { onBack: () => void }) {
  const [snapshot, setSnapshot] = useState<Backup>();
  const [file, setFile] = useState<File>();
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<SaveResult>();
  const [restore, setRestore] = useState<RestoreState>({ status: 'idle' });
  const [restores, setRestores] = useState(0);
  useEffect(() => {
    let current = true;
    const now = Date.now();
    setSnapshot(undefined);
    setFile(undefined);
    readBackup(now).then(
      (backup) => {
        if (!current) return;
        setSnapshot(backup);
        setFile(backupFile(backup, now));
      },
      (error: unknown) =>
        current && setResult({ status: 'error', message: describeError('read your data', error) }),
    );
    return () => {
      current = false;
    };
  }, [restores]);
  const save = (share: boolean) => {
    if (!file) return;
    setSaving(true);
    void saveBackup(file, Date.now(), { share }).then((saved) => {
      setResult(saved);
      setSaving(false);
    });
  };
  // The picker only shows while idle or invalid, so no second check can start before this ends.
  const pickBackup = (picked: File) => {
    setRestore({ status: 'checking' });
    void readBackupFile(picked).then((parsed) =>
      setRestore(
        parsed.ok
          ? { status: 'confirm', backup: parsed.backup }
          : { status: 'invalid', message: parsed.message },
      ),
    );
  };
  const replace = () => {
    // Preact re-renders between taps, so a second tap meets 'restoring' and a disabled button.
    if (restore.status !== 'confirm') return;
    const { backup } = restore;
    setRestore({ status: 'restoring', backup });
    applyRestore(backup, { now: Date.now() }).then(
      () => {
        setRestore({ status: 'restored', count: backup.cards.length });
        setResult(undefined);
        setRestores((n) => n + 1);
      },
      (error: unknown) =>
        setRestore({ status: 'failed', message: describeError('restore the backup', error) }),
    );
  };
  return (
    <BackupView
      file={file}
      lastBackupAt={readLastBackupAt()}
      saving={saving}
      result={result}
      onSave={() => save(true)}
      onDownload={() => save(false)}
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
