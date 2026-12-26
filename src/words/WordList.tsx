import { useEffect, useRef, useState } from 'preact/hooks';
import { shareFile } from '../backup/shareFile';
import { archiveWord, loadPictureKeys, renameDeckAction } from '../cards/cardActions';
import { CardFormScreen } from '../cards/CardForm';
import {
  deckNames,
  deckOf,
  normaliseDeckName,
  deckListAfter,
  type PauseAction,
} from '../decks/deck';
import { DECK_SHARE_WORDS, deckCsv } from '../decks/deckCsv';
import { DecksView } from '../decks/DecksScreen';
import { useFocusOnChange } from '../design/focus';
import { Icon } from '../design/Icon';
import { LevelChip } from '../progress/LevelChip';
import { levelOf } from '../schedule/stage';
import type { DayRecord, StoredCard } from '../storage/db';
import { readSettings, saveSettings } from '../settings/settings';
import { rekeyDay } from '../storage/rekey';
import { pauseChanged } from '../today/todayActions';
import {
  deckShared,
  listDay,
  listFocus,
  nextReview,
  renameCancelled,
  renameLanded,
  searchWords,
  withArchived,
  withSaved,
  type ListView,
  switchedDeck,
} from './words';

type Toast = NonNullable<ListView['toast']>;

interface WordListViewProps {
  cards: StoredCard[];
  day: DayRecord | undefined;
  now: number;
  query: string;
  onQuery: (query: string) => void;
  /** The last archive or bring-back, until the next one, Undo, or leaving the list. */
  toast?: Toast;
  error?: string;
  onEdit: (key: string) => void;
  onUndo: () => void;
  onUnarchive: (key: string) => void;
  onBack: () => void;
  onDecks: () => void;
  /** Paused decks: their words say "Paused" in place of a next review. */
  paused?: string[];
  /** Keys of the words that have a picture: their rows show a mark (never the picture itself). */
  pictured?: ReadonlySet<string>;
}

