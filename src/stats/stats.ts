import { addDays, nextLocalMidnight } from '../schedule/day';
import type { DayRecord, StoredCard } from '../storage/db';

const DAY_MS = 86_400_000;
/** An interval of this many days or more makes a card mature, the usual spaced-repetition mark. */
export const MATURE_DAYS = 21;
// The forecast and heatmap grids in app.css are laid out for these two counts.
export const FORECAST_DAYS = 7;
export const ACCURACY_DAYS = 30;
/** The heatmap shows this week plus the ones before it, to this many in all. */
export const HEATMAP_WEEKS = 12;
const HEAT_LEVELS = 3;

export type CardState = 'new' | 'learning' | 'mature';

/** How many active cards are new, learning (interval under MATURE_DAYS) or mature. */
export function cardStates(cards: StoredCard[]): Record<CardState, number> {
  const counts = { new: 0, learning: 0, mature: 0 };
  for (const { archived, schedule } of cards) {
    if (archived) continue;
    if (!schedule) counts.new++;
    else if (schedule.due - schedule.lastReview >= MATURE_DAYS * DAY_MS) counts.mature++;
    else counts.learning++;
  }
  return counts;
}

/**
 * Reviews due on each of the next FORECAST_DAYS local days, today first, with overdue cards
 * counted today. New cards aren't forecast: the daily cap decides when they come.
 */
export function forecast(cards: StoredCard[], now: number): number[] {
  const ends = [nextLocalMidnight(now)];
  while (ends.length < FORECAST_DAYS) ends.push(nextLocalMidnight(ends[ends.length - 1]));
  const counts = ends.map(() => 0);
  for (const { archived, schedule } of cards) {
    if (archived || !schedule) continue;
    const day = ends.findIndex((end) => schedule.due < end);
    if (day >= 0) counts[day]++;
  }
  return counts;
}

const inWindow = (days: DayRecord[], first: string, last: string) =>
  days.filter(({ day }) => day >= first && day <= last);

/** First answers over the last ACCURACY_DAYS days, and how many weren't wrong (slow and typo
 * count as right, as FSRS's Hard is still a recall). */
export function accuracy(days: DayRecord[], todayKey: string) {
  const outcomes = inWindow(days, addDays(todayKey, 1 - ACCURACY_DAYS), todayKey).flatMap((d) =>
    Object.values(d.answered),
  );
  return { answered: outcomes.length, right: outcomes.filter((o) => o !== 'wrong').length };
}

/** The heatmap's first day: the Monday HEATMAP_WEEKS − 1 weeks before this week's Monday. */
export function heatmapStart(todayKey: string): string {
  const sinceMonday = (new Date(`${todayKey}T00:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(todayKey, -sinceMonday - 7 * (HEATMAP_WEEKS - 1));
}

/** Answers per day from heatmapStart to today, oldest first, each with a level from 0 (none) to
 * HEAT_LEVELS, relative to the busiest day shown. */
export function heatmap(days: DayRecord[], todayKey: string) {
  const start = heatmapStart(todayKey);
  const answers = new Map(
    inWindow(days, start, todayKey).map((d) => [d.day, Object.keys(d.answered).length]),
  );
  const max = Math.max(0, ...answers.values());
  const cells = [];
  for (let day = start; day <= todayKey; day = addDays(day, 1)) {
    const n = answers.get(day) ?? 0;
    cells.push({ day, answers: n, level: n === 0 ? 0 : Math.ceil((HEAT_LEVELS * n) / max) });
  }
  return cells;
}
