import type { IDBPTransaction, StoreNames } from 'idb';
import type { DayRecord, RippleSchema } from './db';

/** Old card key → new card key. */
export type KeyMoves = ReadonlyMap<string, string>;

/** A read-write transaction of any shape; it must include `days` and `reviewLog`. */
type HistoryTx = IDBPTransaction<RippleSchema, ArrayLike<StoreNames<RippleSchema>>, 'readwrite'>;

const unique = (keys: string[]) => [...new Set(keys)];

/**
 * The day with every card key in `moves` replaced, each list deduped (first occurrence kept) and
 * `newCards` cleared of keys also in `reviews`; when both keys were answered, the new key's own
 * outcome wins. Returns `day` itself when no key moves, so callers can skip the write.
 */
export function rekeyDay(day: DayRecord, moves: KeyMoves): DayRecord {
  const moved = (key: string) => moves.get(key) ?? key;
  const touched = (keys: string[]) => keys.some((key) => moves.has(key));
  const lists = [day.reviews, day.newCards, day.typing ?? [], ...(day.extraRounds ?? [])];
  if (!lists.some(touched) && !touched(Object.keys(day.answered))) return day;

  const remap = (keys: string[]) => unique(keys.map(moved));
  const reviews = remap(day.reviews);
  const answered: DayRecord['answered'] = {};
  for (const [key, outcome] of Object.entries(day.answered)) {
    // A moved key never overwrites the new key's own answer.
    if (!(moved(key) in answered) || !moves.has(key)) answered[moved(key)] = outcome;
  }
  const next: DayRecord = {
    ...day,
    reviews,
    newCards: remap(day.newCards).filter((key) => !reviews.includes(key)),
    answered,
  };
  if (day.typing) next.typing = remap(day.typing);
  if (day.extraRounds) next.extraRounds = day.extraRounds.map(remap);
  return next;
}

/**
 * The writes that point every day record and review-log entry at the moved keys, for the caller
 * to run with `commitWrites` in the same transaction as the cards it re-keys. Log entries are put
 * back under their own primary keys, so their order and count don't change.
 */
export async function moveHistory(tx: HistoryTx, moves: KeyMoves) {
  if (moves.size === 0) return [];
  const daysStore = tx.objectStore('days');
  const log = tx.objectStore('reviewLog');
  const [days, entries, logKeys] = await Promise.all([
    daysStore.getAll(),
    log.getAll(),
    log.getAllKeys(),
  ]);
  const dayWrites = days
    .map((day) => [day, rekeyDay(day, moves)] as const)
    .filter(([day, next]) => next !== day)
    .map(
      ([, next]) =>
        () =>
          daysStore.put(next),
    );
  const logWrites = entries.flatMap((entry, i) => {
    const to = moves.get(entry.cardKey);
    return to ? [() => log.put({ ...entry, cardKey: to }, logKeys[i])] : [];
  });
  return [...dayWrites, ...logWrites];
}
