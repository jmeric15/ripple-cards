// Back-to-front cards: a word's reverse direction (its back asked, its front answered). Never a
// stored card: it is derived from the forward card, whose `reverse` field keeps its progress, so
// an edit, archive, deck move or re-key of the word carries both directions at once.
import { deckOf, isListedDeck, studiable } from '../decks/deck';
import type { CardSide, StoredCard } from '../storage/db';
import { withoutUndefined } from '../storage/merge';

const REVERSE_PREFIX = 'rev:';

/** The reverse card's key for a forward card key. Real keys start "id:" or "front:", so it can't clash. */
export const reverseKey = (key: string): string => REVERSE_PREFIX + key;

/** Whether `key` is a reverse card's. */
export const isReverseKey = (key: string): boolean => key.startsWith(REVERSE_PREFIX);

/** Which field of its stored word a study card's back is: a reverse card's back is the word's front. */
export const backSide = (key: string): CardSide => (isReverseKey(key) ? 'front' : 'back');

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

/** The open day's cards: those of unpaused decks, with their reverses (withReverses). */
export const openCardsOf = (
  cards: StoredCard[],
  paused: string[],
  reverseDecks: string[],
): StoredCard[] => withReverses(studiable(cards, paused), reverseDecks);

/**
 * The card a day key studies, from the stored card under baseKeyOf(key): that card itself for a
 * forward key; for a reverse key its reverseOf while withReverses would offer it (met, in a listed
 * deck), else undefined, as for a card no longer stored.
 */
export function studyCardOf(
  base: StoredCard | undefined,
  key: string,
  reverseDecks: string[],
): StoredCard | undefined {
  if (!base || !isReverseKey(key)) return base;
  // withReverses lists the cards first, then the reverses it offers: [1] is base's, if offered.
  return withReverses([base], reverseDecks)[1];
}

/**
 * The record to store for the stored card `base` after its day card `updated` (an answer or an
 * undo): `updated` itself for a forward card, `base` with its reverse progress (foldReverse) for a
 * reverse one. Throws if `base` is a reverse card: one is never stored.
 */
export function storedForm(base: StoredCard, updated: StoredCard): StoredCard {
  if (isReverseKey(base.key)) throw new Error(`reverse card "${base.key}" can't be stored`);
  return isReverseKey(updated.key) ? foldReverse(base, updated) : updated;
}

/**
 * The word a day card asks about: itself, or a reverse card turned back. Edit word's form reads its
 * fields, deck and key; a round reads its meaning for a picture's alt text. A reverse card's
 * schedule and best stay its own, so don't read them here.
 */
export const wordOf = (card: StoredCard): StoredCard =>
  isReverseKey(card.key)
    ? { ...card, key: baseKeyOf(card.key), front: card.back, back: card.front }
    : card;
