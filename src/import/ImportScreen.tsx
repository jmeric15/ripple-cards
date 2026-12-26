// The Import screen: Paste a list, starter decks and a file picker (card files and Anki decks),
// then a file's deck step and the report of what an import did. ImportView draws a state;
// ImportScreen holds the state and calls importActions.
import { useState } from 'preact/hooks';
import { StarterDecksCard } from '../decks/StarterDecksCard';
import type { StarterDeck } from '../decks/starterDecks';
import type { Persistence } from '../storage/cards';
import { isInstalledApp } from '../pwa/isInstalledApp';
import { FilePicker } from '../design/FilePicker';
import { StatTile } from '../design/StatTile';
import { DEFAULT_DECK, deckKey, isDeckName } from '../decks/deck';
import { DeckField } from '../decks/DeckChips';
import {
  addStarterDeck,
  archiveMissing,
  describeError,
  importFileInto,
  moveIntoDeck,
  pasteCards,
  readFile,
  type ImportSource,
  type ImportState,
} from './importActions';
import { swapSides, type ImportResult, type ReadCardFile } from './runImport';

const ACCEPT = '.csv,.tsv,.txt,text/csv,text/plain,text/tab-separated-values,.apkg';
/** A count as shown: thousands grouped ("1,203"). */
export const count = (n: number) => n.toLocaleString('en-GB');
export const plural = (n: number, word: string) => `${count(n)} ${word}${n === 1 ? '' : 's'}`;

interface ImportViewProps {
  /** False in a browser tab, whose storage is separate from the installed app's: shows a note. */
  installed: boolean;
  state: ImportState;
  busy?: boolean;
  /** A picked file is being read (a big Anki deck takes a moment): the picker says Reading…. */
  reading?: boolean;
  archivedCount?: number;
  persistence?: Persistence;
  onPick: (file: File) => void;
  /** Add cards: the pasted text and the deck the paste's Deck field names. */
  onPaste: (text: string, deck: string) => void;
  onAddDeck: (deck: StarterDeck) => void;
  /** The paste card's text; ImportScreen keeps it so this view stays a plain function. */
  pasteText?: string;
  onPasteInput?: (text: string) => void;
  /** The paste's Deck field as typed (default My words), and the decks there are. */
  pasteDeck?: string;
  onPasteDeck?: (deck: string) => void;
  decks?: string[];
  onArchive: () => void;
  onRetry: () => void;
  onDone: () => void;
  /** The deck step's field as typed; undefined shows the file's suggestion. */
  deckName?: string;
  onDeckInput?: (text: string) => void;
  /** Import the read file into the deck the field names. */
  onImport?: (deck: string) => void;
  onCancel?: () => void;
  /** Swap front and back of a read Anki deck. */
  onSwap?: () => void;
  /** Words moved into the deck by Move them into <deck>; undefined until it's tapped. */
  movedCount?: number;
  onMove?: () => void;
}

