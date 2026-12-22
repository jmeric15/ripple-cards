import { useState } from 'preact/hooks';
import type { CardFields } from '../storage/cards';
import type { StoredCard } from '../storage/db';
import { saveWord } from './cardActions';

type FieldName = keyof CardFields;
type FormFields = Required<CardFields>;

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
        {error && (
          <p id={ERROR_ID} class="inline-alert" role="alert">
            {error}
          </p>
        )}
        <button type="submit" class="btn btn--block" disabled={busy}>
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
  onSaved,
  onCancel,
  onArchive,
}: {
  card?: StoredCard;
  /** Given the saved card and its old key if that moved; the form stays busy until a returned promise settles. */
  onSaved: (card: StoredCard, from?: string) => void | Promise<void>;
  onCancel: () => void;
  /** Archives the card being edited; an add has nothing to archive. */
  onArchive?: () => void;
}) {
  const [fields, setFields] = useState(() => fieldsFrom(card));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const save = async () => {
    if (busy) return; // a second Return while saving
    setBusy(true);
    try {
      const result = await saveWord(fields, Date.now(), card?.key);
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
    />
  );
}
