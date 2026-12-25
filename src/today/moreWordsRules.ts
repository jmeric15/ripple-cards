// The words behind Add words: what its line says and what Back to front can offer. Not named
// moreWords.ts: on a case-insensitive disk that clashes with MoreWords.tsx.
import { DEFAULT_DECK, deckKey, deckOf, isListedDeck, studiable } from '../decks/deck';
import type { StoredCard } from '../storage/db';

/**
 * Add words' line for the open `decks` with words: My words alone (or none) "You have no new words
 * left.", another deck alone names it, several "Your decks have no new words left."
 */
export function outLine(decks: string[]): string {
  if (decks.length > 1) return 'Your decks have no new words left.';
  const [deck = DEFAULT_DECK] = decks;
  return deckKey(deck) === deckKey(DEFAULT_DECK)
    ? 'You have no new words left.'
    : `${deck} has no new words left.`;
}

/**
 * The words Back to front would add a card for: met (scheduled), active words in open decks whose
 * Back to front is off. Only a met word gets a back-to-front card (withReverses).
 */
export const backToFrontWords = (
  cards: StoredCard[],
  paused: string[],
  reverseDecks: string[],
): number =>
  studiable(cards, paused).filter(
    (card) => !card.archived && card.schedule && !isListedDeck(reverseDecks, deckOf(card)),
  ).length;
