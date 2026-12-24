// Per-deck progress: Today's Your words card and Stats show All or one deck. No hooks here: the
// screens that own state hold the choice, and view tests call these components outside a render.
import type { StoredCard } from '../storage/db';
import { deckKey, deckNames, inDeck } from './deck';

/** The decks progress can show: those with an active card (an archived-only deck counts nothing). */
export const progressDecks = (cards: StoredCard[]): string[] =>
  deckNames(cards.filter((card) => !card.archived));

/**
 * The decks to offer, the chosen deck in its current spelling (undefined = All, also when the
 * chosen deck has no active card any more: renamed, emptied or archived) and the cards it shows.
 */
export function deckShown(cards: StoredCard[], chosen: string | undefined) {
  const decks = progressDecks(cards);
  const deck = chosen === undefined ? undefined : decks.find((d) => deckKey(d) === deckKey(chosen));
  const shown = deck === undefined ? cards : cards.filter((card) => inDeck(card, deck));
  return { decks, chosen: deck, shown };
}

/** All, then each deck, as toggle chips; nothing with fewer than two decks. */
export function DeckChips(props: {
  decks: string[];
  chosen: string | undefined;
  onChoose: (deck: string | undefined) => void;
}) {
  if (props.decks.length < 2) return null;
  const chips = [undefined, ...props.decks];
  return (
    <div class="deck-choices" role="group" aria-label="Deck">
      {chips.map((deck) => (
        <DeckChip
          key={deck ?? ''}
          label={deck ?? 'All'}
          pressed={deck === props.chosen}
          onClick={() => props.onChoose(deck)}
        />
      ))}
    </div>
  );
}

/** A deck choice: filled when pressed, outlined otherwise, so the choice shows at a glance. */
export function DeckChip(props: {
  label: string;
  pressed: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      class={props.pressed ? 'btn btn--secondary' : 'btn btn--ghost'}
      aria-pressed={props.pressed}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      {props.label}
    </button>
  );
}
