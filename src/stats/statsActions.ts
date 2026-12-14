import { describeError } from '../import/importActions';
import { localDayKey } from '../schedule/day';
import { getDb } from '../storage/connection';
import type { DayRecord, ReviewEntry } from '../storage/db';
import { heatmapStart } from './stats';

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
