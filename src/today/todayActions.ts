import { describeError } from '../import/importActions';
import { localDayKey } from '../schedule/day';
import { assertNewPerDay, buildDailyQueue } from '../schedule/queue';
import {
  bestFrom,
  bestLevel,
  stepsOf,
  reviewGames,
  type Level,
  type LevelRise,
} from '../schedule/stage';
import { nextSchedule, type Outcome, type Schedule } from '../schedule/scheduler';
import { readSettings } from '../settings/settings';
import { getDb } from '../storage/connection';
import {
  commitWrites,
  dayKeys,
  writeTransaction,
  type DayRecord,
  type StoredCard,
} from '../storage/db';
import { KEEP_GOING_SIZE, keepGoingPick, withNewCap } from './rounds';
import { currentStreak, dayComplete, idleGapDays } from './streak';

export type TodayState =
  | {
      status: 'ready';
      day: DayRecord | undefined;
      cards: StoredCard[];
      streak: number;
      /** Every day record up to today, oldest first; absent in states built without history. */
      days?: DayRecord[];
    }
  | { status: 'error'; message: string };

/** A word's best level raised by a saved answer, for Round done's "levelled up" list. */
export interface Rise extends LevelRise {
  /** The word as stored (after any Edit word). */
  word: string;
}

/**
 * What undoAnswer needs to take back one saved answer: where it was saved, what the card and day
 * held before it, and the saved schedule's lastReview and reps, so a later answer to the card is
 * spotted (with the clock set back, a later answer can keep the same lastReview; reps still grow).
 */
export interface UndoToken {
  dayKey: string;
  key: string;
  logKey: number;
  before: { schedule?: Schedule; best?: Level; complete?: true };
  lastReview: number;
  reps: number;
}

export type AnswerResult =
  { ok: true; day: DayRecord; rise?: Rise; undo?: UndoToken } | { ok: false; message: string };

/**
 * Today's record, every stored card, every day record up to today and the streak. The first open of a day with an active card
 * stores its queue, and later imports don't change it; with none there's no record yet, so a first
 * import still gets today's new cards. A record from before stages gets its `games`, and one
 * from before journey steps its `stepsAtStart`.
 * Building the record also back-fills idle days since the last one, and a day seen complete is
 * stored as such. `newPerDay` caps a new queue's new cards and
 * also decides which idle days count as complete; the back-fill uses the current value, not the
 * one in force during the gap. A raised setting reaches today through addNewToday, never here, so
 * an import later in the day doesn't change today's words. Never throws: failures become the
 * error state.
 */
export async function loadToday(
  now: number,
  newPerDay = readSettings().newPerDay,
): Promise<TodayState> {
  try {
    // One transaction, awaiting only IndexedDB, so two quick opens can't both build the queue.
    const tx = writeTransaction(await getDb(), ['cards', 'days']);
    const days = tx.objectStore('days');
    const dayKey = localDayKey(now);
    const [cards, stored] = await Promise.all([tx.objectStore('cards').getAll(), days.get(dayKey)]);
    const writes: DayRecord[] = [];
    let day = stored;
    if (!stored && cards.some((card) => !card.archived)) {
      writes.push(...(await idleGapDays(days, dayKey, cards, newPerDay)));
      const queue = buildDailyQueue(cards, now, newPerDay);
      day = { day: dayKey, ...queue, answered: {}, stepsAtStart: stepsOf(cards) };
    }
    // Built before stages: frozen from today's schedules once (cards answered today may move row).
    // A record with a typing list keeps it: dayGames reads it, so it is never rewritten.
    if (day && day.games === undefined && day.typing === undefined) {
      day = { ...day, games: reviewGames(day.reviews, cards) };
    }
    // Built before journey steps: counted from the first open after the update, once.
    if (day && day.stepsAtStart === undefined) day = { ...day, stepsAtStart: stepsOf(cards) };
    if (day && !day.complete && dayComplete(day, cards)) day = { ...day, complete: true };
    if (day && day !== stored) writes.push(day);
    // The puts are issued first and the records read before the commit is awaited: the
    // transaction closes once nothing is pending, and the read must see the new records.
    const [, history] = await Promise.all([
      commitWrites(
        tx,
        writes.map((record) => () => days.put(record)),
      ),
      // Async, so a read on a transaction a failed put already aborted rejects (and Promise.all
      // handles the put's rejection too) instead of throwing while this array is built.
      (async () => days.getAll(IDBKeyRange.upperBound(dayKey)))(),
    ]);
    return {
      status: 'ready',
      day,
      cards,
      streak: currentStreak(history, cards, dayKey),
      days: history,
    };
  } catch (error) {
    return { status: 'error', message: describeError("load today's cards", error) };
  }
}

/**
 * Saves a card's first answer of the day (schedule, best level, log entry, `answered`), all or nothing; a later
 * answer, or a card re-keyed since (its key no longer stored), writes nothing. Returns the rise
 * in best level when this save raised it. Never throws: failures become `{ ok: false }`.
 */
