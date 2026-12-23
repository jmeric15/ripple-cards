import { daysBetween } from '../schedule/day';
import type { DayRecord } from '../storage/db';

/** The day this phone started: the earliest day record's key (`days` sorted by key), if any. */
export const startDay = (days: DayRecord[]): string | undefined => days[0]?.day;

/** Today's place since the start, counting the start day as day 1. */
export const dayNumber = (start: string, todayKey: string): number =>
  daysBetween(start, todayKey) + 1;
