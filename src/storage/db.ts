import {
  openDB,
  type DBSchema,
  type IDBPDatabase,
  type IDBPObjectStore,
  type StoreNames,
} from 'idb';
import type { Outcome, Schedule } from '../schedule/scheduler';
import type { Level, ReviewGame } from '../schedule/stage';

/** A card as kept on the phone. Its `key` is `cardKey` of the card (see src/cards/cardKey.ts). */
export interface StoredCard {
  key: string;
  front: string;
  back: string;
  example?: string;
  notes?: string;
  tags: string[];
  /** The card's deck, normalised; absent for the default deck. Read through deckOf. */
  deck?: string;
  id?: string;
  archived: boolean;
  /** Epoch milliseconds. */
  createdAt: number;
  /** Absent until the card's first review. */
  schedule?: Schedule;
  /** The highest level (1–5) a right answer has reached; 1 after a missed first answer. Absent
   * until the card's first answer since milestone 6: read through bestLevel. */
  best?: Level;
  /** The back-to-front direction's progress (src/cards/reverse.ts); absent until its first answer. */
  reverse?: ReverseFields;
}

/** A word's back-to-front progress: its own schedule and best level, as the forward card keeps. */
export interface ReverseFields {
  schedule?: Schedule;
  best?: Level;
}

/** One local day's practice: its queue, fixed when first built, and each card's first result. */
export interface DayRecord {
  day: string; // localDayKey: YYYY-MM-DD
  reviews: string[];
  newCards: string[];
  /** Each review's game, fixed with the queue so an answer can't move a card's round. Absent on a
   * record built before milestone 9: read the games through dayGames. */
  games?: Record<string, ReviewGame>;
  /** On a day built before milestone 9: the reviews that play typing. New days carry `games`;
   * an older record keeps this list (re-keying still moves it) and dayGames reads it. */
  typing?: string[];
  /** Card key → the first outcome that day; later answers don't change it. */
  answered: Record<string, Outcome>;
  /** Set once the day is seen complete, so later archiving or editing can't reopen it. */
  complete?: true;
  /** Keep going: one key list per extra round of new words, in the order they were added. Never
   * part of the queue, so they can't untick the day. */
  extraRounds?: string[][];
  /** Journey steps (stepsOf) when the day was first opened, so the day's own steps are the
   * difference. Absent on days built before milestone 6, and on idle days filled in later. */
  stepsAtStart?: number;
}

/** A card's two fields, as a wrong pick names the one its text comes from. */
export const CARD_SIDES = ['front', 'back'] as const;
export type CardSide = (typeof CARD_SIDES)[number];

/**
 * The wrong option an answer picked: its text exactly as shown, and the field of the stored
 * (forward) words it comes from. Forward Multiple choice, Swipe and Matching show backs; on a
 * back-to-front card they show fronts, grouped with " / "; Pick the word shows fronts. A text may
 * name several words (a back shared by several, a group of fronts).
 */
export interface WrongPick {
  side: CardSide;
  text: string;
}

/** One answer that fed the scheduler. A re-ask at the end of a session isn't logged. */
export interface ReviewEntry {
  cardKey: string;
  day: string;
  at: number; // epoch ms
  outcome: Outcome;
  /** Epoch ms: when the card fell due after this answer, so its gap then is due − at. Absent on
   * answers saved before milestone 3. */
  due?: number;
  /** The wrong option picked, on answers saved from milestone 13 by the games that offer options. */
  picked?: WrongPick;
}

/** Every key in the day's queue, reviews first: the one definition of what the queue holds. */
export const queueKeys = (day: DayRecord) => [...day.reviews, ...day.newCards];

/** Every key the day can answer: its queue, then its extra rounds. */
export const dayKeys = (day: DayRecord) => [...queueKeys(day), ...(day.extraRounds ?? []).flat()];

export interface RippleSchema extends DBSchema {
  cards: { key: string; value: StoredCard };
  days: { key: string; value: DayRecord };
  reviewLog: { key: number; value: ReviewEntry };
}

export type RippleDb = IDBPDatabase<RippleSchema>;

/** What reading the `days` store in date order needs, from a transaction of any shape. */
export type DaysCursor = Pick<
  IDBPObjectStore<RippleSchema, ArrayLike<StoreNames<RippleSchema>>, 'days', IDBTransactionMode>,
  'openCursor'
>;

const DB_NAME = 'ripple';
// Only goes up: a phone on version N can't open N - 1, so roll back by a fix, never a revert.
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

/** Runs `writes` in `tx` and awaits the commit, all or nothing: a write that throws synchronously
 * (e.g. DataCloneError) doesn't abort the ones before it, so this aborts `tx` and rethrows. */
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
