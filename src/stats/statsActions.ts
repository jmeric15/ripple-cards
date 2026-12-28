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

/** The days and log "+N this week" reads: as loaded for Stats, so the count is Stats' own. */
export type WeekLog = { days: DayRecord[]; log: ReviewEntry[] };

/**
 * Today's "+N this week" source: reads the days and log as Stats does and hands them over, so Today
 * can count any deck's words from one read (weekMastered). An error hands over nothing; call the
 * returned function to drop a result that lands later (Today's state reloaded or cleared).
 */
export function trackWeekLog(
  onRead: (week: WeekLog) => void,
  load: (now: number) => Promise<StatsState> = loadStats,
): () => void {
  let current = true;
  void load(Date.now()).then((loaded) => {
    if (current && loaded.status === 'ready') onRead({ days: loaded.days, log: loaded.log });
  });
  return () => {
    current = false;
  };
}

/** Of `cards`, the words newly mastered this week: Stats' Your week "learnt" count (weekRecap). */
export const weekMastered = (week: WeekLog, cards: StoredCard[], todayKey: string): number =>
  weekRecap(week.days, week.log, cards, todayKey).thisWeek.learnt;
