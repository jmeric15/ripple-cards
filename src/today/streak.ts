import { addDays, daysBetween, localKeyStart } from '../schedule/day';
import { NEW_WORDS_BATCH } from '../schedule/goal';
import { buildDailyQueue } from '../schedule/queue';
import { queueKeys, type DayRecord, type DaysCursor, type StoredCard } from '../storage/db';
import { liveCards, todayProgress } from './session';

/**
 * Whether a day counts for the streak: stored as complete, or every live card in its queue
 * answered. So an import that archives all of a day's unanswered cards completes it, as the
 * checklist already shows (a re-keyed card keeps its place under its new key); an empty queue
 * (nothing due or new) is complete.
 */
export function dayComplete(day: DayRecord, cards: StoredCard[]): boolean {
  return day.complete === true || todayProgress(day, liveCards(queueKeys(day), cards)).complete;
}

/**
 * Empty, complete records for the days between the latest record before `todayKey` and today
 * that had nothing due or new, each judged by its own queue; a day with something left stays
 * without a record (missed). Those are the gap's first days: a day's reviews only grow with the
 * day, and its new cards are the same each day (a day with no reviews leaves every goal level room
 * for at least one board, NEW_WORDS_BATCH, and any cap from 1 gives new cards exactly when a word
 * is left), so an idle day is one with nothing due and no new word left, which takes reviews. Call
 * it only when building today's record: nothing has been answered since the last record, so the
 * cards' schedules are still what they were on those days. (An answer given on a gap day without a
 * fresh load, the app left open past midnight, can make that day look idle; so can Review ahead, by
 * design: a day whose cards were all answered ahead had nothing due.) Cards imported before today's
 * first load count as new there, and a long idle gap writes one small record per day.
 */
export async function idleGapDays(
  days: DaysCursor,
  todayKey: string,
  cards: StoredCard[],
): Promise<DayRecord[]> {
  const last = await days.openCursor(IDBKeyRange.upperBound(todayKey, true), 'prev');
  if (!last) return [];
  const gap: DayRecord[] = [];
  for (let key = addDays(last.key, 1); key < todayKey; key = addDays(key, 1)) {
    const { reviews, newCards } = buildDailyQueue(cards, localKeyStart(key), NEW_WORDS_BATCH);
    if (reviews.length > 0 || newCards.length > 0) break;
    gap.push({ day: key, reviews: [], newCards: [], answered: {}, complete: true });
  }
  return gap;
}

/** A run of consecutive complete days: its last day's key and how many days it holds. */
export interface CompleteRun {
  end: string;
  length: number;
}

/** Within a run, any this many days in a row hold at most one forgiven miss. */
const FREEZE_DAYS = 7;

/** A run and the missed days it bridged, oldest first. */
interface FrozenRun extends CompleteRun {
  forgiven: string[];
}

/** Whether `missed`, the day after the run's end, may be forgiven within this run. */
const canForgive = (run: FrozenRun, missed: string): boolean => {
  const last = run.forgiven.at(-1);
  return last === undefined || daysBetween(last, missed) >= FREEZE_DAYS;
};

/**
 * Runs of complete days in `days` (sorted by key), oldest first. A record dated after `todayKey`
 * (clock set back) is ignored, and an unfinished today neither counts nor breaks a run. A single
 * missed day (no record, or an unfinished one) is forgiven when no other forgiven day of the run
 * lies in the 6 days before it, and adds nothing; otherwise, and always for two in a row, the
 * run ends. A run that ended starts afresh.
 */
function frozenRuns(days: DayRecord[], cards: StoredCard[], todayKey: string): FrozenRun[] {
  const runs: FrozenRun[] = [];
  for (const day of days) {
    if (day.day > todayKey || !dayComplete(day, cards)) continue;
    const last = runs.at(-1);
    const missed = last && addDays(last.end, 1);
    if (last && missed === day.day) {
      runs[runs.length - 1] = { ...last, end: day.day, length: last.length + 1 };
    } else if (last && missed && addDays(missed, 1) === day.day && canForgive(last, missed)) {
      runs[runs.length - 1] = {
        end: day.day,
        length: last.length + 1,
        forgiven: [...last.forgiven, missed],
      };
    } else runs.push({ end: day.day, length: 1, forgiven: [] });
  }
  return runs;
}

/**
 * The streak walk (frozenRuns) without its forgiven days: today's streak and the best streak
 * both read it.
 */
export function completeRuns(
  days: DayRecord[],
  cards: StoredCard[],
  todayKey: string,
): CompleteRun[] {
  return frozenRuns(days, cards, todayKey).map(({ end, length }) => ({ end, length }));
}

/**
 * The run today's streak counts: one ending today or yesterday, or, while today is unfinished,
 * one ending the day before yesterday whose miss yesterday would be forgiven (`pending`: finishing
 * today bridges it; leaving today unfinished too makes two misses in a row).
 */
function currentRun(days: DayRecord[], cards: StoredCard[], todayKey: string) {
  const last = frozenRuns(days, cards, todayKey).at(-1);
  const yesterday = addDays(todayKey, -1);
  if (!last) return undefined;
  if (last.end >= yesterday) return { run: last, pending: false };
  const pending = last.end === addDays(todayKey, -2) && canForgive(last, yesterday);
  return pending ? { run: last, pending } : undefined;
}

/** Today's streak: complete days in the current run (forgiven days add nothing); 0 once broken. */
export function currentStreak(days: DayRecord[], cards: StoredCard[], todayKey: string): number {
  return currentRun(days, cards, todayKey)?.run.length ?? 0;
}

/**
 * The current streak's forgiven misses (settled ones only), and whether it stands only because
 * finishing today will forgive yesterday's miss.
 */
export interface StreakFreeze {
  forgiven: number;
  pending: boolean;
}

/** The current streak's StreakFreeze; none forgiven and not pending once it's broken. */
export function streakFreeze(
  days: DayRecord[],
  cards: StoredCard[],
  todayKey: string,
): StreakFreeze {
  const current = currentRun(days, cards, todayKey);
  return { forgiven: current?.run.forgiven.length ?? 0, pending: current?.pending ?? false };
}
