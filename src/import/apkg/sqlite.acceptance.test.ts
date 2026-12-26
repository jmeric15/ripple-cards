import { describe, expect, it } from 'vitest';
import { ApkgRefusal } from './refusal';
import { openDatabase, type SqlValue } from './sqlite';
import { patchText, sqliteBytes } from './testSqlite';
import { zipBytes } from './testZip';

// Acceptance, 19.1a plan v2 Step 2 (SQLite reader). Sources: request.md:19 "M19 Anki .apkg import,
// all in the browser (nothing leaves the phone)"; milestone:N = .git/ripple-m17-20-plan.md line N:
// 113-116 (R3) "sql.js can't open schema-18 tables declared COLLATE unicase … A reader of our own
// only walks b-trees, so collations don't matter, and the tables needed … are rowid tables";
// 329-332 "header and page size, sqlite_schema for root pages, table b-tree interior and leaf
// pages, overflow pages, record decoding (an INTEGER PRIMARY KEY read from the rowid). Rowid tables
// only … A file that isn't SQLite, or a table that's missing, gives a message saying so"; 333-334
// "multi-level b-trees (thousands of rows), overflow pages (a long field) … a damaged file".
// SQLite file-format facts are plan Step 2's own. Refusals are pinned as ApkgRefusal, with a
// message only where the milestone says what it says (index.md, Unsettled).

/** Opening the bytes and reading one table: the one call a damaged file must fail. */
const readTable = (bytes: Uint8Array, name: string) => openDatabase(bytes).table(name);
const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
/** Every whole number from `first` to `last`. */
const range = (first: number, last: number) =>
  Array.from({ length: last - first + 1 }, (_, i) => first + i);
/** Text of exactly `length` characters that never repeats a stretch, so a shifted byte shows. */
const textOfLength = (length: number, word = '') => {
  let text = '';
  for (let i = 0; text.length < length; i++) text += `${word}${i} `;
  return text.slice(0, length);
};

const SMALL_PAGE = 512;
const DEFAULT_PAGE = 4096;
const LARGEST_PAGE = 65536;
/** Byte offsets in the database header. */
const HEADER = { pageSize: 16, freelistCount: 36, textEncoding: 56, page1Tree: 100 };
const TABLE_INTERIOR = 0x05;
const TABLE_LEAF = 0x0d;
const INDEX_LEAF = 0x0a;
// The first table made in a fresh database has its root on page 2, and a root page never moves.
const FIRST_ROOT = 2;

/** A database whose one table, `rows`, holds each text in turn as `body`, rowids from 1. */
const rowsOf = (texts: string[], pageSize = DEFAULT_PAGE) =>
  sqliteBytes(
    (db) => {
      db.exec('CREATE TABLE rows (id INTEGER PRIMARY KEY, body TEXT)');
      const insert = db.prepare('INSERT INTO rows (body) VALUES (?)');
      for (const text of texts) insert.run(text);
    },
    { pageSize },
  );
const rowsRead = (texts: string[]) => texts.map((body, i) => ({ id: i + 1, body }));
const pageOf = (bytes: Uint8Array, pageSize: number, page: number) =>
  bytes.subarray((page - 1) * pageSize, page * pageSize);

