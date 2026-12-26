import { useState } from 'preact/hooks';
import type { CardFields } from '../storage/cards';
import type { StoredCard } from '../storage/db';
import { DeckField } from '../decks/DeckChips';
import { DEFAULT_DECK, deckKey, deckOf, isDeckName, isListedDeck } from '../decks/deck';
import { readSettings } from '../settings/settings';
import { saveWord } from './cardActions';

type FormFields = Required<Omit<CardFields, 'deck' | 'picture'>>;
type FieldName = keyof FormFields;

interface CardFormViewProps {
  heading: string;
  fields: FormFields;
  onField: (name: FieldName, value: string) => void;
  onSave: () => void;
  onCancel: () => void;
  /** Given, an Archive word button sits under Cancel. */
  onArchive?: () => void;
  busy: boolean;
  error?: string;
  /** The deck field's text (default My words) and the decks there are, as chips. */
  deck?: string;
  decks?: string[];
  /** The paused decks: a note shows when the deck field names one. */
  paused?: string[];
  onDeck?: (deck: string) => void;
}

const ERROR_ID = 'card-form-error';

/** Word and Meaning are the word being learnt: iOS mustn't capitalise or correct them. */
const AS_TYPED = { autocapitalize: 'off', autocorrect: 'off', spellcheck: false } as const;

/** The card form for given fields; `CardFormScreen` holds them and saves. No hooks. */
export function CardFormView({
  heading,
  fields,
  onField,
  onSave,
  onCancel,
  onArchive,
  busy,
  error,
  deck = DEFAULT_DECK,
  decks = [],
  paused = [],
  onDeck = () => {},
}: CardFormViewProps) {
  // Not disabled while busy: disabling the focused field would close the iOS keyboard on Return.
  const input = (name: FieldName) => ({
    class: 'field-input',
    value: fields[name],
    'aria-describedby': error ? ERROR_ID : undefined,
    onInput: (event: { currentTarget: { value: string } }) =>
      onField(name, event.currentTarget.value),
  });
  return (
    <section class="card-form" aria-labelledby="card-form-title">
      <h2 id="card-form-title" class="screen-title" data-focus="screen" tabIndex={-1}>
        {heading}
      </h2>
      {/* noValidate: the app's own messages, not Safari's "Fill out this field". */}
      <form
        class="card"
        noValidate
        onSubmit={(event) => {
          event.preventDefault(); // no page load: the form is the app's, not a GET
          onSave();
        }}
      >
        <label class="form-field">
          Word
          <input type="text" aria-required="true" {...AS_TYPED} {...input('front')} />
        </label>
        <label class="form-field">
          Meaning
          <input type="text" aria-required="true" {...AS_TYPED} {...input('back')} />
        </label>
        <label class="form-field">
          Example
          <input type="text" {...input('example')} />
        </label>
        <label class="form-field">
          Notes
          <textarea rows={3} {...input('notes')} />
        </label>
        <DeckField
          value={deck}
          decks={decks}
          describedBy={error ? ERROR_ID : undefined}
          onInput={onDeck}
        />
        {isListedDeck(paused, deck) && (
          <p class="muted">This deck is paused: its words wait until you switch it back on.</p>
        )}
        {error && (
          <p id={ERROR_ID} class="inline-alert" role="alert">
            {error}
          </p>
        )}
        <button type="submit" class="btn btn--block" disabled={busy || !isDeckName(deck)}>
          Save
        </button>
        <button type="button" class="btn btn--ghost btn--block" disabled={busy} onClick={onCancel}>
          Cancel
        </button>
        {onArchive && (
          <button
            type="button"
            class="btn btn--ghost btn--block"
            disabled={busy}
            onClick={onArchive}
          >
            Archive word
          </button>
        )}
      </form>
    </section>
  );
}

/**
 * The deck the form sends: a new word's always; an edited word's only when the field names another
 * deck, so an edit that leaves it alone never refiles the word (say, after a rename elsewhere).
 */
export const deckToSend = (card: StoredCard | undefined, deck: string): string | undefined =>
  card && deckKey(deck) === deckKey(deckOf(card)) ? undefined : deck;

/** The form's starting fields: the card's, or blank. */
export const fieldsFrom = (card?: StoredCard): FormFields => ({
  front: card?.front ?? '',
  back: card?.back ?? '',
  example: card?.example ?? '',
  notes: card?.notes ?? '',
});

/**
 * Adds a word, or edits `card`. Always sends all four fields, so a field left blank is removed.
 * A field change clears the last error.
 */
export function CardFormScreen({
  card,
  decks,
  onSaved,
  onCancel,
  onArchive,
}: {
  card?: StoredCard;
  /** The decks there are (deckNames), offered as chips under the Deck field. */
  decks: string[];
  /** Given the saved card and its old key if that moved; the form stays busy until a returned promise settles. */
  onSaved: (card: StoredCard, from?: string) => void | Promise<void>;
  onCancel: () => void;
  /** Archives the card being edited; an add has nothing to archive. */
  onArchive?: () => void;
}) {
  const [fields, setFields] = useState(() => fieldsFrom(card));
  const [deck, setDeck] = useState(() => (card ? deckOf(card) : DEFAULT_DECK));
  const [paused] = useState(() => readSettings().pausedDecks);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const save = async () => {
    if (busy) return; // a second Return while saving
    setBusy(true);
    try {
      const result = await saveWord(
        { ...fields, deck: deckToSend(card, deck) },
        Date.now(),
        card?.key,
      );
      if (result.ok) await onSaved(result.card, result.from);
      else setError(result.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <CardFormView
      heading={card ? 'Edit word' : 'Add a word'}
      fields={fields}
      onField={(name, value) => {
        setFields((current) => ({ ...current, [name]: value }));
        setError(undefined);
      }}
      onSave={() => void save()}
      onCancel={onCancel}
      onArchive={card && onArchive}
      busy={busy}
      error={error}
      deck={deck}
      decks={decks}
      paused={paused}
      onDeck={(name) => {
        setDeck(name);
        setError(undefined);
      }}
    />
  );
}
