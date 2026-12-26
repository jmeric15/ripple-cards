import { useEffect, useState } from 'preact/hooks';
import type { CardFields } from '../storage/cards';
import type { StoredCard } from '../storage/db';
import { DeckField } from '../decks/DeckChips';
import { DEFAULT_DECK, deckKey, deckOf, isDeckName, isListedDeck } from '../decks/deck';
import { FilePicker } from '../design/FilePicker';
import { readSettings } from '../settings/settings';
import { loadPicture, readPicture, saveWord } from './cardActions';
import { PICTURE_TYPE } from './shrinkPicture';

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
  /** The picture Save would keep, as an object URL; without one, the field offers Add a picture. */
  pictureUrl?: string;
  /** A picked file is being made small: the field says so, and Save waits. */
  shrinking?: boolean;
  onPicture?: (file: File) => void;
  onRemovePicture?: () => void;
}

const ERROR_ID = 'card-form-error';
const PICTURE_LABEL_ID = 'card-form-picture';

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
  pictureUrl,
  shrinking = false,
  onPicture = () => {},
  onRemovePicture = () => {},
}: CardFormViewProps) {
  // A picture being made small holds Save and the picture buttons, never Cancel: a slow or stuck
  // decode mustn't trap the owner in the form.
  const waiting = busy || shrinking;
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
        <div class="form-field" role="group" aria-labelledby={PICTURE_LABEL_ID}>
          <span id={PICTURE_LABEL_ID}>Picture</span>
          {pictureUrl && (
            <img class="card-picture" src={pictureUrl} alt={pictureAlt(fields.back)} />
          )}
          {/* No `capture`: iPhone then offers Photo Library, Take Photo and Choose File. */}
          <FilePicker
            label={pictureUrl ? 'Replace picture' : 'Add a picture'}
            accept="image/*"
            onPick={onPicture}
            disabled={waiting}
            secondary
            describedBy={error ? ERROR_ID : undefined}
          />
          {pictureUrl && (
            <button
              type="button"
              class="btn btn--ghost"
              disabled={waiting}
              onClick={onRemovePicture}
            >
              Remove picture
            </button>
          )}
          {/* Always rendered, so iOS announces it when it fills. */}
          <p class="muted" role="status">
            {shrinking ? 'Making the picture small…' : ''}
          </p>
        </div>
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
        <button type="submit" class="btn btn--block" disabled={waiting || !isDeckName(deck)}>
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

/** The picture's alt text: what VoiceOver reads for the preview. */
export const pictureAlt = (meaning: string) =>
  meaning.trim() ? `Picture for ${meaning.trim()}` : 'Picture';

/** What the preview shows until Save: a new pick, none after Remove, else the stored picture. */
export const pictureToShow = (
  stored: ArrayBuffer | undefined,
  picked: ArrayBuffer | null | undefined,
): ArrayBuffer | undefined => (picked === undefined ? stored : (picked ?? undefined));

/**
 * What Save sends: the four text fields always (a field left blank is removed), the deck as
 * `deckToSend` says, and the picture only when it was picked (its bytes) or removed (null).
 */
export const fieldsToSave = (
  card: StoredCard | undefined,
  fields: FormFields,
  deck: string,
  picked: ArrayBuffer | null | undefined,
): CardFields => ({
  ...fields,
  deck: deckToSend(card, deck),
  ...(picked === undefined ? {} : { picture: picked }),
});

/** An object URL for `bytes` while they're shown, revoked when they change or the form closes. */
function usePictureUrl(bytes: ArrayBuffer | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!bytes) {
      setUrl(undefined);
      return;
    }
    const made = URL.createObjectURL(new Blob([bytes], { type: PICTURE_TYPE }));
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [bytes]);
  return url;
}

/** The form's starting fields: the card's, or blank. */
export const fieldsFrom = (card?: StoredCard): FormFields => ({
  front: card?.front ?? '',
  back: card?.back ?? '',
  example: card?.example ?? '',
  notes: card?.notes ?? '',
});

/**
 * Adds a word, or edits `card`, sending what `fieldsToSave` builds; a picked picture is stored only
 * when Save succeeds. A field change clears the last error.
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
  const [stored, setStored] = useState<ArrayBuffer>();
  // undefined: untouched; null: removed; bytes: a new pick.
  const [picked, setPicked] = useState<ArrayBuffer | null>();
  const [shrinking, setShrinking] = useState(false);
  const cardKey = card?.key;
  useEffect(() => {
    if (!cardKey) return;
    let open = true;
    void loadPicture(cardKey).then((bytes) => open && setStored(bytes));
    return () => {
      open = false;
    };
  }, [cardKey]);
  const pictureUrl = usePictureUrl(pictureToShow(stored, picked));
  const pick = async (file: File) => {
    setError(undefined);
    setShrinking(true);
    const result = await readPicture(file);
    setShrinking(false);
    if (result.ok) setPicked(result.bytes);
    else setError(result.message);
  };
  const save = async () => {
    if (busy || shrinking) return; // a second Return while saving, or a picture still being made
    setBusy(true);
    try {
      const result = await saveWord(fieldsToSave(card, fields, deck, picked), Date.now(), cardKey);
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
      pictureUrl={pictureUrl}
      shrinking={shrinking}
      onPicture={(file) => void pick(file)}
      onRemovePicture={() => {
        setPicked(null);
        setError(undefined);
      }}
    />
  );
}
