import { isReverseKey } from '../cards/reverse';
import { addDays, daysBetween, mondayOf } from '../schedule/day';
import { countsRight, type Outcome } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { completeRuns } from '../today/streak';

/** How many cards the day answered (first answers, Keep going's included). */
export const answeredCount = (day: DayRecord) => Object.keys(day.answered).length;

/** The day this phone started: the earliest day record's key (`days` sorted by key), if any. */
export const startDay = (days: DayRecord[]): string | undefined => days[0]?.day;

/** Today's place since the start, counting the start day as day 1. */
export const dayNumber = (start: string, todayKey: string): number =>
  daysBetween(start, todayKey) + 1;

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

/** Every first answer in `days` that counted as right (countsRight). */
export const rightAnswers = (days: DayRecord[]): number =>
  days.reduce((sum, day) => sum + Object.values(day.answered).filter(countsRight).length, 0);

/** The longest run of complete days so far (completeRuns), 0 before the first. */
export const bestStreak = (days: DayRecord[], cards: StoredCard[], todayKey: string): number =>
  Math.max(0, ...completeRuns(days, cards, todayKey).map((run) => run.length));

const WEEK_DAYS = 7;
/** The growth line needs this many full weeks before it shows (Gate 1 Q-E). */
const LINE_MIN_WEEKS = 2;

/**
 * Words met by the end of each full week since the start: week w holds the days 7w to 7w + 6 after
 * the start day (by date, so a missing day shifts nothing), and is full once its last day is
 * before today. A word counts from the week of its first answer (a reverse card's answer is no
 * word met). [] until LINE_MIN_WEEKS are full.
 */
export function metByWeek(days: DayRecord[], todayKey: string): number[] {
  const start = startDay(days);
  if (!start) return [];
  const full = Math.floor(daysBetween(start, todayKey) / WEEK_DAYS);
  if (full < LINE_MIN_WEEKS) return [];
  const firstWeek = new Map<string, number>();
  for (const day of days) {
    const week = Math.floor(daysBetween(start, day.day) / WEEK_DAYS);
    for (const key of Object.keys(day.answered)) {
      if (!firstWeek.has(key) && !isReverseKey(key)) firstWeek.set(key, week);
    }
  }
  const weeks = [...firstWeek.values()];
  return Array.from({ length: full }, (_, w) => weeks.filter((first) => first <= w).length);
}

// The growth line's box, and an inset on every side so the stroke's round ends aren't clipped.
const LINE_WIDTH = 160;
const LINE_HEIGHT = 74;
const LINE_INSET = 4;
const LINE_LEFT = LINE_INSET;
const LINE_RIGHT = LINE_WIDTH - LINE_INSET;
const LINE_TOP = LINE_INSET;
const LINE_BOTTOM = LINE_HEIGHT - LINE_INSET;
/** The SVG viewBox growthPath draws in. */
export const GROWTH_VIEWBOX = `0 0 ${LINE_WIDTH} ${LINE_HEIGHT}`;

/**
 * SVG path data for the growth line in GROWTH_VIEWBOX: the line through `points`, scaled to the
 * largest (all zero lies flat on the bottom), and the area under it.
 */
export function growthPath(points: number[]): { line: string; area: string } {
  const max = Math.max(...points);
  const step = points.length > 1 ? (LINE_RIGHT - LINE_LEFT) / (points.length - 1) : 0;
  const y = (value: number) =>
    max > 0 ? LINE_BOTTOM - ((LINE_BOTTOM - LINE_TOP) * value) / max : LINE_BOTTOM;
  const line = points
    .map((value, i) => `${i === 0 ? 'M' : 'L'}${round(LINE_LEFT + i * step)} ${round(y(value))}`)
    .join(' ');
  return { line, area: `${line} L${LINE_RIGHT} ${LINE_BOTTOM} L${LINE_LEFT} ${LINE_BOTTOM} Z` };
}

const round = (n: number) => Math.round(n * 10) / 10;

/** The last 7 days, oldest first and today last, with the cards answered on each (0 for a day
 * with no record). */
export function weekBars(days: DayRecord[], todayKey: string): { key: string; count: number }[] {
  const counts = new Map(days.map((day) => [day.day, answeredCount(day)]));
  return Array.from({ length: WEEK_DAYS }, (_, i) => {
    const key = addDays(todayKey, i - (WEEK_DAYS - 1));
    return { key, count: counts.get(key) ?? 0 };
  });
}

/** Cards answered from this week's Monday to today. */
export const sinceMonday = (days: DayRecord[], todayKey: string): number =>
  days
    .filter((day) => day.day >= mondayOf(todayKey) && day.day <= todayKey)
    .reduce((sum, day) => sum + answeredCount(day), 0);

/**
 * The most cards answered in one complete calendar week (Monday to Sunday) before this one: a week
 * counts once its Monday is on or after the start day and its Sunday is before today. Undefined
 * before such a week exists, or when every one of them is 0 (no record yet).
 */
export function bestWeek(days: DayRecord[], todayKey: string): number | undefined {
  const start = startDay(days);
  if (!start) return undefined;
  const thisMonday = mondayOf(todayKey);
  const totals = new Map<string, number>();
  for (const day of days) {
    const monday = mondayOf(day.day);
    if (monday < start || monday >= thisMonday) continue;
    totals.set(monday, (totals.get(monday) ?? 0) + answeredCount(day));
  }
  const best = Math.max(0, ...totals.values());
  return best > 0 ? best : undefined;
}
