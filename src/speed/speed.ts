import { isReverseKey } from '../cards/reverse';
import { deckKey, deckOf } from '../decks/deck';
import { bestLevel } from '../schedule/stage';
import type { StoredCard } from '../storage/db';
import { answerKeys, sameKey } from '../today/choice';

/** How long a Speed round lasts. */
export const SPEED_MS = 60_000;
/** After an answer, taps are ignored this long, so a double tap counts once. */
export const FEEDBACK_MS = 300;
/** Fewer known words than this and the round repeats itself too much to offer. */
export const SPEED_MIN_WORDS = 4;
/** The level a word has reached once answered right at least once (Recognise). */
const KNOWN_LEVEL = 2;

/** One Speed card: "front means meaning", true or false. */
export interface SpeedCard {
  key: string;
  front: string;
  meaning: string;
  truth: boolean;
}

export interface SpeedScore {
  right: number;
  answered: number;
}

/** Words already known: answered right at least once, one direction (the stored word). */
export const speedWords = (cards: StoredCard[]): StoredCard[] =>
  cards.filter(
    (card) => !card.archived && !isReverseKey(card.key) && bestLevel(card) >= KNOWN_LEVEL,
  );

/** How far the card is dragged, either way, to answer. */
export const SWIPE_PX = 80;

/** A drag of `dx` px: right far enough says True, left False, less says nothing. */
export function swipeSaid(dx: number): boolean | undefined {
  if (dx >= SWIPE_PX) return true;
  if (dx <= -SWIPE_PX) return false;
  return undefined;
}

/** Seconds-left marks VoiceOver is told of. */
const HALF_MINUTE_MS = 30_000;
const LAST_SECONDS_MS = 10_000;

/** Enough known words, and a false card possible for one of them (falseMeanings' own rule). */
export const canSpeed = (words: StoredCard[]): boolean =>
  words.length >= SPEED_MIN_WORDS && words.some((word) => falseMeanings(word, words).length > 0);

// Normalising every back is the cost of canSpeed on each Today render: once per card object.
const keysByCard = new WeakMap<StoredCard, string[]>();
function meaningsOf(word: StoredCard): string[] {
  let keys = keysByCard.get(word);
  if (!keys) keysByCard.set(word, (keys = answerKeys(word.back)));
  return keys;
}

/** The words whose meaning is false for `word`: sharing no answer with it or a same-front word. */
function falseMeanings(word: StoredCard, words: StoredCard[]): StoredCard[] {
  const front = sameKey(word.front);
  const right = new Set(words.filter((w) => sameKey(w.front) === front).flatMap(meaningsOf));
  return words.filter((w) => !meaningsOf(w).some((meaning) => right.has(meaning)));
}

/** A meaning false for `word` ("bank" twice counts as one word), the same deck's first. */
function falseMeaning(word: StoredCard, words: StoredCard[], random: () => number) {
  const others = falseMeanings(word, words);
  const deck = deckKey(deckOf(word));
  const sameDeck = others.filter((w) => deckKey(deckOf(w)) === deck);
  const from = sameDeck.length > 0 ? sameDeck : others;
  return from.length > 0 ? from[Math.floor(random() * from.length)].back : undefined;
}

/** The next card: a word (not `previous` again), true half the time, else a false meaning. */
export function dealSpeed(words: StoredCard[], random: () => number, previous?: string): SpeedCard {
  const choices = words.length > 1 ? words.filter((word) => word.key !== previous) : words;
  const word = choices[Math.floor(random() * choices.length)];
  const wrong = random() < 0.5 ? undefined : falseMeaning(word, words, random);
  return {
    key: word.key,
    front: word.front,
    meaning: wrong ?? word.back,
    truth: wrong === undefined,
  };
}

/** The score after saying `said` ("true" or "false") to `card`. */
export function speedAnswer(score: SpeedScore, card: SpeedCard, said: boolean) {
  const right = said === card.truth;
  return { right, score: { right: score.right + (right ? 1 : 0), answered: score.answered + 1 } };
}

/** Milliseconds left of a round started at `startedAt`, never below 0. */
export const timeLeft = (startedAt: number, now: number): number =>
  Math.max(0, SPEED_MS - (now - startedAt));

/** What VoiceOver is told of the time: once each, as the text changes. */
export function timeNote(left: number): string | undefined {
  if (left === 0) return "Time's up";
  if (left <= LAST_SECONDS_MS) return '10 seconds left';
  if (left <= HALF_MINUTE_MS) return '30 seconds left';
  return undefined;
}
