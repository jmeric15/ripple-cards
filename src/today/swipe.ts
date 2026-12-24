import { isReverseKey } from '../cards/reverse';
import { deckKey, deckOf } from '../decks/deck';
import type { StoredCard } from '../storage/db';
import { answerKeys, sameKey } from './choice';

// Normalising every back is the cost of a false-meaning check on each Today render: once per card
// object.
const keysByCard = new WeakMap<StoredCard, string[]>();
function meaningsOf(word: StoredCard): string[] {
  let keys = keysByCard.get(word);
  if (!keys) keysByCard.set(word, (keys = answerKeys(word.back)));
  return keys;
}

/** Whether `other`'s back is a false meaning for a word with these right answers: not a reverse
 * card's (a word, not a meaning) and sharing no answer. */
const isFalse = (right: Set<string>) => (other: StoredCard) =>
  !isReverseKey(other.key) && !meaningsOf(other).some((meaning) => right.has(meaning));

/** The answers right for `word`: its own and every same-front word's in `words`. */
function rightMeanings(word: StoredCard, words: StoredCard[]): Set<string> {
  const front = sameKey(word.front);
  const sameFront = words.filter((w) => sameKey(w.front) === front);
  return new Set([word, ...sameFront].flatMap(meaningsOf));
}

/** Whether `words` holds a meaning false for `word` (stops at the first). */
export const hasFalseMeaning = (word: StoredCard, words: StoredCard[]): boolean =>
  words.some(isFalse(rightMeanings(word, words)));

/** A meaning false for `word` ("bank" twice counts as one word), the same deck's first. */
export function falseMeaning(word: StoredCard, words: StoredCard[], random: () => number) {
  const others = words.filter(isFalse(rightMeanings(word, words)));
  const deck = deckKey(deckOf(word));
  const sameDeck = others.filter((w) => deckKey(deckOf(w)) === deck);
  const from = sameDeck.length > 0 ? sameDeck : others;
  return from.length > 0 ? from[Math.floor(random() * from.length)].back : undefined;
}
