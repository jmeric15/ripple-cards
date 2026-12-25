import { isReverseKey } from '../cards/reverse';
import { readKey, writeKey, type KeyValueStore } from '../backup/lastBackup';
import type { Outcome } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import type { TodayRound } from './rounds';
import type { TypedResult } from './typing';

// Test it first asks a new word's meaning before it's taught, so one slip still shows the word was
// known: Good here, where Typing (a word already taught) grades a slip Hard. A miss saves nothing:
// the word is then taught as any new word.
const TEST_FIRST_OUTCOMES: Record<TypedResult, Outcome | undefined> = {
  right: 'alreadyKnown',
  typo: 'right',
  wrong: undefined,
};

/**
 * Test it first's grade for a meaning typed before the word was taught (a miss re-marked "I was
 * right" is a slip), or undefined when nothing is saved.
 */
export const testFirstOutcome = (result: TypedResult): Outcome | undefined =>
  TEST_FIRST_OUTCOMES[result];

// The words whose meaning Test it first showed today (a miss, Show me): a fact about this visit to
// the phone, outside the backup, so a reload never tests a just-seen word and grades it Easy.
const SHOWN = 'ripple.testFirst.shown';

/**
 * The keys Test it first showed on `dayKey`. Another day's list, or one that doesn't parse, is
 * none (the next write replaces it, so a bad item can't switch the test off); undefined when
 * storage can't be read at all.
 */
export function readShown(dayKey: string, store?: KeyValueStore): string[] | undefined {
  const text = readKey(SHOWN, store);
  if (text === undefined) return undefined;
  try {
    const stored: unknown = JSON.parse(text ?? 'null');
    const { day, keys } = (stored ?? {}) as { day?: unknown; keys?: unknown };
    const valid = day === dayKey && Array.isArray(keys) && keys.every((k) => typeof k === 'string');
    return valid ? (keys as string[]) : [];
  } catch {
    return [];
  }
}

/** Adds `key` to the words shown on `dayKey`; a refused write is ignored. */
export function markShown(dayKey: string, key: string, store?: KeyValueStore): void {
  const keys = readShown(dayKey, store) ?? [];
  if (!keys.includes(key))
    writeKey(SHOWN, JSON.stringify({ day: dayKey, keys: [...keys, key] }), store);
}

/**
 * The words Test it first asks before `round` (New words or a Keep going round): its new words in
 * order, not reverse cards (D3), not answered today and not shown. None for a review round.
 */
export const testWords = (round: TodayRound, day: DayRecord, shown: string[]): StoredCard[] =>
  round.stages
    .filter((stage) => stage.intro)
    .flatMap((stage) => stage.cards)
    .filter(
      (card) => !isReverseKey(card.key) && !(card.key in day.answered) && !shown.includes(card.key),
    );
