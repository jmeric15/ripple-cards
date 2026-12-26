// Test helper (19.1a plan Step 2): database bytes written by real SQLite (node:sqlite), so the
// reader is checked against SQLite's own writer, not against a writer of ours.
type SqlParam = null | number | bigint | string | Uint8Array;
export interface SqliteWriter {
  exec(sql: string): void;
  prepare(sql: string): {
    run(...values: SqlParam[]): unknown;
    get(...values: SqlParam[]): unknown;
  };
}
const { DatabaseSync } = (await import('node:sqlite' as string)) as {
  DatabaseSync: new (path: string) => SqliteWriter & {
    serialize(): Uint8Array<ArrayBuffer>;
    close(): void;
  };
};

export interface Layout {
  /** Bytes per page: a power of two from 512 to 65,536. Default 4,096. */
  pageSize?: number;
  encoding?: 'UTF-8' | 'UTF-16le' | 'UTF-16be';
}

/**
 * The bytes of a fresh database once `build` has run on it: SQL, or a function given the
 * database (for bound values; node:sqlite binds a JS number as REAL, so pass integers as bigint).
 */
export function sqliteBytes(
  build: string | ((db: SqliteWriter) => void),
  { pageSize = 4096, encoding = 'UTF-8' }: Layout = {},
): Uint8Array<ArrayBuffer> {
  const db = new DatabaseSync(':memory:');
  // Both must be set before the first table is written.
  db.exec(`PRAGMA page_size = ${pageSize}; PRAGMA encoding = '${encoding}'`);
  if (typeof build === 'string') db.exec(build);
  else build(db);
  const bytes = db.serialize();
  db.close();
  return bytes;
}

/**
 * A copy of `bytes` with the one occurrence of ASCII `from` replaced by `to`, which must be as
 * long, so every length and offset in the file stays right.
 */
export function patchText(bytes: Uint8Array, from: string, to: string): Uint8Array<ArrayBuffer> {
  if (from.length !== to.length) throw new Error(`"${to}" isn't as long as "${from}"`);
  const text = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');
  const at = text.indexOf(from);
  if (at < 0 || text.indexOf(from, at + 1) >= 0) {
    throw new Error(`expected "${from}" exactly once in the database`);
  }
  const patched = bytes.slice();
  const replacement = Array.from(to, (char) => char.charCodeAt(0));
  patched.set(replacement, at);
  return patched;
}
