import { describeError } from '../import/importActions';
import { localDayKey } from '../schedule/day';
import { getDb } from '../storage/connection';
import type { DayRecord } from '../storage/db';
import { heatmapStart } from './stats';

export type StatsState =
  { status: 'ready'; todayKey: string; days: DayRecord[] } | { status: 'error'; message: string };

/**
 * The day records the Stats screen draws, from heatmapStart to today (at most 12 weeks, which
 * also covers the accuracy window). Cards and the streak come from Today. Never throws: failures
 * become the error state.
 */
export async function loadStats(now: number): Promise<StatsState> {
  try {
    const todayKey = localDayKey(now);
    const range = IDBKeyRange.bound(heatmapStart(todayKey), todayKey);
    return { status: 'ready', todayKey, days: await (await getDb()).getAll('days', range) };
  } catch (error) {
    return { status: 'error', message: describeError('load your stats', error) };
  }
}
