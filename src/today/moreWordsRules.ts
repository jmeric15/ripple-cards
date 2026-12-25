// The words behind Add words: when the open decks are out, what its line says and what Back to
// front can offer. Not named moreWords.ts: on a case-insensitive disk that clashes with MoreWords.tsx.
import { isReverseKey } from '../cards/reverse';
import { DEFAULT_DECK, deckKey, deckOf, isListedDeck, studiable } from '../decks/deck';
import { progressDecks } from '../decks/DeckChips';
import type { DayRecord, StoredCard } from '../storage/db';
import { waitingNew } from './rounds';

/**
 * Whether the open decks have no new words left: the open cards (`open`, reverses included) hold an
 * active word, no new card in either direction waits beyond the day's lists, and no word still to
 * meet in a `reverseDecks` deck will bring a back-to-front card once it's met. Today's own new
 * words, still unanswered, don't count otherwise: once they're met nothing is left. No day, no notice.
 */
export function newWordsOut(
  day: DayRecord | undefined,
  open: StoredCard[],
  reverseDecks: string[],
): boolean {
  if (!day) return false;
  const words = open.filter((card) => !card.archived && !isReverseKey(card.key));
  const reverseToCome = words.some(
    (card) => !card.schedule && isListedDeck(reverseDecks, deckOf(card)),
  );
  return words.length > 0 && !reverseToCome && waitingNew(day, open).length === 0;
}

/** The open decks with words, in Decks order: the decks the notice and Add words name. */
export const openDecks = (cards: StoredCard[], paused: string[]): string[] =>
  progressDecks(studiable(cards, paused));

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
