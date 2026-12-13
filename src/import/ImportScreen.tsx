import { useState } from 'preact/hooks';
import type { TargetedEvent } from 'preact';
import type { Persistence } from '../storage/cards';
import { isInstalledApp } from '../pwa/isInstalledApp';
import { archiveMissing, describeError, importFile, type ImportState } from './importActions';
import type { ImportResult } from './runImport';

const ACCEPT = '.csv,.tsv,.txt,text/csv,text/plain,text/tab-separated-values';
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

interface ImportViewProps {
  installed: boolean;
  state: ImportState;
  busy?: boolean;
  archivedCount?: number;
  persistence?: Persistence;
  onPick: (file: File) => void;
  onArchive: () => void;
  onRetry: () => void;
  onDone: () => void;
}

/** The import screen for a given state; `ImportScreen` supplies the state and actions. */
export function ImportView(props: ImportViewProps) {
  const { installed, state, onDone } = props;
  return (
    <section class="import" aria-labelledby="import-title">
      <h2 id="import-title">Import cards</h2>
      {!installed && <NotInstalled />}
      {installed && state.status === 'idle' && <Picker {...props} />}
      {installed && state.status === 'done' && <Report {...props} result={state.result} />}
      {installed && state.status === 'error' && (
        <div class="card" role="alert">
          <p>{state.message}</p>
          <button type="button" class="btn" onClick={props.onRetry}>
            Try again
          </button>
        </div>
      )}
      <button type="button" class="btn btn--ghost" disabled={props.busy} onClick={onDone}>
        Done
      </button>
    </section>
  );
}

function NotInstalled() {
  return (
    <div class="card">
      <p>
        Safari and the Home Screen app keep separate storage, so cards imported here wouldn't appear
        in the app. Add Ripple to your Home Screen and import there.
      </p>
    </div>
  );
}

function Picker({ busy, onPick }: Pick<ImportViewProps, 'busy' | 'onPick'>) {
  const pick = (event: TargetedEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    // Cleared so picking the same (edited) file again fires `change` again.
    input.value = '';
    if (file) onPick(file);
  };
  return (
    <>
      <p class="muted">
        A .csv, .tsv or .txt file with front and back columns; example, notes, tags and id are
        optional.
      </p>
      <label class={busy ? 'btn btn--disabled' : 'btn'}>
        {busy ? 'Importing…' : 'Choose a file'}
        <input
          type="file"
          accept={ACCEPT}
          class="visually-hidden"
          disabled={busy}
          onChange={pick}
        />
      </label>
    </>
  );
}

function Report({
  result,
  archivedCount,
  persistence,
  onArchive,
}: ImportViewProps & { result: ImportResult }) {
  const { summary, skipped, duplicates, fallback } = result;
  return (
    <>
      {summary ? (
        <ul class="import-counts" role="status">
          <li>Added: {summary.added}</li>
          <li>Updated: {summary.updated}</li>
          <li>Unchanged: {summary.unchanged}</li>
        </ul>
      ) : (
        <p role="status">No cards found in this file.</p>
      )}
      {fallback && <p class="muted">Read as Windows text.</p>}
      {persistence === 'denied' && (
        <p class="muted">
          iOS may clear your cards if storage runs low — keep your file (backups arrive later).
        </p>
      )}
      {skipped.length > 0 && (
        <ReportList title="Skipped rows">
          {skipped.map(({ line, reason }) => `Line ${line}: ${reason}`)}
        </ReportList>
      )}
      {duplicates.length > 0 && (
        <ReportList title="Repeated cards">
          {duplicates.map(
            ({ front, lines }) =>
              `"${front}" appears on lines ${lines.join(', ')} — the last one was kept`,
          )}
        </ReportList>
      )}
      {summary && summary.missing.length > 0 && (
        <div class="card">
          <h3>Not in this file</h3>
          <ul>
            {summary.missing.map((card) => (
              <li key={card.key}>{card.front}</li>
            ))}
          </ul>
          <p class="muted">
            Fixed a typo on the front? The corrected card is new; archive the old one here.
          </p>
          {archivedCount === undefined ? (
            <button type="button" class="btn btn--secondary" onClick={onArchive}>
              Archive these {plural(summary.missing.length, 'card')}
            </button>
          ) : (
            <p>Archived {plural(archivedCount, 'card')}</p>
          )}
        </div>
      )}
    </>
  );
}

function ReportList({ title, children }: { title: string; children: string[] }) {
  return (
    <div class="card">
      <h3>{title}</h3>
      <ul>
        {children.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  );
}

/** The import screen, wired to the database. */
export function ImportScreen({ onDone }: { onDone: () => void }) {
  const [state, setState] = useState<ImportState>({ status: 'idle' });
  const [busy, setBusy] = useState(false);
  const [archivedCount, setArchivedCount] = useState<number>();
  const [persistence, setPersistence] = useState<Persistence>();

  const pick = async (file: File) => {
    setBusy(true);
    const next = await importFile(file, Date.now(), persistence !== undefined);
    setBusy(false);
    setState(next.state);
    setArchivedCount(undefined);
    if (next.persistence) setPersistence(next.persistence);
  };
  const archive = async () => {
    if (state.status !== 'done' || !state.result.summary) return;
    try {
      setArchivedCount(await archiveMissing(state.result.summary.missing));
    } catch (error) {
      setState({ status: 'error', message: describeError('archive the cards', error) });
    }
  };

  return (
    <ImportView
      installed={isInstalledApp()}
      state={state}
      busy={busy}
      archivedCount={archivedCount}
      persistence={persistence}
      onPick={(file) => void pick(file)}
      onArchive={() => void archive()}
      onRetry={() => setState({ status: 'idle' })}
      onDone={onDone}
    />
  );
}
