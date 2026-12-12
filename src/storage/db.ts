import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Schedule } from '../schedule/scheduler';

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

interface RippleSchema extends DBSchema {
  cards: { key: string; value: StoredCard };
}

export type RippleDb = IDBPDatabase<RippleSchema>;

const DB_NAME = 'ripple';
const DB_VERSION = 1;

/** Opens (creating or upgrading) the app's database. Later versions add stores in `upgrade`. */
export function openRippleDb(): Promise<RippleDb> {
  return openDB<RippleSchema>(DB_NAME, DB_VERSION, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) db.createObjectStore('cards', { keyPath: 'key' });
    },
  });
}

export const getAllCards = (db: RippleDb) => db.getAll('cards');
