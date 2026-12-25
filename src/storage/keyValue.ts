// Small facts about this phone kept in localStorage, outside IndexedDB and the backup file.

export type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'>;

// `localStorage` is resolved inside each `try`: merely reading it throws when site data is blocked.

/** A phone fact's stored text: null when unset, undefined when storage can't be read. */
export function readKey(key: string, store?: KeyValueStore): string | null | undefined {
  try {
    return (store ?? localStorage).getItem(key);
  } catch {
    return undefined; // storage can throw in private mode
  }
}

/** Stores a phone fact; a storage that refuses (quota, private mode) is ignored. */
export function writeKey(key: string, value: string, store?: KeyValueStore): void {
  try {
    (store ?? localStorage).setItem(key, value);
  } catch {
    // Refused: what a lost write costs is each caller's to say.
  }
}
