import { addDays, localKeyStart } from '../schedule/day';
import { buildDailyQueue } from '../schedule/queue';
import { queueKeys, type DayRecord, type DaysCursor, type StoredCard } from '../storage/db';
import { liveCards, todayProgress } from './session';

/**
 * Whether a day counts for the streak: stored as complete, or every live card in its queue
 * answered. So an import that archives all of a day's unanswered cards completes it, as the
 * checklist already shows (a re-keyed card keeps its place under its new key); an empty queue
 * (nothing due or new) is complete.
 */
export function dayComplete(day: DayRecord, cards: StoredCard[]): boolean {
  return day.complete === true || todayProgress(day, liveCards(queueKeys(day), cards)).complete;
}

/**
 * Empty, complete records for the days between the latest record before `todayKey` and today
 * that had nothing due or new, each judged by its own queue; a day with something left stays
 * without a record (missed). Those are the gap's first days: a day's reviews only grow with the
 * day, and its new cards are the same each day unless a backlog holds them back, which takes
 * reviews. Call it only when building today's record: nothing has been answered since the last
 * record, so the cards' schedules are still what they were on those days. (An answer given on a
 * gap day without a fresh load, the app left open past midnight, can make that day look idle.)
 * Cards imported before today's first load count as new there, and a long idle gap writes one
 * small record per day.
 */
export async function idleGapDays(
  days: DaysCursor,
  todayKey: string,
  cards: StoredCard[],
  newPerDay: number,
): Promise<DayRecord[]> {
  const last = await days.openCursor(IDBKeyRange.upperBound(todayKey, true), 'prev');
  if (!last) return [];
  const gap: DayRecord[] = [];
  for (let key = addDays(last.key, 1); key < todayKey; key = addDays(key, 1)) {
    const { reviews, newCards } = buildDailyQueue(cards, localKeyStart(key), newPerDay);
    if (reviews.length > 0 || newCards.length > 0) break;
    gap.push({ day: key, reviews: [], newCards: [], answered: {}, complete: true });
  }
  return gap;
}

/** A run of consecutive complete days: its last day's key and how many days it holds. */
export interface CompleteRun {
  end: string;
  length: number;
}

/**
 * Runs of consecutive complete days in `days` (sorted by key), oldest first. A record dated after
 * `todayKey` (clock set back) is ignored, and an unfinished today neither counts nor breaks a run;
 * a missing day or an unfinished past day ends one. The one streak walk: today's streak and the
 * best streak both read it.
 */
export function completeRuns(
  days: DayRecord[],
  cards: StoredCard[],
  todayKey: string,
): CompleteRun[] {
  const runs: CompleteRun[] = [];
  for (const day of days) {
    if (day.day > todayKey || !dayComplete(day, cards)) continue;
    const last = runs.at(-1);
    if (last && addDays(last.end, 1) === day.day)
      runs[runs.length - 1] = { end: day.day, length: last.length + 1 };
    else runs.push({ end: day.day, length: 1 });
  }
  return runs;
}

/**
 * Today's streak: the run of complete days ending today, or yesterday while today is unfinished;
 * 0 once a day has been missed.
 */
export function currentStreak(days: DayRecord[], cards: StoredCard[], todayKey: string): number {
  const last = completeRuns(days, cards, todayKey).at(-1);
  return last && last.end >= addDays(todayKey, -1) ? last.length : 0;
}
