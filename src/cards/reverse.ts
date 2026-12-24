// Back-to-front cards: a word's reverse direction (its back asked, its front answered). Never a
// stored card: it is derived from the forward card, whose `reverse` field keeps its progress, so
// an edit, archive, deck move or re-key of the word carries both directions at once.
import { deckOf, isListedDeck } from '../decks/deck';
import type { StoredCard } from '../storage/db';
import { withoutUndefined } from '../storage/merge';

const REVERSE_PREFIX = 'rev:';

/** The reverse card's key for a forward card key. Real keys start "id:" or "front:", so it can't clash. */
export const reverseKey = (key: string): string => REVERSE_PREFIX + key;

/** Whether `key` is a reverse card's. */
export const isReverseKey = (key: string): boolean => key.startsWith(REVERSE_PREFIX);

/** The forward card's key, for a key of either direction. */
export const baseKeyOf = (key: string): string =>
  isReverseKey(key) ? key.slice(REVERSE_PREFIX.length) : key;

/**
 * The reverse card of `card`: its back asked and its front answered, with the reverse direction's
 * own schedule and best level. Never stored: an answer is written back through foldReverse.
 */
export function reverseOf(card: StoredCard): StoredCard {
  // Field by field, so nothing stray in `reverse` (a hand-edited backup) can change its key.
  const { tags, deck, archived, createdAt, example, notes, reverse } = card;
  return withoutUndefined({
    key: reverseKey(card.key),
    front: card.back,
    back: card.front,
    ...{ example, notes, tags, deck, archived, createdAt },
    schedule: reverse?.schedule,
    best: reverse?.best,
  });
}

/**
 * The forward card `base` with the reverse card `answered`'s progress, ready to store; with none
 * (an undo back to before its first answer), without the field.
 */
export function foldReverse(base: StoredCard, answered: StoredCard): StoredCard {
  const forward = { ...base };
  delete forward.reverse;
  if (!answered.schedule && answered.best === undefined) return forward;
  return {
    ...forward,
    reverse: withoutUndefined({ schedule: answered.schedule, best: answered.best }),
  };
}

/**
 * `cards`, then the reverse card of each one in a deck listed in `reverseDecks` whose forward card
 * has been met (has a schedule), so a word is never first seen back to front.
 */
export function withReverses(cards: StoredCard[], reverseDecks: string[]): StoredCard[] {
  if (reverseDecks.length === 0) return cards;
  const reverses = cards
    .filter((card) => card.schedule && isListedDeck(reverseDecks, deckOf(card)))
    .map(reverseOf);
  return [...cards, ...reverses];
}