describe('record decoding: every storage class (milestone:330)', () => {
  // Each width's largest and smallest value, then one past each (serial types 1–6)
  const INTEGER_EDGES = [
    127, -128, 128, -129, 32767, -32768, 32768, -32769, 8388607, -8388608, 8388608, -8388609,
    2147483647, -2147483648, 2147483648, -2147483649, 140737488355327, -140737488355328,
    140737488355328, -140737488355329, 9007199254740991, -9007199254740991,
  ];
  // [SQL literal, value read back]: integers within ±(2^53 − 1) as numbers, past that as bigint
  // (plan Step 2); 0 and 1 have serial types of their own (8 and 9)
  const KINDS: [string, SqlValue][] = [
    ['NULL', null],
    ['0', 0],
    ['1', 1],
    ...INTEGER_EDGES.map((n): [string, SqlValue] => [String(n), n]),
    ['9007199254740992', 9007199254740992n],
    ['-9007199254740992', -9007199254740992n],
    ['9223372036854775807', 9223372036854775807n],
    ['-9223372036854775808', -9223372036854775808n],
    ["'ко́шка'", 'ко́шка'], // with a combining stress mark
    ["''", ''],
    ["X'00FF10'", Uint8Array.of(0x00, 0xff, 0x10)],
    ["X''", new Uint8Array()],
  ];

  it('reads null, integers of every width, text and blobs under the column names', () => {
    // A quoted column name, and a table constraint holding commas (plan Step 2: unquoted, skipped)
    const table = `CREATE TABLE kinds (id INTEGER PRIMARY KEY, "v",
      CHECK (typeof(v) IN ('null', 'integer', 'text', 'blob')));`;
    const bytes = sqliteBytes(
      table + KINDS.map(([literal]) => `INSERT INTO kinds (v) VALUES (${literal});`).join(''),
    );
    expect(readTable(bytes, 'kinds')).toEqual(KINDS.map(([, v], i) => ({ id: i + 1, v })));
  });

  it('reads a float as 64 bits, not 32', () => {
    const bytes = sqliteBytes('CREATE TABLE f (v); INSERT INTO f VALUES (0.1);');
    // 0.1 as a 32-bit float is off by 1.5e-9, so this tolerance tells the two apart
    expect(readTable(bytes, 'f')[0].v).toBeCloseTo(0.1, 15);
  });

  it('reads an empty table as no rows, and a one-row table as one', () => {
    const db = openDatabase(sqliteBytes('CREATE TABLE blank (a); CREATE TABLE one (a);'));
    expect(db.table('blank')).toEqual([]);
    expect(readTable(rowsOf(['only']), 'rows')).toEqual([{ id: 1, body: 'only' }]);
  });
});

describe('rowid aliases and Anki schemas (milestone:113-116, 330)', () => {
  // Anki 26.11's spellings (R3): `integer PRIMARY KEY`, `integer NOT NULL PRIMARY KEY`, `integer
  // PRIMARY KEY NOT NULL`, notes' `--` comment, and COLLATE unicase, which real SQLite only lets
  // the test write as NOCASE, patched to unicase afterwards
  const anki26 = patchText(
    sqliteBytes(`
      CREATE TABLE col (id integer PRIMARY KEY, crt integer NOT NULL);
      CREATE TABLE notetypes (
        id integer NOT NULL PRIMARY KEY,
        name text NOT NULL COLLATE  NOCASE
      );
      CREATE TABLE decks (id integer PRIMARY KEY NOT NULL, name text NOT NULL);
      CREATE TABLE notes (
        id integer PRIMARY KEY,
        flds text NOT NULL,
        -- The use of type integer for sfld is deliberate, because it means that integer values in
        -- this field will sort numerically.
        sfld integer NOT NULL
      );
      INSERT INTO col VALUES (1, 1766707200);
      INSERT INTO notetypes VALUES (1766707200001, 'Basic');
      INSERT INTO decks VALUES (1766707200002, 'Russian' || char(31) || 'Animals');
      INSERT INTO notes VALUES (1766707200003, 'кошка' || char(31) || 'cat', 'кошка');
    `),
    'COLLATE  NOCASE',
    'COLLATE unicase',
  );

  it.each([
    ['col', [{ id: 1, crt: 1766707200 }]],
    ['notetypes', [{ id: 1766707200001, name: 'Basic' }]],
    ['decks', [{ id: 1766707200002, name: 'Russian\u001fAnimals' }]],
    ['notes', [{ id: 1766707200003, flds: 'кошка\u001fcat', sfld: 'кошка' }]],
  ])('reads %s with its id from the rowid', (table, rows) => {
    expect(readTable(anki26, table)).toEqual(rows);
  });

  // Older Anki wrote its schema in lower case, a /* n */ comment after each column (plan Step 2)
  it('reads older Anki’s lower-case schema and its ids', () => {
    const bytes = sqliteBytes(`
      CREATE TABLE notes (
          id              integer primary key,   /* 0 */
          guid            text not null,         /* 1 */
          flds            text not null          /* 2 */
      );
      INSERT INTO notes VALUES (1300000000000, 'f(Gw4v', 'да' || char(31) || 'yes');
    `);
    expect(readTable(bytes, 'notes')).toEqual([
      { id: 1300000000000, guid: 'f(Gw4v', flds: 'да\u001fyes' },
    ]);
  });

  // Rowids are varints: −1 and 2^63 − 1 take 9 bytes, 2^50 and 2^53 + 1 take 8; they follow the
  // same number-or-bigint rule as other integers, so the alias equals the same value in a column
  it('reads rowid aliases of −1, 2^50, 2^53 + 1 and 2^63 − 1, in rowid order', () => {
    const bytes = sqliteBytes(`
      CREATE TABLE big (id INTEGER PRIMARY KEY, copy);
      INSERT INTO big VALUES (9223372036854775807, 9223372036854775807), (-1, -1),
        (1125899906842624, 1125899906842624), (9007199254740993, 9007199254740993);
    `);
    expect(readTable(bytes, 'big')).toEqual([
      { id: -1, copy: -1 },
      { id: 1125899906842624, copy: 1125899906842624 },
      { id: 9007199254740993n, copy: 9007199254740993n },
      { id: 9223372036854775807n, copy: 9223372036854775807n },
    ]);
  });

  // In SQLite, INTEGER PRIMARY KEY DESC is not a rowid alias: its value is in the record
  it('reads an INTEGER PRIMARY KEY DESC column from the record, not the rowid', () => {
    const bytes = sqliteBytes(
      "CREATE TABLE d (id INTEGER PRIMARY KEY DESC, v); INSERT INTO d VALUES (100, 'a');",
    );
    expect(readTable(bytes, 'd')).toEqual([{ id: 100, v: 'a' }]);
  });

  // plan Step 2: a column added later without a DEFAULT is missing from older records
  it('reads null for a column added after a row was written', () => {
    const bytes = sqliteBytes(`
      CREATE TABLE notes (id INTEGER PRIMARY KEY, flds TEXT);
      INSERT INTO notes VALUES (1, 'before');
      ALTER TABLE notes ADD COLUMN data TEXT;
      INSERT INTO notes VALUES (2, 'after', 'extra');
    `);
    expect(readTable(bytes, 'notes')).toEqual([
      { id: 1, flds: 'before', data: null },
      { id: 2, flds: 'after', data: 'extra' },
    ]);
  });
});

