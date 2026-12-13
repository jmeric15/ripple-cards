import { describeError } from '../import/importActions';
import { localDayKey } from '../schedule/day';
import { buildDailyQueue, NEW_PER_DAY_DEFAULT } from '../schedule/queue';
import { nextSchedule, type Outcome } from '../schedule/scheduler';
import { getDb } from '../storage/connection';
import type { DayRecord, StoredCard } from '../storage/db';

export type TodayState =
  | { status: 'ready'; day: DayRecord | undefined; cards: StoredCard[] }
  | { status: 'error'; message: string };

export type AnswerResult = { ok: true; day: DayRecord } | { ok: false; message: string };

const ignore = () => {};

/**
 * Today's record and every stored card. The first open of a day with an active card builds the
 * day's queue and stores it; later opens that day reuse it, so imports don't change a started
 * day. With no active card there is no record yet (an import later that day still gets today's new
 * cards). Never throws: failures become the error state.
 */
export async function loadToday(now: number): Promise<TodayState> {
  try {
    // One transaction, awaiting only IndexedDB, so two quick opens can't both build the queue.
    const tx = (await getDb()).transaction(['cards', 'days'], 'readwrite');
    tx.done.catch(ignore); // the await below still sees its rejection
    const dayKey = localDayKey(now);
    const [cards, stored] = await Promise.all([
      tx.objectStore('cards').getAll(),
      tx.objectStore('days').get(dayKey),
    ]);
    let day = stored;
    if (!day && cards.some((card) => !card.archived)) {
      day = { day: dayKey, ...buildDailyQueue(cards, now, NEW_PER_DAY_DEFAULT), answered: {} };
      void tx.objectStore('days').put(day);
    }
    await tx.done;
    return { status: 'ready', day, cards };
  } catch (error) {
    return { status: 'error', message: describeError("load today's cards", error) };
  }
}

/**
 * Saves the first answer of the day for a card in that day's queue: its new schedule, a review-log
 * entry and the day's `answered`, all or nothing. A later answer that day, or a card re-keyed since
 * the queue was built, writes nothing. Never throws: failures, and a key not in the day's queue,
 * become `{ ok: false }`.
 */
export async function recordAnswer(
  dayKey: string,
  key: string,
  outcome: Outcome,
  now: number,
): Promise<AnswerResult> {
  try {
    const tx = (await getDb()).transaction(['cards', 'days', 'reviewLog'], 'readwrite');
    tx.done.catch(ignore);
    const [day, card] = await Promise.all([
      tx.objectStore('days').get(dayKey),
      tx.objectStore('cards').get(key),
    ]);
    if (!day || ![...day.reviews, ...day.newCards].includes(key)) {
      throw new Error(`card "${key}" isn't in the queue for ${dayKey}`);
    }
    if (!card || key in day.answered) return { ok: true, day };
    const next = { ...day, answered: { ...day.answered, [key]: outcome } };
    const writes: Promise<unknown>[] = [];
    try {
      const schedule = nextSchedule(card.schedule, outcome, now);
      writes.push(tx.objectStore('cards').put({ ...card, schedule }));
      writes.push(tx.objectStore('reviewLog').add({ cardKey: key, day: dayKey, at: now, outcome }));
      writes.push(tx.objectStore('days').put(next));
    } catch (error) {
      // A write can throw synchronously without aborting the ones before it.
      tx.abort();
      for (const pending of writes) pending.catch(ignore);
      throw error;
    }
    await Promise.all([...writes, tx.done]);
    return { ok: true, day: next };
  } catch (error) {
    return { ok: false, message: describeError('save the answer', error) };
  }
}
