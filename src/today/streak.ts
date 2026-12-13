import { addDays, localDayStart } from '../schedule/day';
import { queueKeys, type DayRecord, type DaysStore, type StoredCard } from '../storage/db';
import { liveCards, todayProgress } from './session';

/**
 * Whether a day counts for the streak: stored as complete, or every live card in its queue
 * answered. So an import that archives or re-keys all of a day's unanswered cards completes it,
 * as the checklist already shows; an empty queue (nothing due or new) is complete.
 */
export function dayComplete(day: DayRecord, cards: StoredCard[]): boolean {
  return day.complete === true || todayProgress(day, liveCards(queueKeys(day), cards)).complete;
}

/**
 * Empty, complete records for the days between the latest record before `todayKey` and today,
 * when every one of them had nothing due or new; otherwise none (the gap breaks the streak).
 * Call it only when building today's record: nothing has been answered since the last record, so
 * the cards' schedules are still what they were on those days. Cards imported before today's
 * first load count as new there, and a long idle gap writes one small record per day.
 */
export async function idleGapDays(
  days: DaysStore,
  todayKey: string,
  cards: StoredCard[],
  now: number,
): Promise<DayRecord[]> {
  const last = await days.openCursor(IDBKeyRange.upperBound(todayKey, true), 'prev');
  const start = localDayStart(now);
  // A "0 new cards per day" setting (PR 13) must stop new cards counting against an idle gap.
  const idle = cards.every(
    (card) => card.archived || (card.schedule && card.schedule.due >= start),
  );
  if (!last || !idle) return [];
  const gap: DayRecord[] = [];
  for (let key = addDays(last.key, 1); key < todayKey; key = addDays(key, 1)) {
    gap.push({ day: key, reviews: [], newCards: [], answered: {}, complete: true });
  }
  return gap;
}

/**
 * The number of consecutive complete days ending today, read newest first and stopping at the
 * first gap or unfinished day. An unfinished today neither counts nor breaks the run; a record
 * dated after today (clock set back) is ignored.
 */
export async function readStreak(
  days: DaysStore,
  todayKey: string,
  cards: StoredCard[],
): Promise<number> {
  let streak = 0;
  let expected = todayKey;
  let cursor = await days.openCursor(IDBKeyRange.upperBound(todayKey), 'prev');
  for (; cursor; cursor = await cursor.continue()) {
    const complete = dayComplete(cursor.value, cards);
    if (cursor.key === todayKey && !complete) continue;
    if (expected === todayKey && cursor.key !== todayKey) expected = addDays(todayKey, -1);
    if (cursor.key !== expected || !complete) break;
    streak++;
    expected = addDays(expected, -1);
  }
  return streak;
}