describe('b-tree and overflow pages (milestone:329-330, 333)', () => {
  it('reads 5,000 rows on 512-byte pages, three levels deep, in rowid order', () => {
    const texts = range(1, 5000).map((id) => `row ${id}`);
    const bytes = rowsOf(texts, SMALL_PAGE);
    // Guard: the root and its first child are both interior pages, so the tree has ≥ 3 levels
    const root = pageOf(bytes, SMALL_PAGE, FIRST_ROOT);
    const firstChild = viewOf(root).getUint32(viewOf(root).getUint16(12));
    expect([root[0], pageOf(bytes, SMALL_PAGE, firstChild)[0]]).toEqual([
      TABLE_INTERIOR,
      TABLE_INTERIOR,
    ]);
    expect(readTable(bytes, 'rows')).toEqual(rowsRead(texts));
  });

  it('finds 30 tables when sqlite_schema itself spans pages, its rows overflowing', () => {
    // Each CREATE TABLE is over 477 bytes, more than a 512-byte page keeps locally
    const columns = range(1, 16).map((n) => `a_rather_long_column_name_${n}`);
    const bytes = sqliteBytes(
      range(1, 30)
        .map(
          (n) =>
            `CREATE TABLE t${n} (id INTEGER PRIMARY KEY, ${columns.join(' TEXT, ')} TEXT);` +
            `INSERT INTO t${n} (id, ${columns[0]}) VALUES (${n}, 'table ${n}');`,
        )
        .join(''),
      { pageSize: SMALL_PAGE },
    );
    expect(bytes[HEADER.page1Tree]).toBe(TABLE_INTERIOR);
    const db = openDatabase(bytes);
    const nulls = Object.fromEntries(columns.slice(1).map((column) => [column, null]));
    for (const n of range(1, 30)) {
      expect(db.table(`t${n}`)).toEqual([{ id: n, [columns[0]]: `table ${n}`, ...nulls }]);
    }
  });

  it('reads the rows left after deleting most of a table (free pages)', () => {
    const bytes = sqliteBytes(
      `CREATE TABLE rows (id INTEGER PRIMARY KEY, body TEXT);
       WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 3000)
       INSERT INTO rows SELECT i, 'row ' || i FROM n;
       DELETE FROM rows WHERE id BETWEEN 500 AND 2500;`,
      { pageSize: SMALL_PAGE },
    );
    expect(viewOf(bytes).getUint32(HEADER.freelistCount)).toBeGreaterThan(0);
    expect(readTable(bytes, 'rows')).toEqual(
      [...range(1, 499), ...range(2501, 3000)].map((id) => ({ id, body: `row ${id}` })),
    );
  });

  it('reads 65,536-byte pages (stored as 1 in the header), with an overflowing row', () => {
    const texts = ['short', textOfLength(70000)];
    const bytes = rowsOf(texts, LARGEST_PAGE);
    expect(viewOf(bytes).getUint16(HEADER.pageSize)).toBe(1);
    expect(readTable(bytes, 'rows')).toEqual(rowsRead(texts));
  });

  it.each([SMALL_PAGE, DEFAULT_PAGE])(
    'reads a 100,000-character field on %i-byte pages, and the row after it',
    (pageSize) => {
      // Cyrillic, so two-byte characters fall across page boundaries
      const texts = [textOfLength(100000, 'кот '), 'the next row'];
      expect(readTable(rowsOf(texts, pageSize), 'rows')).toEqual(rowsRead(texts));
    },
  );

  // A row here is a NULL rowid alias and L ASCII characters, so its payload P is L + 4 (L ≤ 8,185).
  // Local payload (plan Step 2): all of it when P ≤ X = U − 35; else K when K ≤ X, else M. The
  // sweep crosses both branches on both page sizes; these lengths sit on the edges: P = X and
  // X + 1 (L = 473, 474 on 512-byte pages; 4,057, 4,058 on 4,096) and K = X and X + 1 (L = 981,
  // 982 on 512; 8,149, 8,150 on 4,096).
  const EDGES = [473, 474, 981, 982, 4057, 4058, 8149, 8150];
  const SWEEP = [...EDGES, ...range(0, 1242).map((i) => 300 + 7 * i)];

  it.each([SMALL_PAGE, DEFAULT_PAGE])(
    'reads text at every length of a sweep from 300 to 9,000 on %i-byte pages',
    (pageSize) => {
      const texts = SWEEP.map((length) => textOfLength(length));
      expect(readTable(rowsOf(texts, pageSize), 'rows')).toEqual(rowsRead(texts));
    },
  );
});

