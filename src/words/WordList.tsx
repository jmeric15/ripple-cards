import { useRef, useState } from 'preact/hooks';
import { archiveWord, renameDeckAction } from '../cards/cardActions';
import { CardFormScreen } from '../cards/CardForm';
import { deckOf, normaliseDeckName } from '../decks/deck';
import { DecksView } from '../decks/DecksScreen';
import { useFocusOnChange } from '../design/focus';
import { Icon } from '../design/Icon';
import { LevelChip } from '../progress/LevelChip';
import { levelOf } from '../schedule/stage';
import type { DayRecord, StoredCard } from '../storage/db';
import { rekeyDay } from '../storage/rekey';
import {
  listDay,
  listFocus,
  nextReview,
  searchWords,
  withArchived,
  withSaved,
  type ListView,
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
                <span class="word-row__front">{card.front}</span>
                <span class="word-row__back">{card.back}</span>
                <span class="word-row__next">{nextReview(card, today, now)}</span>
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
}: {
  cards: StoredCard[];
  day: DayRecord | undefined;
  now: number;
  onBack: () => void;
  onEdited: (from: string, to: string) => void;
}) {
  const [cards, setCards] = useState(loaded);
  // Moved with an edit that re-keys a word, as storage moves it, so its next review stays right.
  const [day, setDay] = useState(loadedDay);
  const [query, setQuery] = useState('');
  const [view, setView] = useState<ListView>({});
  const [error, setError] = useState<string>();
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
    // Only while this rename is still open: a second tap on Save mustn't undo the first's result.
    const still = (update: ListView) =>
      setView((current) => (current.decks?.editing === from ? update : current));
    if (!result.ok) {
      still({ decks: { ...decks, refusal: result.message } });
      return;
    }
    const renamed = new Map(result.cards.map((card) => [card.key, card]));
    setCards((current) => current.map((card) => renamed.get(card.key) ?? card));
    const to = result.cards[0] ? deckOf(result.cards[0]) : normaliseDeckName(decks.draft);
    still({ decks: { draft: '', renamed: { from, to }, focusDeck: to } });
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
          onCancel={() => setView({ decks: { draft: '', focusDeck: decks.editing } })}
          onBack={() => setView({ fromDecks: true })}
        />
      ) : editing ? (
        <CardFormScreen
          card={editing}
          onSaved={(card, from) => {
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
