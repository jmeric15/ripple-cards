import { DECK_RULE, deckNames, inDeck, isDeckName } from './deck';
import { Icon } from '../design/Icon';
import { plural } from '../import/ImportScreen';
import type { StoredCard } from '../storage/db';

interface DecksViewProps {
  cards: StoredCard[];
  /** The deck whose rename is open. */
  editing?: string;
  /** The rename field's text. */
  draft: string;
  /** Why the last Save was refused, shown under the field. */
  refusal?: string;
  /** The last rename, for the status line. */
  renamed?: { from: string; to: string };
  onRename: (deck: string) => void;
  onDraft: (text: string) => void;
  onSave: () => void;
  onCancel: () => void;
  onBack: () => void;
}

/** Every deck with its word count and a Rename button; the Word list screen holds the state. */
export function DecksView(props: DecksViewProps) {
  const { cards, editing, renamed, onRename, onBack } = props;
  return (
    <section class="decks">
      <h2 class="screen-title" data-focus="screen" tabIndex={-1}>
        Decks
      </h2>
      {/* Always rendered, so iOS announces it when it fills. */}
      <p class="muted" role="status">
        {renamed && `Renamed ${renamed.from} to ${renamed.to}.`}
      </p>
      <ul class="deck-rows">
        {deckNames(cards).map((deck) => {
          const active = cards.filter((card) => !card.archived && inDeck(card, deck)).length;
          return (
            <li key={deck} class="card deck-row">
              <span class="deck-row__name">{deck}</span>
              <span class="deck-row__count muted">{plural(active, 'word')}</span>
              <button
                type="button"
                class="btn btn--ghost"
                aria-label={`Rename ${deck}`}
                data-focus="rename"
                data-deck={deck}
                onClick={() => onRename(deck)}
              >
                Rename
              </button>
              {editing === deck && <RenameForm {...props} />}
            </li>
          );
        })}
      </ul>
      <button type="button" class="btn btn--ghost btn--block" onClick={onBack}>
        <Icon name="arrow-left" />
        Back
      </button>
    </section>
  );
}

function RenameForm({ draft, refusal, onDraft, onSave, onCancel }: DecksViewProps) {
  const valid = isDeckName(draft);
  return (
    <div class="deck-rename">
      <label class="deck-field">
        New name
        <input
          type="text"
          value={draft}
          aria-invalid={!valid || refusal !== undefined}
          onInput={(event) => onDraft(event.currentTarget.value)}
        />
      </label>
      {(refusal ?? (!valid && DECK_RULE)) && (
        <p class="inline-alert" role="alert">
          {refusal ?? DECK_RULE}
        </p>
      )}
      <button type="button" class="btn" disabled={!valid} onClick={onSave}>
        Save
      </button>
      <button type="button" class="btn btn--ghost" onClick={onCancel}>
        Cancel
      </button>
    </div>
  );
}
