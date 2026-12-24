import { DECK_RULE, deckNames, inDeck, isDeckName, isListedDeck, type PauseAction } from './deck';
import { Icon } from '../design/Icon';
import { Switch } from '../design/Switch';
import { plural } from '../import/ImportScreen';
import type { StoredCard } from '../storage/db';
import type { SharedDeck } from '../words/words';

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
  /** The last deck shared as a CSV, for the status line. */
  shared?: SharedDeck;
  onRename: (deck: string) => void;
  onDraft: (text: string) => void;
  onSave: () => void;
  onCancel: () => void;
  onBack: () => void;
  /** The paused decks (Settings.pausedDecks). */
  paused: string[];
  /** The last pause change, for the status line. */
  lastPause?: PauseAction;
  /** Why the last change couldn't be saved. */
  error?: string;
  onPause: (deck: string) => void;
  /** The decks asked back to front too (Settings.reverseDecks). */
  reverse: string[];
  /** New cards per day: at 0 no new back-to-front card joins, and the note says so. */
  newPerDay: number;
  /** The deck whose Back to front switch changed last, for the status line. */
  lastReverse?: string;
  onReverse: (deck: string) => void;
  onOnly: (deck: string) => void;
  onAll: () => void;
  /** Share as CSV: the deck's active words through the share sheet (see deckCsv). */
  onShare: (deck: string) => void;
}

function sharedLine({ deck, how }: SharedDeck): string {
  return how === 'shared' ? `Shared ${deck}.` : `Saved ${deck}.csv to Downloads.`;
}

/** What the status line says after a pause change, read against the paused decks after it. */
function pauseLine(action: PauseAction, isPaused: (deck: string) => boolean): string {
  if (action.kind === 'all') return 'All decks are back in your days.';
  if (action.kind === 'only') return `Studying only ${action.deck}.`;
  return isPaused(action.deck) ? `Paused ${action.deck}.` : `${action.deck} is back in your days.`;
}

/** At 0 new cards a day no new back-to-front card joins, so the line doesn't promise more reviews. */
function reverseLine(deck: string, on: boolean, newPerDay: number): string {
  if (!on) return `Back to front off for ${deck}.`;
  const cost = newPerDay === 0 ? '' : ' In time, about doubles its reviews.';
  return `Back to front on for ${deck}.${cost}`;
}

/** What a deck asked back to front does, under its row. */
const reverseNote = (newPerDay: number) =>
  newPerDay === 0
    ? 'New cards per day is 0, so no new back-to-front cards join.'
    : "Words you've met here also come back to front, new ones once every word not yet met, in all your decks, has come up. In time, about doubles this deck's reviews.";

/** Every deck with its word count and a Rename button; the Word list screen holds the state. */
export function DecksView(props: DecksViewProps) {
  const { cards, editing, renamed, shared, onRename, onBack, lastPause, error } = props;
  const decks = deckNames(cards);
  const isPaused = (deck: string) => isListedDeck(props.paused, deck);
  const isReverse = (deck: string) => isListedDeck(props.reverse, deck);
  // The newest action speaks: each clears the others, and a share or rename outranks a switch.
  let status = lastPause && pauseLine(lastPause, isPaused);
  if (props.lastReverse)
    status = reverseLine(props.lastReverse, isReverse(props.lastReverse), props.newPerDay);
  if (renamed) status = `Renamed ${renamed.from} to ${renamed.to}.`;
  if (shared) status = sharedLine(shared);
  return (
    <section class="decks">
      <h2 class="screen-title" data-focus="screen" tabIndex={-1}>
        Decks
      </h2>
      {/* Always rendered, so iOS announces it when it fills. */}
      <p class="muted" role="status">
        {status}
      </p>
      {error && (
        <p class="inline-alert" role="alert">
          {error}
        </p>
      )}
      <ul class="deck-rows">
        {decks.map((deck, index) => {
          const active = cards.filter((card) => !card.archived && inDeck(card, deck)).length;
          const paused = isPaused(deck);
          const reverse = isReverse(deck);
          // By index: a deck name may hold spaces, which would split an aria-describedby list.
          const noteId = `reverse-note-${index}`;
          return (
            <li key={deck} class="card deck-row">
              <span class="deck-row__name">{deck}</span>
              <span class="deck-row__count muted">
                {plural(active, 'word') +
                  (paused ? ' · Paused' : '') +
                  (reverse ? ' · Back to front' : '')}
              </span>
              <span class="deck-row__toggle">
                <span class="deck-row__pause" aria-hidden="true">
                  Pause
                </span>
                <Switch
                  checked={paused}
                  label={`Pause ${deck}`}
                  data={{ 'data-focus': 'pause', 'data-deck': deck }}
                  onChange={() => props.onPause(deck)}
                />
              </span>
              <span class="deck-row__toggle">
                <span class="deck-row__reverse" aria-hidden="true">
                  Back to front
                </span>
                <Switch
                  checked={reverse}
                  label={`Back to front for ${deck}`}
                  describedBy={reverse ? noteId : undefined}
                  data={{ 'data-focus': 'reverse', 'data-deck': deck }}
                  onChange={() => props.onReverse(deck)}
                />
              </span>
              {decks.length > 1 && (
                <button
                  type="button"
                  class="btn btn--ghost"
                  aria-label={`Study only ${deck}`}
                  data-focus="only"
                  data-deck={deck}
                  onClick={() => props.onOnly(deck)}
                >
                  Study only this deck
                </button>
              )}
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
              {active > 0 && (
                <button
                  type="button"
                  class="btn btn--ghost"
                  aria-label={`Share ${deck} as CSV`}
                  data-focus="share"
                  data-deck={deck}
                  onClick={() => props.onShare(deck)}
                >
                  Share as CSV
                </button>
              )}
              {editing === deck && <RenameForm {...props} />}
              {reverse && (
                <p class="deck-row__note muted" id={noteId}>
                  {reverseNote(props.newPerDay)}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {decks.some(isPaused) && (
        <button type="button" class="btn btn--secondary btn--block" onClick={props.onAll}>
          Study all decks
        </button>
      )}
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