export async function recordAnswer(
  dayKey: string,
  key: string,
  outcome: Outcome,
  now: number,
): Promise<AnswerResult> {
  try {
    const tx = writeTransaction(await getDb(), ['cards', 'days', 'reviewLog']);
    const [day, card] = await Promise.all([
      tx.objectStore('days').get(dayKey),
      tx.objectStore('cards').get(key),
    ]);
    // A card re-keyed since the round began writes nothing: its day record has moved with it.
    if (day && !card) return { ok: true, day };
    if (!day || !dayKeys(day).includes(key)) {
      throw new Error(`card "${key}" isn't in the queue or an extra round for ${dayKey}`);
    }
    if (!card || key in day.answered) return { ok: true, day };
    const next = { ...day, answered: { ...day.answered, [key]: outcome } };
    const schedule = nextSchedule(card.schedule, outcome, now);
    const best = bestFrom(card, outcome, schedule);
    let logKey = 0;
    await commitWrites(tx, [
      () => tx.objectStore('cards').put({ ...card, schedule, best }),
      () =>
        tx
          .objectStore('reviewLog')
          .add({ cardKey: key, day: dayKey, at: now, outcome, due: schedule.due })
          .then((added) => (logKey = added)),
      () => tx.objectStore('days').put(next),
    ]);
    const from = bestLevel(card);
    const before = {
      ...(card.schedule && { schedule: card.schedule }),
      ...(card.best !== undefined && { best: card.best }),
      ...(day.complete && { complete: day.complete }),
    };
    return {
      ok: true,
      day: next,
      ...(best > from && { rise: { word: card.front, from, to: best } }),
      undo: { dayKey, key, logKey, before, lastReview: schedule.lastReview, reps: schedule.reps },
    };
  } catch (error) {
    return { ok: false, message: describeError('save the answer', error) };
  }
}

/**
 * Takes back the answer `token` names, all or nothing: the card's schedule and best level as they
 * were (its other fields, e.g. an Edit word, stay), its log entry, the day's answer for it and the
 * day's tick as it was. Refuses, writing nothing, once the card, its day answer or log entry has
 * gone or the card has been answered since (another tab, an earlier undo). Never throws.
 */
export async function undoAnswer(token: UndoToken): Promise<AnswerResult> {
  try {
    const tx = writeTransaction(await getDb(), ['cards', 'days', 'reviewLog']);
    const [card, day, entry] = await Promise.all([
      tx.objectStore('cards').get(token.key),
      tx.objectStore('days').get(token.dayKey),
      tx.objectStore('reviewLog').get(token.logKey),
    ]);
    const saved = card?.schedule;
    if (!card || saved?.lastReview !== token.lastReview || saved.reps !== token.reps) {
      throw new Error(`"${token.key}" has changed since that answer`);
    }
    if (!day || !(token.key in day.answered) || entry?.cardKey !== token.key) {
      throw new Error(`that answer to "${token.key}" is no longer stored`);
    }
    const restored: StoredCard = { ...card };
    delete restored.schedule;
    delete restored.best;
    if (token.before.schedule) restored.schedule = token.before.schedule;
    if (token.before.best !== undefined) restored.best = token.before.best;
    const next: DayRecord = { ...day, answered: { ...day.answered } };
    delete next.answered[token.key];
    delete next.complete;
    if (token.before.complete) next.complete = true;
    await commitWrites(tx, [
      () => tx.objectStore('cards').put(restored),
      () => tx.objectStore('reviewLog').delete(token.logKey),
      () => tx.objectStore('days').put(next),
    ]);
    return { ok: true, day: next };
  } catch (error) {
    return { ok: false, message: describeError('undo the answer', error) };
  }
}

/**
 * Keep going: adds an extra round of up to KEEP_GOING_SIZE new words (nextExtraKeys) to today's record, or
 * leaves it as it is while an extra round is still open (a double tap or a second tab can't stack
 * a second one) or when no new word is left. Refuses a day that isn't today (a tab left open past
 * midnight) and a day with no record. Never throws.
 */
export async function addExtraRound(dayKey: string, now: number): Promise<AnswerResult> {
  try {
    if (dayKey !== localDayKey(now)) throw new Error(`${dayKey} is no longer today`);
    const tx = writeTransaction(await getDb(), ['cards', 'days']);
    const days = tx.objectStore('days');
    const [day, cards] = await Promise.all([days.get(dayKey), tx.objectStore('cards').getAll()]);
    if (!day) throw new Error(`there's no record for ${dayKey}`);
    const keys = keepGoingPick(day, cards, KEEP_GOING_SIZE);
    if (keys.length === 0) {
      await commitWrites(tx, []);
      return { ok: true, day };
    }
    const next = { ...day, extraRounds: [...(day.extraRounds ?? []), keys] };
    await commitWrites(tx, [() => days.put(next)]);
    return { ok: true, day: next };
  } catch (error) {
    return { ok: false, message: describeError('add more new words', error) };
  }
}

/**
 * New cards per day raised to `newPerDay`: today's record gets the extra new words (withNewCap).
 * With no record yet, nothing: the day's first open builds its queue at the new cap. Refuses a
 * value outside the setting's range. Never throws.
 */
export async function addNewToday(
  newPerDay: number,
  now: number,
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    assertNewPerDay(newPerDay);
    const tx = writeTransaction(await getDb(), ['cards', 'days']);
    const days = tx.objectStore('days');
    const [day, cards] = await Promise.all([
      days.get(localDayKey(now)),
      tx.objectStore('cards').getAll(),
    ]);
    const next = day && withNewCap(day, cards, newPerDay);
    await commitWrites(tx, next && next !== day ? [() => days.put(next)] : []);
    return { ok: true };
  } catch (error) {
    return { ok: false, message: describeError('add new words to today', error) };
  }
}
