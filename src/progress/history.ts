import { countsRight, type Outcome } from '../schedule/scheduler';
import type { DayRecord } from '../storage/db';

/** How many cards the day answered (first answers, old extra rounds' included). */
export const answeredCount = (day: DayRecord) => Object.keys(day.answered).length;

/** A day key as words, en-GB ("13 Dec"), read from the key's own date so no time zone shifts it. */
export const keyDate = (key: string, options: Intl.DateTimeFormatOptions): string =>
  new Date(`${key}T00:00:00Z`).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });

/** The longest run of right first answers (countsRight) in answer order; 0 with none. */
export function bestRun(outcomes: Outcome[]): number {
  let best = 0;
  let run = 0;
  for (const outcome of outcomes) {
    run = countsRight(outcome) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}
