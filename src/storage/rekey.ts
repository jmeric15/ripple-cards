import type { IDBPTransaction, StoreNames } from 'idb';
import { reverseKey } from '../cards/reverse';
import type { DayRecord, RippleSchema } from './db';

/** Old card key → new card key. */
export type KeyMoves = ReadonlyMap<string, string>;

/** A read-write transaction of any shape; it must include every store in KEYED_STORES but cards. */
type KeyedTx = IDBPTransaction<RippleSchema, ArrayLike<StoreNames<RippleSchema>>, 'readwrite'>;

const unique = (keys: string[]) => [...new Set(keys)];

/** `moves` with each word's back-to-front key moving beside it: a → b also moves rev:a → rev:b. */
const withReverseMoves = (moves: KeyMoves): KeyMoves =>
  new Map([
    ...moves,
    ...[...moves].map(([from, to]) => [reverseKey(from), reverseKey(to)] as const),
  ]);

/** `record` under moved keys; a moved key never overwrites the new key's own value. Built by
 * fromEntries, so a "__proto__" key from a backup stays a plain key. */
function remapRecord<T>(record: Record<string, T>, moves: KeyMoves): Record<string, T> {
  const out = new Map<string, T>();
  for (const [key, value] of Object.entries(record)) {
    const to = moves.get(key) ?? key;
    if (!out.has(to) || !moves.has(key)) out.set(to, value);
  }
  return Object.fromEntries(out);
}

/**
 * The day with every card key in `moves` replaced (and each word's back-to-front key beside it),
 * each list deduped (first occurrence kept) and `newCards` cleared of keys also in `reviews`; when
 * both keys were answered, the new key's own outcome and game win. Returns `day` itself when no
 * key moves, so callers can skip the write.
 */
export function rekeyDay(day: DayRecord, wordMoves: KeyMoves): DayRecord {
  const moves = withReverseMoves(wordMoves);
  const moved = (key: string) => moves.get(key) ?? key;
  const touched = (keys: string[]) => keys.some((key) => moves.has(key));
  const lists = [day.reviews, day.newCards, day.typing ?? [], ...(day.extraRounds ?? [])];
  const records = [day.answered, day.games ?? {}].map(Object.keys);
  if (!lists.some(touched) && !records.some(touched)) return day;

  const remap = (keys: string[]) => unique(keys.map(moved));
  const reviews = remap(day.reviews);
  const next: DayRecord = {
    ...day,
    reviews,
    newCards: remap(day.newCards).filter((key) => !reviews.includes(key)),
    answered: remapRecord(day.answered, moves),
  };
  if (day.games) next.games = remapRecord(day.games, moves);
  if (day.typing) next.typing = remap(day.typing);
  if (day.extraRounds) next.extraRounds = day.extraRounds.map(remap);
  return next;
}

/**
 * The writes that point every day record, review-log entry and picture at the moved keys (each
 * word's back-to-front key too, for days and the log), for the caller to run with `commitWrites` in
 * the same transaction as the cards it re-keys. Log entries are put back under their own primary
 * keys, so their order and count don't change. A picture moves only with its forward key: none is
 * kept under a back-to-front one.
 */
export async function moveKeyedRecords(tx: KeyedTx, moves: KeyMoves) {
  if (moves.size === 0) return [];
  const daysStore = tx.objectStore('days');
  const log = tx.objectStore('reviewLog');
  const pictures = tx.objectStore('pictures');
  // One get per moved key, never getAll: the other pictures' bytes stay unread.
  const [days, entries, logKeys, moved] = await Promise.all([
    daysStore.getAll(),
    log.getAll(),
    log.getAllKeys(),
    Promise.all([...moves.keys()].map((from) => pictures.get(from))),
  ]);
  const dayWrites = days
    .map((day) => [day, rekeyDay(day, moves)] as const)
    .filter(([day, next]) => next !== day)
    .map(
      ([, next]) =>
        () =>
          daysStore.put(next),
    );
  // rekeyDay pairs the days' keys itself; the log's are paired here.
  const logMoves = withReverseMoves(moves);
  const logWrites = entries.flatMap((entry, i) => {
    const to = logMoves.get(entry.cardKey);
    return to ? [() => log.put({ ...entry, cardKey: to }, logKeys[i])] : [];
  });
  const pictureWrites = moved.flatMap((picture) => {
    const to = picture && moves.get(picture.cardKey);
    return to
      ? [() => pictures.delete(picture.cardKey), () => pictures.put({ ...picture, cardKey: to })]
      : [];
  });
  return [...dayWrites, ...logWrites, ...pictureWrites];
}
