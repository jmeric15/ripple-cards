import { describe, expect, it } from 'vitest';
import { ApkgRefusal } from './refusal';
import { openDatabase } from './sqlite';
import { sqliteBytes } from './testSqlite';

// Damaged or hostile collections are refused as ApkgRefusal before they can exhaust memory or the
// call stack (a RangeError would be a bug), as the zip reader does (19.1a code review).
const PAGE = 512;
const TABLE_INTERIOR = 0x05;
const TABLE_LEAF = 0x0d;
const ROOT = 2; // the first table created gets page 2
const SQLITE_MAX_DEPTH = 20; // SQLite's BTCURSOR_MAX_DEPTH: a deeper b-tree is corrupt to it too

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
const pageStart = (page: number) => (page - 1) * PAGE;

/** One table `t` holding one row with a text of `length` characters. */
const oneRow = (length: number) =>
  sqliteBytes(
    (db) => {
      db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT)');
      db.prepare('INSERT INTO t VALUES (1, ?)').run('x'.repeat(length));
    },
    { pageSize: PAGE },
  );

/** `t` rewritten as interior pages with no cells, chained `levels` pages deep to an empty leaf. */
function chain(levels: number) {
  const bytes = oneRow(30_000); // ~60 overflow pages after the root, to rewrite
  for (let level = 1; level <= levels; level++) {
    const at = pageStart(ROOT + level - 1);
    bytes.fill(0, at, at + 12);
    bytes[at] = level < levels ? TABLE_INTERIOR : TABLE_LEAF;
    if (level < levels) viewOf(bytes).setUint32(at + 8, ROOT + level);
  }
  return bytes;
}

describe('a record size larger than the file', () => {
  it('is refused before a buffer that size is made', () => {
    const bytes = oneRow(300); // kept whole, so its cell starts mid-page with room to read on
    expect(bytes[pageStart(ROOT)]).toBe(TABLE_LEAF);
    const cell = pageStart(ROOT) + viewOf(bytes).getUint16(pageStart(ROOT) + 8);
    bytes.set([0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x7f], cell); // payload size 2^49 − 1
    const db = openDatabase(bytes);
    expect(() => db.table('t')).toThrow(ApkgRefusal);
  });
});

describe('b-tree depth', () => {
  it(`reads a tree ${SQLITE_MAX_DEPTH} pages deep, as SQLite does`, () => {
    expect(openDatabase(chain(SQLITE_MAX_DEPTH)).table('t')).toEqual([]);
  });

  it('refuses one page deeper, before a hostile nesting runs the stack out', () => {
    const db = openDatabase(chain(SQLITE_MAX_DEPTH + 1));
    expect(() => db.table('t')).toThrow(ApkgRefusal);
  });
});
