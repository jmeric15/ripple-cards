import { isReverseKey } from '../cards/reverse';
import { bestLevel } from '../schedule/stage';
import type { StoredCard } from '../storage/db';
import { falseMeaning, hasFalseMeaning } from '../today/swipe';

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

/** Seconds-left marks VoiceOver is told of. */
const HALF_MINUTE_MS = 30_000;
const LAST_SECONDS_MS = 10_000;

/** Enough known words, and a false card possible for one of them. */
export const canSpeed = (words: StoredCard[]): boolean =>
  words.length >= SPEED_MIN_WORDS && words.some((word) => hasFalseMeaning(word, words));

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
