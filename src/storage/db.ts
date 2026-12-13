import { openDB, type DBSchema, type IDBPDatabase, type StoreNames } from 'idb';
import type { Outcome, Schedule } from '../schedule/scheduler';

/** A card as kept on the phone. Its `key` is `cardKey` of the card (see src/cards/cardKey.ts). */
export interface StoredCard {
  key: string;
  front: string;
  back: string;
  example?: string;
  notes?: string;
  tags: string[];
  id?: string;
  archived: boolean;
  /** Epoch milliseconds. */
  createdAt: number;
  /** Absent until the card's first review. */
  schedule?: Schedule;
}

/** One local day's practice: its queue, fixed when first built, and each card's first result. */
export interface DayRecord {
  /** `localDayKey` of the day (YYYY-MM-DD). */
  day: string;
  reviews: string[];
  newCards: string[];
  /** Card key → the first outcome that day; later answers don't change it. */
  answered: Record<string, Outcome>;
}

/** One answer that fed the scheduler. A re-ask at the end of a session isn't logged. */
export interface ReviewEntry {
  cardKey: string;
  day: string;
  /** Epoch milliseconds. */
  at: number;
  outcome: Outcome;
}

/** Every key in the day's queue, reviews first: the one definition of what the queue holds. */
export const queueKeys = (day: DayRecord) => [...day.reviews, ...day.newCards];

interface RippleSchema extends DBSchema {
  cards: { key: string; value: StoredCard };
  days: { key: string; value: DayRecord };
  reviewLog: { key: number; value: ReviewEntry };
}

export type RippleDb = IDBPDatabase<RippleSchema>;

const DB_NAME = 'ripple';
// Only ever goes up: a phone already on version N can't open the database as N - 1, so roll back
// with a forward fix, never by reverting a bump.
const DB_VERSION = 2;

/** Opens (creating or upgrading) the app's database. Later versions add stores in `upgrade`. */
export function openRippleDb(): Promise<RippleDb> {
  return openDB<RippleSchema>(DB_NAME, DB_VERSION, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) db.createObjectStore('cards', { keyPath: 'key' });
      if (oldVersion < 2) {
        db.createObjectStore('days', { keyPath: 'day' });
        db.createObjectStore('reviewLog', { autoIncrement: true });
      }
    },
  });
}

export const getAllCards = (db: RippleDb) => db.getAll('cards');

const ignore = () => {};

/** A read-write transaction whose failure surfaces only through what the caller awaits. */
export function writeTransaction<const Names extends ArrayLike<StoreNames<RippleSchema>>>(
  db: RippleDb,
  stores: Names,
) {
  const tx = db.transaction(stores, 'readwrite');
  tx.done.catch(ignore); // an abort before the caller awaits `done` mustn't go unhandled
  return tx;
}

/**
 * Starts `writes` in `tx` and waits for it to commit, all or nothing. A write that throws
 * synchronously (e.g. DataCloneError) doesn't abort the writes before it, so this aborts the
 * transaction and rethrows.
 */
export async function commitWrites(
  tx: { abort(): void; done: Promise<void> },
  writes: (() => Promise<unknown>)[],
): Promise<void> {
  const started: Promise<unknown>[] = [];
  try {
    for (const write of writes) started.push(write());
  } catch (error) {
    tx.abort();
    for (const pending of started) pending.catch(ignore);
    throw error;
  }
  await Promise.all([...started, tx.done]);
}
