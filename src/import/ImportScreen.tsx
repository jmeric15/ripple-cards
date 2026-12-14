import { useState } from 'preact/hooks';
import type { Persistence } from '../storage/cards';
import { isInstalledApp } from '../pwa/isInstalledApp';
import { FilePicker } from '../design/FilePicker';
import { archiveMissing, describeError, importFile, type ImportState } from './importActions';
import type { ImportResult } from './runImport';

const ACCEPT = '.csv,.tsv,.txt,text/csv,text/plain,text/tab-separated-values';
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

interface ImportViewProps {
  /** False in a browser tab, whose storage is separate from the installed app's: shows a note. */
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
  const { state, onDone } = props;
  return (
    <section class="import" aria-labelledby="import-title">
      <h2 id="import-title" class="screen-title" data-focus="screen" tabIndex={-1}>
        Import cards
      </h2>
      {state.status === 'idle' && <Picker {...props} />}
      {state.status === 'done' && <Report {...props} result={state.result} />}
      {state.status === 'error' && (
        <section class="card import-card">
          <p class="inline-alert" role="alert">
            {state.message}
          </p>
          <button type="button" class="btn btn--block" onClick={props.onRetry}>
            Try again
          </button>
        </section>
      )}
      <button
        type="button"
        class="btn btn--ghost btn--block"
        disabled={props.busy}
        onClick={onDone}
      >
        Done
      </button>
    </section>
  );
}

function Picker({ installed, busy, onPick }: ImportViewProps) {
  return (
    <section class="card import-card">
      <p class="muted">
        A .csv, .tsv or .txt file with front and back columns; example, notes, tags and id are
        optional.
      </p>
      <FilePicker
        label={busy ? 'Importing…' : 'Choose a file'}
        accept={ACCEPT}
        disabled={busy}
        onPick={onPick}
        block
        inBrowserTab={!installed}
      />
    </section>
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
        <section class="card import-card">
          <ul class="stat-tiles import-counts" role="status">
            <CountTile value={summary.added} label="Added" />
            <CountTile value={summary.updated} label="Updated" />
            <CountTile value={summary.unchanged} label="Unchanged" />
          </ul>
        </section>
      ) : (
        <p role="status">No cards found in this file.</p>
      )}
      {fallback && <p class="muted">Read as Windows text.</p>}
      {persistence === 'denied' && (
        <p class="muted">
          Your browser may clear your cards if storage runs low — keep your file, or save a backup
          from Today.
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
          {/* Collapsed: a whole old deck would otherwise push Archive far down the page. */}
          <details class="import-missing">
            <summary>Show {plural(summary.missing.length, 'card')}</summary>
            <ul>
              {summary.missing.map((card) => (
                <li key={card.key}>{card.front}</li>
              ))}
            </ul>
          </details>
          <p class="muted">
            Fixed a typo on the front? The corrected card is new; archive the old one here.
          </p>
          {archivedCount === undefined ? (
            <button type="button" class="btn btn--secondary btn--block" onClick={onArchive}>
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

function CountTile({ value, label }: { value: number; label: string }) {
  return (
    <li class="stat-tile">
      <span class="stat-tile__value">{value}</span>
      <span class="stat-tile__label">{label}</span>
    </li>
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
