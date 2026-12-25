import { describeError } from '../import/importActions';
import { localDayKey } from '../schedule/day';
import { getDb } from '../storage/connection';
import type { DayRecord, ReviewEntry, StoredCard } from '../storage/db';
import { heatmapStart, weekRecap } from './stats';

export type StatsState =
  | { status: 'ready'; todayKey: string; days: DayRecord[]; log: ReviewEntry[] }
  | { status: 'error'; message: string };

/**
 * The day records the Stats screen draws, from heatmapStart to today (at most 12 weeks, which
 * also covers the accuracy window), and the whole review log for the words-learnt chart (the
 * store has no index to bound it by; a personal deck's log stays small). Cards and the streak
 * come from Today. Never throws: failures become the error state.
 */
export async function loadStats(now: number): Promise<StatsState> {
  try {
    const todayKey = localDayKey(now);
    const range = IDBKeyRange.bound(heatmapStart(todayKey), todayKey);
    const db = await getDb();
    const [days, log] = await Promise.all([db.getAll('days', range), db.getAll('reviewLog')]);
    return { status: 'ready', todayKey, days, log };
  } catch (error) {
    return { status: 'error', message: describeError('load your stats', error) };
  }
}

/**
 * Today's "+N this week": reads the log as Stats does and reports the words learnt (mastered) this
 * week, Stats' own Your week count. An error reports nothing; call the returned function to drop a
 * result that lands later (Today's state reloaded or cleared).
 */
export function trackWeekMastered(
  cards: StoredCard[],
  todayKey: string,
  onRead: (mastered: number) => void,
  load: (now: number) => Promise<StatsState> = loadStats,
): () => void {
  let current = true;
  void load(Date.now()).then((loaded) => {
    if (current && loaded.status === 'ready') {
      onRead(weekRecap(loaded.days, loaded.log, cards, todayKey).thisWeek.learnt);
    }
  });
  return () => {
    current = false;
  };
}
