import { addDays, mondayOf, nextLocalMidnight } from '../schedule/day';
import { countsRight } from '../schedule/scheduler';
import { cardStage, learntGap, LEVEL_NAMES, levelOf, type Stage } from '../schedule/stage';
import { answeredCount } from '../progress/history';
import type { DayRecord, ReviewEntry, StoredCard } from '../storage/db';

// The forecast and heatmap grids in app.css are laid out for these two counts.
export const FORECAST_DAYS = 7;
export const ACCURACY_DAYS = 30;
/** The heatmap shows this week plus the ones before it, to this many in all. */
export const HEATMAP_WEEKS = 12;
const HEAT_LEVELS = 3;
/** The words-learnt chart: the end of each day from 30 days ago to today. */
export const LEARNT_POINTS = 31;

/** How many active cards are new, learning or learnt (see cardStage). */
export function cardStates(cards: StoredCard[]): Record<Stage, number> {
  const counts = { new: 0, learning: 0, learnt: 0 };
  for (const card of cards) if (!card.archived) counts[cardStage(card)]++;
  return counts;
}

/** How many active cards are at each level, Meet first (index = level − 1; see levelOf). */
export function levelCounts(cards: StoredCard[]): number[] {
  const counts = LEVEL_NAMES.map(() => 0);
  for (const card of cards) if (!card.archived) counts[levelOf(card) - 1]++;
  return counts;
}

/** Active words mastered: at Master, the last level. */
export const wordsMastered = (cards: StoredCard[]): number => levelCounts(cards).at(-1) ?? 0;

/** Active words met: answered at least once, so above Meet (the first level). */
export const wordsMet = (cards: StoredCard[]): number =>
  levelCounts(cards).reduce((sum, count, i) => (i === 0 ? sum : sum + count), 0);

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

/**
 * Each of today's active cards' answers in the review log, newest first, up to today. Reverse
 * cards' answers never match a stored card, so this counts words.
 */
function learntHistories(log: ReviewEntry[], cards: StoredCard[], todayKey: string) {
  const active = new Set(cards.filter((card) => !card.archived).map((card) => card.key));
  const byKey = new Map<string, ReviewEntry[]>();
  for (const entry of log) {
    if (!active.has(entry.cardKey) || entry.day > todayKey) continue;
    const entries = byKey.get(entry.cardKey);
    if (entries) entries.push(entry);
    else byKey.set(entry.cardKey, [entry]);
  }
  // Newest first, so each day takes the first entry it reaches.
  return [...byKey.values()].map((entries) => entries.sort((a, b) => b.at - a.at));
}

/**
 * Whether a card was learnt at the end of `day`: its newest answer by then left a gap of 21 days
 * or more. An answer without `due` (before milestone 3) never counts, so an old word can first
 * show as learnt when it's next answered.
 */
function learntOn(day: string, entries: ReviewEntry[]): boolean {
  const latest = entries.find((entry) => entry.day <= day);
  return latest?.due !== undefined && learntGap(latest.at, latest.due);
}

/**
 * How many of today's active cards were learnt at the end of each day from LEARNT_POINTS − 1 days
 * ago to today, oldest first, rebuilt from the review log (learntOn). Answers dated after today
 * never count.
 */
export function learntByDay(log: ReviewEntry[], cards: StoredCard[], todayKey: string) {
  const histories = learntHistories(log, cards, todayKey);
  return Array.from({ length: LEARNT_POINTS }, (_, i) => {
    const day = addDays(todayKey, i + 1 - LEARNT_POINTS);
    return { day, learnt: histories.filter((entries) => learntOn(day, entries)).length };
  });
}

const inWindow = (days: DayRecord[], first: string, last: string) =>
  days.filter(({ day }) => day >= first && day <= last);

/** First answers over the last ACCURACY_DAYS days, and how many weren't wrong (slow and typo
 * count as right, as FSRS's Hard is still a recall). */
export function accuracy(days: DayRecord[], todayKey: string) {
  const outcomes = inWindow(days, addDays(todayKey, 1 - ACCURACY_DAYS), todayKey).flatMap((d) =>
    Object.values(d.answered),
  );
  return { answered: outcomes.length, right: outcomes.filter(countsRight).length };
}

/**
 * A share of right answers as a whole percent, never 100 while one was wrong (199 of 200 is 99).
 * `answered` must be above 0: callers show "—" for none.
 */
export const percentRight = (answered: number, right: number): number =>
  Math.min(Math.round((100 * right) / answered), right < answered ? 99 : 100);

/** One week of the recap: words newly learnt, first answers and right ones, its busiest day. */
export interface WeekRecap {
  learnt: number;
  answered: number;
  right: number;
  /** The day with most answers (the earliest on a tie); none in a week without answers. */
  best?: { day: string; answers: number };
}

/**
 * Stats' Your week: this week (Monday to today) and last week. Words learnt are words learnt at
 * the week's end and not at the end of the Sunday before (learntOn, from the review log); accuracy
 * and the best day come from the week's day records, as the accuracy tile and heatmap do.
 */
export function weekRecap(
  days: DayRecord[],
  log: ReviewEntry[],
  cards: StoredCard[],
  todayKey: string,
) {
  const histories = learntHistories(log, cards, todayKey);
  const week = (monday: string, last: string): WeekRecap => {
    const before = addDays(monday, -1);
    const learnt = histories.filter((h) => learntOn(last, h) && !learntOn(before, h)).length;
    const inWeek = inWindow(days, monday, last);
    const outcomes = inWeek.flatMap((d) => Object.values(d.answered));
    let best: WeekRecap['best'];
    for (const d of [...inWeek].sort((a, b) => a.day.localeCompare(b.day))) {
      const answers = answeredCount(d);
      if (answers > (best?.answers ?? 0)) best = { day: d.day, answers };
    }
    return { learnt, answered: outcomes.length, right: outcomes.filter(countsRight).length, best };
  };
  const monday = mondayOf(todayKey);
  return {
    thisWeek: week(monday, todayKey),
    lastWeek: week(addDays(monday, -7), addDays(monday, -1)),
  };
}

/** The heatmap's first day: the Monday HEATMAP_WEEKS − 1 weeks before this week's Monday. */
export function heatmapStart(todayKey: string): string {
  return addDays(mondayOf(todayKey), -7 * (HEATMAP_WEEKS - 1));
}

/** Answers per day from heatmapStart to today, oldest first, each with a level from 0 (none) to
 * HEAT_LEVELS, relative to the busiest day shown. */
export function heatmap(days: DayRecord[], todayKey: string) {
  const start = heatmapStart(todayKey);
  const answers = new Map(inWindow(days, start, todayKey).map((d) => [d.day, answeredCount(d)]));
  const max = Math.max(0, ...answers.values());
  const cells = [];
  for (let day = start; day <= todayKey; day = addDays(day, 1)) {
    const n = answers.get(day) ?? 0;
    cells.push({ day, answers: n, level: n === 0 ? 0 : Math.ceil((HEAT_LEVELS * n) / max) });
  }
  return cells;
}
