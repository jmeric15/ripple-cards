import { STARTER_DECKS, type StarterDeck } from './starterDecks';

/** The bundled decks, one button each: a stranger's one tap to a first round. No hooks, so tests
 * can call it as a function. */
export function StarterDecksCard({
  busy,
  onAdd,
}: {
  busy?: boolean;
  onAdd: (deck: StarterDeck) => void;
}) {
  return (
    <section class="card import-card deck-card" aria-labelledby="decks-title">
      <h3 id="decks-title">Start with a deck</h3>
      {STARTER_DECKS.map((deck) => {
        const count = `${deck.cards.length} cards`;
        return (
          <button
            key={deck.id}
            type="button"
            class="btn btn--secondary btn--block deck-button"
            aria-label={`${deck.name}, ${count}`}
            disabled={busy}
            onClick={() => onAdd(deck)}
          >
            {deck.name}
            <span class="deck-button__count">{count}</span>
          </button>
        );
      })}
    </section>
  );
}