describe('refusals, each an ApkgRefusal (milestone:331-334)', () => {
  const notes = `CREATE TABLE notes (id INTEGER PRIMARY KEY, flds TEXT);
    INSERT INTO notes VALUES (1, 'кошка' || char(31) || 'cat');`;
  const notesRead = [{ id: 1, flds: 'кошка\u001fcat' }];
  /** Bytes with no pattern a reader could mistake for a header, the same on every run. */
  const noise = (length: number) => Uint8Array.from({ length }, (_, i) => (i * 2654435761) % 251);

  // milestone:331-332 "A file that isn't SQLite … gives a message saying so"
  it.each([
    ['empty bytes', new Uint8Array()],
    ['random bytes', noise(DEFAULT_PAGE)],
    ['a zip', zipBytes([{ name: 'collection.anki2', data: 'not a database' }])],
    [
      'a database whose header string is changed',
      patchText(sqliteBytes(notes), 'SQLite format 3', 'SQLite format 2'),
    ],
  ])('refuses %s as not a database', (_, bytes) => {
    expect(() => readTable(bytes, 'notes')).toThrow(ApkgRefusal);
    expect(() => readTable(bytes, 'notes')).toThrow(/SQLite|database/i);
  });

  // milestone:331-332 "or a table that's missing, gives a message saying so"; a view or an index
  // isn't a table (plan Step 2: type 'table')
  it.each(['cards', 'recent_notes', 'ix_notes_flds'])('refuses %s as a missing table', (name) => {
    const db = openDatabase(
      sqliteBytes(`${notes}
        CREATE VIEW recent_notes AS SELECT * FROM notes;
        CREATE INDEX ix_notes_flds ON notes (flds);`),
    );
    expect(db.table('notes')).toEqual(notesRead);
    expect(() => db.table(name)).toThrow(ApkgRefusal);
    expect(() => db.table(name)).toThrow(name);
  });

  // A fresh database: one page, no tables, text encoding still 0 (plan Step 2: read as UTF-8)
  it('refuses a table in a database with no tables yet as missing', () => {
    const bytes = sqliteBytes('');
    expect(viewOf(bytes).getUint32(HEADER.textEncoding)).toBe(0);
    const db = openDatabase(bytes);
    expect(() => db.table('notes')).toThrow(ApkgRefusal);
    expect(() => db.table('notes')).toThrow('notes');
  });

  // milestone:331 "Rowid tables only"; Anki 26.11 writes both spellings (R3). Pinned as a refusal
  // only: without a message (Unsettled) it can't be told apart from the damaged-page refusal a
  // WITHOUT ROWID table's index pages would give.
  it.each([
    ['fields', 'without rowid'],
    ['graves', 'WITHOUT ROWID'],
  ])('refuses %s, a table declared %s', (name, clause) => {
    const db = openDatabase(
      sqliteBytes(`${notes}
        CREATE TABLE ${name} (ntid integer NOT NULL, ord integer NOT NULL, PRIMARY KEY (ntid, ord))
          ${clause};
        INSERT INTO ${name} VALUES (1, 0);`),
    );
    expect(db.table('notes')).toEqual(notesRead);
    expect(() => db.table(name)).toThrow(ApkgRefusal);
  });

  // plan Step 2: text encoding 2 or 3, checked in the header when the database opens. Pinned at
  // openDatabase, as nothing else tells it apart from the missing-table refusal that UTF-16 schema
  // text read as UTF-8 would give later.
  it.each(['UTF-16le', 'UTF-16be'] as const)('refuses a %s database as it opens', (encoding) => {
    const bytes = sqliteBytes(notes, { encoding });
    expect(() => openDatabase(bytes)).toThrow(ApkgRefusal);
  });

  // Damage, found at openDatabase or at table(): each fault is put in bytes SQLite wrote
  const halfOf = (bytes: Uint8Array) =>
    bytes.slice(0, Math.floor(bytes.length / SMALL_PAGE / 2) * SMALL_PAGE);
  const withPage = (bytes: Uint8Array, pageSize: number, change: (page: Uint8Array) => void) => {
    change(pageOf(bytes, pageSize, FIRST_ROOT));
    return bytes;
  };
  it.each([
    ['half of a 5,000-row table', () => halfOf(rowsOf(range(1, 5000).map(String), SMALL_PAGE))],
    [
      'half of a table whose long row overflows',
      () => halfOf(rowsOf([textOfLength(1e5)], SMALL_PAGE)),
    ],
    [
      'an interior page whose right-most child pointer points at itself',
      () =>
        withPage(rowsOf(range(1, 2000).map(String), SMALL_PAGE), SMALL_PAGE, (root) => {
          expect(root[0]).toBe(TABLE_INTERIOR);
          viewOf(root).setUint32(8, FIRST_ROOT);
        }),
    ],
    [
      'a table root page with an index page’s type',
      () =>
        withPage(rowsOf(['a']), DEFAULT_PAGE, (root) => {
          expect(root[0]).toBe(TABLE_LEAF);
          root[0] = INDEX_LEAF;
        }),
    ],
    // Serial types 10 and 11 are reserved: the record of (NULL alias, 'QQ') is header size 3,
    // serial types 0 and 17 (text of 2 bytes), then QQ, and 17 becomes 10
    [
      'a record with the reserved serial type 10',
      () => patchText(rowsOf(['QQ']), '\u0003\u0000\u0011QQ', '\u0003\u0000\u000aQQ'),
    ],
    // More values than columns: a misparsed schema would otherwise shift every name
    [
      'records with more values than the schema has columns',
      () =>
        patchText(
          sqliteBytes(`CREATE TABLE rows (id INTEGER PRIMARY KEY, body TEXT, extra TEXT);
            INSERT INTO rows VALUES (1, 'кошка', 'cat');`),
          ', extra TEXT',
          '            ',
        ),
    ],
  ])('refuses %s', (_, damaged) => {
    const bytes = damaged();
    expect(() => readTable(bytes, 'rows')).toThrow(ApkgRefusal);
  });
});
