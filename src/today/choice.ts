import type { Outcome } from '../schedule/scheduler';
import type { StoredCard } from '../storage/db';

/** Options in a multiple-choice question: the right back and three from other cards. */
export const CHOICE_COUNT = 4;

/** A right pick taking longer than this (from when the options appear) counts as Hard. */
export const SLOW_MS = 10_000;

/**
 * The outcome of a pick. A negative or NaN time (the clock was set back) counts as on time,
 * since a slow verdict would wrongly push the card sooner.
 */
export function choiceOutcome(correct: boolean, elapsedMs: number): Outcome {
  if (!correct) return 'wrong';
  return elapsedMs > SLOW_MS ? 'slow' : 'right';
}

/** Two backs are the same answer when they match after trimming, NFC and case-folding. */
const sameKey = (back: string) => back.trim().normalize('NFC').toLowerCase();

/** The distinct backs of the active cards, each in the spelling first seen. */
export function backPool(cards: StoredCard[]): string[] {
  const byKey = new Map<string, string>();
  for (const card of cards) {
    if (!card.archived && !byKey.has(sameKey(card.back))) byKey.set(sameKey(card.back), card.back);
  }
  return [...byKey.values()];
}

export type Game = 'choice' | 'flip';

/** Multiple choice needs a deck with CHOICE_COUNT distinct backs; with fewer, every card flips. */
export function gameFor(pool: string[]): Game {
  return pool.length >= CHOICE_COUNT ? 'choice' : 'flip';
}

/** `answer` is the index of the right option. */
export type Question = { kind: 'flip' } | { kind: 'choice'; options: string[]; answer: number };

/**
 * The question for `card`. Seeded (by day and card), so the options survive re-renders, Stop and a
 * restart; a re-ask shows the same options in a fresh order, so a remembered position doesn't help.
 */
export function questionFor(
  card: StoredCard,
  pool: string[],
  seed: string,
  reask: boolean,
): Question {
  if (gameFor(pool) === 'flip') return { kind: 'flip' };
  const others = pool.filter((back) => sameKey(back) !== sameKey(card.back));
  const distractors = shuffle(others, seededRandom(seed)).slice(0, CHOICE_COUNT - 1);
  const options = shuffle([card.back, ...distractors], seededRandom(`${seed}|order|${reask}`));
  return { kind: 'choice', options, answer: options.indexOf(card.back) };
}

/** A repeatable source of numbers in [0, 1) for `seed`: an FNV-1a hash feeding mulberry32. */
export function seededRandom(seed: string): () => number {
  let state = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) state = Math.imul(state ^ seed.charCodeAt(i), 0x01000193);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A shuffled copy of `items` (Fisher–Yates). */
function shuffle<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
