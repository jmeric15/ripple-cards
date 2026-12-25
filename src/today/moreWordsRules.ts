// The words behind Add words: when the open decks are out, what its line says and what Back to
// front can offer. Not named moreWords.ts: on a case-insensitive disk that clashes with MoreWords.tsx.
import { isReverseKey } from '../cards/reverse';
import { DEFAULT_DECK, deckKey, deckOf, isListedDeck, studiable } from '../decks/deck';
import type { DayRecord, StoredCard } from '../storage/db';
import { waitingNew } from './rounds';

/**
 * Whether the open decks have no new words left: the open cards (`open`, reverses included) hold an
 * active word, and no new card in either direction waits beyond the day's lists. Today's own new
 * words, still unanswered, don't count: once they're met nothing is left. No day, no notice.
 */
export const newWordsOut = (day: DayRecord | undefined, open: StoredCard[]): boolean =>
  day !== undefined &&
  open.some((card) => !card.archived && !isReverseKey(card.key)) &&
  waitingNew(day, open).length === 0;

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
