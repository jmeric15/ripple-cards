import { describe, expect, it } from 'vitest';
import { ApkgRefusal } from './refusal';
import { openDatabase } from './sqlite';
import { sqliteBytes } from './testSqlite';

// Damaged or hostile collections are refused as ApkgRefusal before they can exhaust memory, time or
// the call stack (a RangeError would be a bug), as the zip reader does; and schema text and stored
// text read exactly as SQLite has them (19.1a-2 code review r1).
const PAGE = 512;
const TABLE_INTERIOR = 0x05;
const TABLE_LEAF = 0x0d;
const ROOT = 2; // the first table created gets page 2
const SQLITE_MAX_DEPTH = 20; // SQLite's BTCURSOR_MAX_DEPTH: a deeper b-tree is corrupt to it too
const NINE_BYTE_MINUS_ONE = Array<number>(9).fill(0xff); // a varint of −1
// oneRow(300)'s cell: payload size (2 bytes, 304) and rowid (1 byte), then the record, whose
// header is 4 bytes: its size, a null for the id, the text's 2-byte serial type.
const RECORD_AT = 3;
const RECORD_HEADER = 4;
const LINEAR_LIMIT_MS = 500; // the quadratic comment strip took seconds on this schema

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

/** oneRow(300), kept whole so its cell starts mid-page with room to read on, and that cell. */
function shortRow() {
  const bytes = oneRow(300);
  expect(bytes[pageStart(ROOT)]).toBe(TABLE_LEAF);
  const cell = pageStart(ROOT) + viewOf(bytes).getUint16(pageStart(ROOT) + 8);
  expect(bytes[cell + RECORD_AT]).toBe(RECORD_HEADER);
  return { bytes, cell };
}

const refusesTable = (bytes: Uint8Array) => {
  const db = openDatabase(bytes);
  expect(() => db.table('t')).toThrow(ApkgRefusal);
};

describe('record sizes', () => {
  it('refuses one larger than the file before a buffer that size is made', () => {
    const { bytes, cell } = shortRow();
    bytes.set([0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x7f], cell); // payload size 2^49 − 1
    refusesTable(bytes);
  });

  it('refuses a payload size of −1 (a nine-byte varint)', () => {
    const { bytes, cell } = shortRow();
    bytes.set(NINE_BYTE_MINUS_ONE, cell);
    refusesTable(bytes);
  });

  it('refuses a record header size of −1, or of 0, rather than reading the row as nulls', () => {
    const minusOne = shortRow();
    minusOne.bytes.set(NINE_BYTE_MINUS_ONE, minusOne.cell + RECORD_AT);
    refusesTable(minusOne.bytes);
    const zero = shortRow();
    zero.bytes[zero.cell + RECORD_AT] = 0;
    refusesTable(zero.bytes);
  });

  it('refuses a record header whose last type runs past its end', () => {
    const { bytes, cell } = shortRow();
    bytes[cell + RECORD_AT] = RECORD_HEADER - 1; // the text's 2-byte type now ends past it
    refusesTable(bytes);
  });

  it('refuses cell pointers that share one cell once the rows outgrow the file', () => {
    const { bytes, cell } = shortRow();
    const pointers = 8;
    viewOf(bytes).setUint16(pageStart(ROOT) + 3, pointers);
    for (let i = 0; i < pointers; i++) {
      viewOf(bytes).setUint16(pageStart(ROOT) + 8 + 2 * i, cell - pageStart(ROOT));
    }
    refusesTable(bytes);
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

describe('schema and text', () => {
  it('strips comments in linear time, even many that never close', () => {
    const unclosed = '/* '.repeat(80_000);
    const bytes = sqliteBytes(
      `CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT DEFAULT '${unclosed}')`,
      {
        pageSize: 65536,
      },
    );
    const db = openDatabase(bytes);
    const started = performance.now();
    db.table('t');
    expect(performance.now() - started).toBeLessThan(LINEAR_LIMIT_MS);
  });

  it('reads a comment between a column name and its type as a space', () => {
    const bytes = sqliteBytes(
      "CREATE TABLE t (id INTEGER PRIMARY KEY, a/*x*/TEXT); INSERT INTO t VALUES (1, 'b');",
    );
    expect(openDatabase(bytes).table('t')).toEqual([{ id: 1, a: 'b' }]);
  });

  it('keeps a byte order mark at the start of stored text', () => {
    const bytes = sqliteBytes((db) => {
      db.exec('CREATE TABLE t (v TEXT)');
      db.prepare('INSERT INTO t VALUES (?)').run('\uFEFFкошка');
    });
    expect(openDatabase(bytes).table('t')).toEqual([{ v: '\uFEFFкошка' }]);
  });
});

describe('columns missing from older records', () => {
  it('refuses more filled-in nulls than the file has bytes; one added column still reads', () => {
    const build = (columns: number) =>
      sqliteBytes(
        (db) => {
          db.exec('CREATE TABLE t (a)');
          for (let i = 0; i < 300; i++) db.exec('INSERT INTO t VALUES (NULL)');
          for (let i = 1; i <= columns; i++) db.exec(`ALTER TABLE t ADD COLUMN c${i}`);
        },
        { pageSize: PAGE },
      );
    expect(openDatabase(build(1)).table('t')[0]).toEqual({ a: null, c1: null });
    const wide = build(20); // 300 rows × 20 missing columns: 6,000 nulls from a few KB
    expect(wide.length).toBeLessThan(300 * 20);
    refusesTable(wide);
  });
});
