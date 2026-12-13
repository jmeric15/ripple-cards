import { useEffect, useState } from 'preact/hooks';
import { describeError } from '../import/importActions';
import { readBackup } from './backupActions';
import { backupFile } from './format';
import { readLastBackupAt } from './lastBackup';
import { saveBackup, type SaveResult } from './saveBackup';

interface BackupViewProps {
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
      <h2 id="backup-title">Backup</h2>
      <p class="muted">
        {lastBackupAt === undefined
          ? 'No backup yet'
          : `Last backup: ${new Date(lastBackupAt).toLocaleDateString('en-GB', { dateStyle: 'medium' })}`}
      </p>
      {file ? (
        <button type="button" class="btn" disabled={saving} onClick={props.onSave}>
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
        <p class="card" role="alert">
          {failed}
        </p>
      )}
      {offerDownload && (
        <button type="button" class="btn btn--secondary" onClick={props.onDownload}>
          Download instead
        </button>
      )}
      <button type="button" class="btn btn--ghost" onClick={props.onBack}>
        Back
      </button>
    </section>
  );
}

/** The Backup screen: builds the file on open, so a tap can share it before anything is awaited. */
export function BackupScreen({ onBack }: { onBack: () => void }) {
  const [file, setFile] = useState<File>();
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<SaveResult>();
  useEffect(() => {
    let current = true;
    const now = Date.now();
    readBackup(now).then(
      (backup) => current && setFile(backupFile(backup, now)),
      (error: unknown) =>
        current && setResult({ status: 'error', message: describeError('read your data', error) }),
    );
    return () => {
      current = false;
    };
  }, []);
  const save = (share: boolean) => {
    if (!file) return;
    setSaving(true);
    void saveBackup(file, Date.now(), { share }).then((saved) => {
      setResult(saved);
      setSaving(false);
    });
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
    />
  );
}