/** The Word list for a given search and toast; `WordListScreen` holds the state. */
export function WordListView(props: WordListViewProps) {
  const { cards, day, now, query, onQuery, toast, error, onEdit, onUndo, onUnarchive } = props;
  const { active, archived } = searchWords(cards, query);
  const today = listDay(day, cards, now);
  return (
    <section class="word-list">
      <h2 class="screen-title" data-focus="screen" tabIndex={-1}>
        Word list
      </h2>
      <label class="form-field">
        Search
        <input
          type="search"
          class="field-input"
          value={query}
          autocapitalize="off"
          autocorrect="off"
          spellcheck={false}
          onInput={(event) => onQuery((event.currentTarget as HTMLInputElement).value)}
        />
      </label>
      <button
        type="button"
        class="btn btn--secondary btn--block"
        data-focus="decks"
        onClick={props.onDecks}
      >
        Decks
      </button>
      {/* Always rendered, so iOS announces it when it fills; in flow, clear of the update bar. */}
      <div class="word-toast" role="status">
        {toast && <ToastMessage toast={toast} cards={cards} onUndo={onUndo} />}
      </div>
      {error && (
        <p class="inline-alert" role="alert">
          {error}
        </p>
      )}
      {active.length === 0 ? (
        <p class="muted">No words match</p>
      ) : (
        <ul class="word-rows">
          {active.map((card) => (
            <li key={card.key}>
              <button
                type="button"
                class="word-row"
                data-focus="word"
                data-key={card.key}
                onClick={() => onEdit(card.key)}
              >
                <span class="word-row__front">
                  {card.front}
                  {props.pictured?.has(card.key) && (
                    <>
                      <span class="word-row__picture">
                        <Icon name="image" />
                      </span>
                      <span class="visually-hidden">, has a picture</span>
                    </>
                  )}
                </span>
                <span class="word-row__back">{card.back}</span>
                <span class="word-row__next">{nextReview(card, today, now, props.paused)}</span>
                <span class="visually-hidden">Level </span>
                <LevelChip level={levelOf(card)} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {archived.length > 0 && (
        <>
          <h3 class="word-list__heading">Archived ({archived.length})</h3>
          <ul class="word-rows">
            {archived.map((card) => (
              <li key={card.key} class="word-row word-row--archived">
                <span class="word-row__front">{card.front}</span>
                <span class="word-row__back">{card.back}</span>
                <button type="button" class="btn btn--ghost" onClick={() => onUnarchive(card.key)}>
                  Unarchive
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <button type="button" class="btn btn--ghost btn--block" onClick={props.onBack}>
        <Icon name="arrow-left" />
        Back
      </button>
    </section>
  );
}

function ToastMessage({
  toast,
  cards,
  onUndo,
}: {
  toast: Toast;
  cards: StoredCard[];
  onUndo: () => void;
}) {
  const front = cards.find((card) => card.key === toast.key)?.front ?? '';
  if (toast.kind === 'restored') return <span>Brought back "{front}".</span>;
  return (
    <>
      <span>Archived "{front}".</span>
      {/* Named for the word: the toast mounts already filled after Archive word, which iOS
          may not announce, and focus lands here. */}
      <button
        type="button"
        class="btn btn--ghost"
        data-focus="undo"
        aria-label={`Undo archiving "${front}"`}
        onClick={onUndo}
      >
        Undo
      </button>
    </>
  );
}

/**
 * The Word list with its own copy of the cards, kept in step with each write so it needs no
 * reload; Today reloads when it's left. `onEdited` hears of an edit that moved a word's key.
 */
export function WordListScreen({
  cards: loaded,
  day: loadedDay,
  now,
  onBack,
  onEdited,
  startOnDecks = false,
}: {
  cards: StoredCard[];
  day: DayRecord | undefined;
  now: number;
  onBack: () => void;
  onEdited: (from: string, to: string) => void;
  /** Open on the Decks screen (from Today's paused-decks line); Back then shows the list. */
  startOnDecks?: boolean;
}) {
  const [cards, setCards] = useState(loaded);
  // Moved with an edit that re-keys a word, as storage moves it, so its next review stays right.
  const [day, setDay] = useState(loadedDay);
  const [query, setQuery] = useState('');
  const [view, setView] = useState<ListView>(startOnDecks ? { decks: { draft: '' } } : {});
  const [error, setError] = useState<string>();
  const [paused, setPaused] = useState(() => readSettings().pausedDecks);
  const [reverse, setReverse] = useState(() => readSettings().reverseDecks);
  // The Decks screen's own alert (a pause or share that failed), apart from the Word list's.
  const [decksError, setDecksError] = useState<string>();
  const [pictured, setPictured] = useState<ReadonlySet<string>>(new Set());
  // Keys only; read on open and after each Save, since an edit can add, remove or re-key one.
  useEffect(() => void loadPictureKeys().then(setPictured), []);
  const root = useRef<HTMLDivElement>(null);
  const focus = listFocus(view);
  useFocusOnChange(root, focus.key, focus.selector);

  const setArchivedTo = async (key: string, archived: boolean) => {
    const result = await archiveWord(key, archived);
    if (!result.ok) {
      // Back on the list, where the error shows; a toast stays so Undo can be tried again.
      setView((current) => ({ ...current, editing: undefined }));
      setError(result.message);
      return;
    }
    setError(undefined);
    setCards((current) => withArchived(current, key, archived));
    const kind = archived ? 'archived' : 'restored';
    setView({ toast: { kind, key }, focusWord: archived ? undefined : key });
  };
  const decks = view.decks;
  const saveRename = async () => {
    if (!decks?.editing) return;
    const from = decks.editing;
    const result = await renameDeckAction(from, decks.draft);
    if (!result.ok) {
      setView((current) => renameLanded(current, from, { refusal: result.message }));
      return;
    }
    const renamed = new Map(result.cards.map((card) => [card.key, card]));
    setCards((current) => current.map((card) => renamed.get(card.key) ?? card));
    const to = result.cards[0] ? deckOf(result.cards[0]) : normaliseDeckName(decks.draft);
    setView((current) => renameLanded(current, from, { from, to }));
    // A deck keeps its pause and its back-to-front cards under the new name.
    setPaused(readSettings().pausedDecks);
    setReverse(readSettings().reverseDecks);
  };
  // Saved first, so today's next load builds from it even if telling today fails.
  const changePause = async (action: PauseAction) => {
    const after = deckListAfter(paused, deckNames(cards), action);
    saveSettings({ ...readSettings(), pausedDecks: after });
    setPaused(after);
    setView((current) => switchedDeck(current, { lastPause: action }));
    const result = await pauseChanged(Date.now(), paused, after);
    setDecksError(result.ok ? undefined : result.message);
    if (result.ok && result.day) setDay(result.day);
  };
  // No word to today: it keeps its planned list and reloads on the way back (see README).
  const changeReverse = (deck: string) => {
    const after = deckListAfter(reverse, deckNames(cards), { kind: 'toggle', deck });
    saveSettings({ ...readSettings(), reverseDecks: after });
    setReverse(after);
    setView((current) => switchedDeck(current, { lastReverse: deck }));
  };
  // Straight from the tap, with nothing awaited first: iOS only shares while the tap's permission lasts.
  const shareDeck = (deck: string) => {
    void shareFile(deckCsv(cards, deck), DECK_SHARE_WORDS).then((outcome) => {
      setDecksError(outcome.status === 'error' ? outcome.message : undefined);
      setView((current) => deckShared(current, deck, outcome));
    });
  };
  const editing = view.editing && cards.find((card) => card.key === view.editing);
  return (
    <div ref={root}>
      {decks ? (
        <DecksView
          cards={cards}
          {...decks}
          onRename={(deck) => setView({ decks: { editing: deck, draft: deck } })}
          onDraft={(draft) => setView({ decks: { ...decks, draft, refusal: undefined } })}
          onSave={() => void saveRename()}
          onCancel={() => setView(renameCancelled(decks))}
          onBack={() => {
            setDecksError(undefined);
            setView({ fromDecks: true });
          }}
          paused={paused}
          reverse={reverse}
          onReverse={changeReverse}
          error={decksError}
          onPause={(deck) => void changePause({ kind: 'toggle', deck })}
          onOnly={(deck) => void changePause({ kind: 'only', deck })}
          onAll={() => void changePause({ kind: 'all' })}
          onShare={shareDeck}
        />
      ) : editing ? (
        <CardFormScreen
          card={editing}
          decks={deckNames(cards)}
          onSaved={async (card, from) => {
            // Read before the list comes back, so the row that takes focus has its mark right.
            setPictured(await loadPictureKeys());
            setCards((current) => withSaved(current, card, from));
            if (from) {
              setDay((current) => current && rekeyDay(current, new Map([[from, card.key]])));
              onEdited(from, card.key);
            }
            setError(undefined);
            // An edit can take the word out of the search; then focus goes to the heading.
            const shown = searchWords([card], query).active.length > 0;
            setView(shown ? { focusWord: card.key } : {});
          }}
          onCancel={() => setView({ focusWord: editing.key })}
          onArchive={() => void setArchivedTo(editing.key, true)}
        />
      ) : (
        <WordListView
          cards={cards}
          day={day}
          now={now}
          paused={paused}
          pictured={pictured}
          query={query}
          onQuery={setQuery}
          toast={view.toast}
          error={error}
          onEdit={(key) => {
            setError(undefined);
            setView({ editing: key });
          }}
          onUndo={() => view.toast && void setArchivedTo(view.toast.key, false)}
          onUnarchive={(key) => void setArchivedTo(key, false)}
          onBack={onBack}
          onDecks={() => setView({ decks: { draft: '' } })}
        />
      )}
    </div>
  );
}