/** The import screen for a given state; `ImportScreen` supplies the state and actions. */
export function ImportView(props: ImportViewProps) {
  const { state, onDone } = props;
  return (
    <section class="import" aria-labelledby="import-title">
      <h2 id="import-title" class="screen-title" data-focus="screen" tabIndex={-1}>
        Import cards
      </h2>
      {state.status === 'idle' && (
        <>
          {/* First: Today's Paste a list button leads here, and it needs no file. */}
          <PasteCard {...props} />
          <StarterDecksCard busy={props.busy} onAdd={props.onAddDeck} />
          <Picker {...props} />
        </>
      )}
      {state.status === 'deck' && <DeckStep {...props} read={state.read} />}
      {state.status === 'done' && <Report {...props} result={state.result} source={state.source} />}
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

function Picker({ installed, busy, reading, onPick }: ImportViewProps) {
  return (
    <section class="card import-card">
      <p class="muted">
        A .csv, .tsv or .txt file with front and back columns, or an Anki deck (.apkg); example,
        notes, tags and id are optional.
      </p>
      <FilePicker
        label={reading ? 'Reading…' : busy ? 'Importing…' : 'Choose a file'}
        accept={ACCEPT}
        disabled={busy}
        onPick={onPick}
        block
        inBrowserTab={!installed}
      />
    </section>
  );
}

/** After a file is read: which deck it goes into, a new one (its name suggested) or one there is. */
function DeckStep(props: ImportViewProps & { read: ReadCardFile }) {
  const { read, busy, onDeckInput, onImport, onCancel } = props;
  const deck = props.deckName ?? read.suggested;
  const valid = isDeckName(deck);
  return (
    <section class="card import-card" aria-labelledby="deck-step-title">
      <h3 id="deck-step-title">Add to a deck</h3>
      <p class="muted">{`${read.fileName} · ${plural(read.cards.length, 'word')}`}</p>
      {read.anki && <AnkiPreview {...props} read={read} swapped={read.anki.swapped} />}
      <DeckField
        value={deck}
        decks={read.decks}
        busy={busy}
        onInput={(name) => onDeckInput?.(name)}
      />
      <button
        type="button"
        class="btn btn--block"
        disabled={busy || !valid}
        onClick={() => onImport?.(deck)}
      >
        {busy ? 'Importing…' : 'Import'}
      </button>
      <button type="button" class="btn btn--ghost btn--block" disabled={busy} onClick={onCancel}>
        Cancel
      </button>
    </section>
  );
}

const PREVIEW_WORDS = 3;

/** An Anki deck's first words as they'll import, and Swap for decks that put the meaning first. */
function AnkiPreview(props: ImportViewProps & { read: ReadCardFile; swapped: boolean }) {
  const { read, swapped, busy, onSwap } = props;
  const more = read.cards.length - PREVIEW_WORDS;
  return (
    <>
      <ul class="import-preview">
        {read.cards.slice(0, PREVIEW_WORDS).map(({ front, back, line }) => (
          <li key={line}>{`${front} – ${back}`}</li>
        ))}
      </ul>
      {more > 0 && <p class="muted">{`and ${count(more)} more`}</p>}
      <button
        type="button"
        class={swapped ? 'btn btn--secondary btn--block' : 'btn btn--ghost btn--block'}
        aria-pressed={swapped}
        disabled={busy}
        onClick={onSwap}
      >
        Swap front and back
      </button>
    </>
  );
}

const PASTE_EXAMPLE = 'perro – dog\ngato – cat';

/** Pasted text, one card per line: the way in for someone with no card file. */
function PasteCard(props: ImportViewProps) {
  const { busy, onPaste, pasteText: text = '', onPasteInput, decks = [] } = props;
  const { pasteDeck: deck = DEFAULT_DECK, onPasteDeck = () => {} } = props;
  return (
    <section class="card import-card" aria-labelledby="paste-title">
      <h3 id="paste-title">Paste a list</h3>
      <label class="paste-field">
        One word per line
        <textarea
          class="paste-text"
          rows={6}
          placeholder={PASTE_EXAMPLE}
          value={text}
          disabled={busy}
          onInput={(event) => onPasteInput?.(event.currentTarget.value)}
        />
      </label>
      <p class="muted">Put a dash, =, : or a tab between the word and its meaning.</p>
      {/* Not Comma: Quizlet quotes nothing, so a comma in a definition would split it. */}
      <p class="muted">
        From Quizlet: Export → keep Tab and New line → Copy text, then paste here.
      </p>
      <DeckField value={deck} decks={decks} busy={busy} onInput={onPasteDeck} />
      <button
        type="button"
        class="btn btn--block"
        disabled={busy || text.trim() === '' || !isDeckName(deck)}
        onClick={() => onPaste(text, deck)}
      >
        {busy ? 'Adding…' : 'Add cards'}
      </button>
    </section>
  );
}

// A paste has no file to keep, so only the backup is offered.
const KEEP_A_COPY: Record<ImportSource, string> = {
  file: 'keep your file, or save a backup from Today',
  paste: 'save a backup from Today',
  deck: 'save a backup from Today',
};

// A deck has notes, a file lines: the report names rows by the one its words came from.
const ROW_WORDS = {
  line: { one: 'Line', many: 'lines', skipped: 'Skipped rows' },
  note: { one: 'Note', many: 'notes', skipped: 'Skipped notes' },
};

/** What an Anki import left out, e.g. "12 cloze notes skipped · sounds removed"; '' for none. */
function leftOut({ cloze, sounds }: { cloze: number; sounds: number }): string {
  const parts = [
    cloze > 0 && `${plural(cloze, 'cloze note')} skipped`,
    sounds > 0 && 'sounds removed',
  ];
  return parts.filter(Boolean).join(' · ');
}

const NOTHING_FOUND: Record<ImportSource, string> = {
  file: 'No cards found in this file.',
  paste: 'No cards found in what you pasted.',
  deck: 'No cards found in this deck.',
};

function Report(props: ImportViewProps & { result: ImportResult; source: ImportSource }) {
  const { result, source, archivedCount, persistence, onArchive, state } = props;
  const { summary, skipped, duplicates, fallback, joined = [], anki } = result;
  const rows = anki ? ROW_WORDS.note : ROW_WORDS.line;
  const left = anki && leftOut(anki);
  const deck = state.status === 'done' ? state.deck : undefined;
  const decks = state.status === 'done' ? (state.read?.decks ?? []) : [];
  // Only with two or more decks does "Not in this file" need to say whose words it checked.
  const severalDecks = deck !== undefined && new Set([...decks, deck].map(deckKey)).size > 1;
  const inOtherDecks = summary?.inOtherDecks ?? 0;
  return (
    <>
      {summary ? (
        <section class="card import-card">
          {deck && <p>{`Imported into ${deck}`}</p>}
          <ul class="stat-tiles import-counts" role="status">
            <StatTile value={String(summary.added)} label="Added" />
            <StatTile value={String(summary.updated)} label="Updated" />
            <StatTile value={String(summary.unchanged)} label="Unchanged" />
            {inOtherDecks > 0 && <StatTile value={String(inOtherDecks)} label="In another deck" />}
          </ul>
        </section>
      ) : (
        <p role="status">{NOTHING_FOUND[source]}</p>
      )}
      {left && <p class="muted">{left}</p>}
      {anki && !summary && (
        <p class="muted">Ripple reads the first field as the front and the second as the back.</p>
      )}
      {fallback && <p class="muted">Read as Windows text.</p>}
      {persistence === 'denied' && (
        <p class="muted">
          {`Your browser may clear your cards if storage runs low — ${KEEP_A_COPY[source]}.`}
        </p>
      )}
      {skipped.length > 0 && (
        <ReportList title={rows.skipped}>
          {skipped.map(({ line, reason }) => `${rows.one} ${line}: ${reason}`)}
        </ReportList>
      )}
      {joined.length > 0 && (
        <ReportList title="Added to the line above">
          {joined.map(({ line, onto }) => `Line ${line}: added to line ${onto}`)}
        </ReportList>
      )}
      {duplicates.length > 0 && (
        <ReportList title="Repeated cards">
          {duplicates.map(
            ({ front, lines }) =>
              `"${front}" appears on ${rows.many} ${lines.join(', ')} — the last one was kept`,
          )}
        </ReportList>
      )}
      {deck && inOtherDecks > 0 && (
        <OtherDecksCard deck={deck} count={inOtherDecks} moved={props.movedCount} {...props} />
      )}
      {summary && summary.missing.length > 0 && (
        <div class="card import-card">
          <h3>Not in this file</h3>
          {severalDecks && <p class="muted">{`Only ${deck}'s words are checked.`}</p>}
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

/** Words the file has that live in another deck: left as they were, unless moved into this one. */
function OtherDecksCard({
  deck,
  count,
  moved,
  busy,
  onMove,
}: ImportViewProps & { deck: string; count: number; moved?: number }) {
  const words = plural(count, 'word');
  return (
    <div class="card import-card">
      {moved === undefined ? (
        <>
          <p>
            {count === 1
              ? "1 word is already in another deck and wasn't changed."
              : `${words} are already in another deck and weren't changed.`}
          </p>
          <button
            type="button"
            class="btn btn--secondary btn--block"
            disabled={busy}
            onClick={onMove}
          >
            {`Move them into ${deck}`}
          </button>
        </>
      ) : (
        <p role="status">{`Moved ${plural(moved, 'word')} into ${deck}.`}</p>
      )}
    </div>
  );
}

function ReportList({ title, children }: { title: string; children: string[] }) {
  return (
    <div class="card import-card">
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
export function ImportScreen({ decks, onDone }: { decks: string[]; onDone: () => void }) {
  const [state, setState] = useState<ImportState>({ status: 'idle' });
  const [busy, setBusy] = useState(false);
  const [archivedCount, setArchivedCount] = useState<number>();
  const [persistence, setPersistence] = useState<Persistence>();
  const [pasteText, setPasteText] = useState('');
  const [pasteDeck, setPasteDeck] = useState(DEFAULT_DECK);
  const [deckName, setDeckName] = useState<string>();
  const [movedCount, setMovedCount] = useState<number>();
  const [reading, setReading] = useState(false);

  // A file, a paste and a deck share the busy flag, the report and the one persistence request.
  const run = async (action: (persistenceAsked: boolean) => ReturnType<typeof pasteCards>) => {
    setBusy(true);
    const next = await action(persistence !== undefined);
    setBusy(false);
    setState(next.state);
    setArchivedCount(undefined);
    setMovedCount(undefined);
    if (next.persistence) setPersistence(next.persistence);
  };
  const pick = async (file: File) => {
    setBusy(true);
    setReading(true);
    setState(await readFile(file));
    setDeckName(undefined);
    setReading(false);
    setBusy(false);
  };
  const move = async () => {
    if (state.status !== 'done' || !state.read || !state.deck) return;
    setBusy(true);
    try {
      setMovedCount(await moveIntoDeck(state.read, state.deck, Date.now()));
    } catch (error) {
      setState({ status: 'error', message: describeError('move the words', error) });
    }
    setBusy(false);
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
      reading={reading}
      archivedCount={archivedCount}
      persistence={persistence}
      onPick={(file) => void pick(file)}
      deckName={deckName}
      onDeckInput={setDeckName}
      onImport={(deck) =>
        state.status === 'deck' &&
        void run((asked) => importFileInto(state.read, deck, Date.now(), asked))
      }
      onCancel={() => setState({ status: 'idle' })}
      onSwap={() => state.status === 'deck' && setState({ ...state, read: swapSides(state.read) })}
      movedCount={movedCount}
      onMove={() => void move()}
      onPaste={(text, deck) => void run((asked) => pasteCards(text, Date.now(), deck, asked))}
      onAddDeck={(deck) => void run((asked) => addStarterDeck(deck, Date.now(), asked))}
      pasteText={pasteText}
      onPasteInput={setPasteText}
      pasteDeck={pasteDeck}
      onPasteDeck={setPasteDeck}
      decks={decks}
      onArchive={() => void archive()}
      onRetry={() => setState({ status: 'idle' })}
      onDone={onDone}
    />
  );
}
