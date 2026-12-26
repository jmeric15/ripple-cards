// A read-only reader of a SQLite database held in memory (an Anki collection): each rowid table's
// rows by column name, in rowid order. Only walks table b-trees, so collations such as Anki's
// `unicase` don't matter; WITHOUT ROWID tables, UTF-16 text and indexes aren't read. Integers come
// back as numbers within ±(2^53 − 1), else as bigint. Inert until 19.1b reads Anki's tables.
import { ApkgRefusal } from './refusal';

// The file format (sqlite.org/fileformat.html): header fields and page kinds Ripple reads.
const MAGIC = 'SQLite format 3\u0000';
const HEADER_LENGTH = 100;
const MIN_PAGE = 512;
const LARGEST_PAGE = 65536;
const MIN_USABLE = 480;
const UTF16 = [2, 3];
const TABLE_INTERIOR = 0x05;
const TABLE_LEAF = 0x0d;
const SCHEMA_PAGE = 1;
/** SQLite's own limit (BTCURSOR_MAX_DEPTH): a deeper table b-tree is corrupt to it too. */
const MAX_DEPTH = 20;
/** Bytes per stored integer, by serial type 1–6. */
const INT_WIDTH = [0, 1, 2, 3, 4, 6, 8];
const WIDEST_NUMBER_INT = 6; // 48 bits: exact as a number
const MAX_EXACT = BigInt(Number.MAX_SAFE_INTEGER);

export const NOT_SQLITE = "This collection isn't a database Ripple can read.";
export const UTF16_TEXT = "This collection stores its text as UTF-16, which Ripple can't read.";
const missingTable = (name: string) => `The collection has no "${name}" table.`;
const withoutRowid = (name: string) =>
  `The collection's "${name}" table is stored in a way Ripple can't read.`;
const damaged = (page: number) => `This collection is damaged (page ${page}).`;

export type SqlValue = null | number | bigint | string | Uint8Array;
export type SqlRow = Record<string, SqlValue>;
export interface Database {
  /** Every row of a rowid table, in rowid order, by column name. */
  table(name: string): SqlRow[];
}

interface DbFile {
  bytes: Uint8Array;
  pageSize: number;
  /** Page size less the bytes reserved at each page's end. */
  usable: number;
  pageCount: number;
}

interface Row {
  rowid: number | bigint;
  values: SqlValue[];
}

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
const decoder = new TextDecoder();
const exact = (value: bigint) => (value > MAX_EXACT || value < -MAX_EXACT ? value : Number(value));

function byteAt(bytes: Uint8Array, at: number, page: number): number {
  if (at >= bytes.length) throw new ApkgRefusal(damaged(page));
  return bytes[at];
}

function need(end: number, limit: number, page: number) {
  if (end > limit) throw new ApkgRefusal(damaged(page));
}

/** A varint at `at` and where the next field starts. The ninth byte keeps all 8 bits. */
function varint(bytes: Uint8Array, at: number, page: number): [number | bigint, number] {
  let value = 0;
  for (let i = 0; i < 7; i++) {
    const byte = byteAt(bytes, at + i, page);
    value = value * 128 + (byte & 0x7f); // 7 bytes are 49 bits: exact as a number
    if (byte < 0x80) return [value, at + i + 1];
  }
  const byte = byteAt(bytes, at + 7, page);
  const wide = (BigInt(value) << 7n) | BigInt(byte & 0x7f);
  if (byte < 0x80) return [exact(wide), at + 8];
  const last = BigInt(byteAt(bytes, at + 8, page));
  return [exact(BigInt.asIntN(64, (wide << 8n) | last)), at + 9];
}

/** A varint that counts bytes, so must be a number. */
function lengthAt(bytes: Uint8Array, at: number, page: number): [number, number] {
  const [value, next] = varint(bytes, at, page);
  if (typeof value !== 'number') throw new ApkgRefusal(damaged(page));
  return [value, next];
}

function intAt(bytes: Uint8Array, at: number, width: number): number | bigint {
  if (width <= WIDEST_NUMBER_INT) {
    let value = 0;
    for (let i = 0; i < width; i++) value = value * 256 + bytes[at + i];
    return value >= 2 ** (width * 8 - 1) ? value - 2 ** (width * 8) : value;
  }
  let value = 0n;
  for (let i = 0; i < width; i++) value = (value << 8n) | BigInt(bytes[at + i]);
  return exact(BigInt.asIntN(width * 8, value));
}

/** One value of serial type `type` at `at`, and its length. */
function valueAt(payload: Uint8Array, at: number, type: number, page: number): [SqlValue, number] {
  if (type === 0) return [null, 0];
  if (type === 8 || type === 9) return [type - 8, 0];
  if (type >= 1 && type <= 6) {
    need(at + INT_WIDTH[type], payload.length, page);
    return [intAt(payload, at, INT_WIDTH[type]), INT_WIDTH[type]];
  }
  if (type === 7) {
    need(at + 8, payload.length, page);
    return [viewOf(payload).getFloat64(at), 8];
  }
  if (type < 12) throw new ApkgRefusal(damaged(page)); // 10 and 11 are reserved
  const length = Math.floor((type - 12) / 2);
  need(at + length, payload.length, page);
  const bytes = payload.slice(at, at + length);
  return [type % 2 === 0 ? bytes : decoder.decode(bytes), length];
}

function decodeRecord(payload: Uint8Array, page: number): SqlValue[] {
  const [headerSize, first] = lengthAt(payload, 0, page);
  need(headerSize, payload.length, page);
  const types: number[] = [];
  for (let at = first; at < headerSize;) [types[types.length], at] = lengthAt(payload, at, page);
  let at = headerSize;
  return types.map((type) => {
    const [value, length] = valueAt(payload, at, type, page);
    at += length;
    return value;
  });
}

function pageOf(file: DbFile, page: number, seen: Set<number>): Uint8Array {
  if (!Number.isInteger(page) || page < 1 || page > file.pageCount || seen.has(page)) {
    throw new ApkgRefusal(damaged(page));
  }
  seen.add(page);
  return file.bytes.subarray((page - 1) * file.pageSize, page * file.pageSize);
}

/** How much of a payload of `size` bytes a table leaf keeps on its own page. */
function localSize(size: number, usable: number): number {
  const most = usable - 35;
  if (size <= most) return size;
  const least = Math.floor(((usable - 12) * 32) / 255) - 23;
  const kept = least + ((size - least) % (usable - 4));
  return kept <= most ? kept : least;
}

/** A leaf cell's record, gathering any part that spilled onto overflow pages. */
function leafRow(file: DbFile, bytes: Uint8Array, at: number, page: number, seen: Set<number>) {
  const [size, sizeEnd] = lengthAt(bytes, at, page);
  const [rowid, payloadAt] = varint(bytes, sizeEnd, page);
  // No record outgrows the file holding it: refuse before making a buffer that size
  if (size > file.bytes.length) throw new ApkgRefusal(damaged(page));
  const local = localSize(size, file.usable);
  need(payloadAt + local + (local < size ? 4 : 0), file.usable, page);
  const payload = new Uint8Array(size);
  payload.set(bytes.subarray(payloadAt, payloadAt + local));
  let next = local < size ? viewOf(bytes).getUint32(payloadAt + local) : 0;
  for (let filled = local; filled < size;) {
    const overflow = pageOf(file, next, seen);
    const part = overflow.subarray(4, 4 + Math.min(file.usable - 4, size - filled));
    payload.set(part, filled);
    filled += part.length;
    next = viewOf(overflow).getUint32(0);
  }
  return { rowid, values: decodeRecord(payload, page) };
}

/** Every row under the table b-tree at `root`, depth first so in rowid order. */
function readRows(file: DbFile, root: number): Row[] {
  const rows: Row[] = [];
  const seen = new Set<number>(); // a page met twice means a cycle in a damaged file
  const visit = (page: number, depth: number) => {
    if (depth > MAX_DEPTH) throw new ApkgRefusal(damaged(page));
    const bytes = pageOf(file, page, seen);
    const view = viewOf(bytes);
    const at = page === SCHEMA_PAGE ? HEADER_LENGTH : 0;
    const type = bytes[at];
    if (type !== TABLE_INTERIOR && type !== TABLE_LEAF) throw new ApkgRefusal(damaged(page));
    const pointers = at + (type === TABLE_INTERIOR ? 12 : 8);
    const cells = view.getUint16(at + 3);
    need(pointers + 2 * cells, file.usable, page);
    for (let i = 0; i < cells; i++) {
      const cell = view.getUint16(pointers + 2 * i);
      need(cell + 4, file.usable, page);
      // An interior cell is a left child and a rowid key the walk doesn't need
      if (type === TABLE_INTERIOR) visit(view.getUint32(cell), depth + 1);
      else rows.push(leafRow(file, bytes, cell, page, seen));
    }
    if (type === TABLE_INTERIOR) visit(view.getUint32(at + 8), depth + 1);
  };
  visit(root, 1);
  return rows;
}

const TABLE_CONSTRAINT = /^(constraint|primary|unique|check|foreign)\b/i;
const unquote = (name: string) => (/^["`[].*["`\]]$/.test(name) ? name.slice(1, -1) : name);

/**
 * A CREATE TABLE's column names and which one is the rowid alias (−1 for none). Keywords ignore
 * case: older Anki wrote its schema in lower case, with a comment after each column.
 */
function columnsOf(sql: string, table: string): { names: string[]; alias: number } {
  const text = sql.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const open = text.indexOf('(');
  const close = text.lastIndexOf(')');
  if (/\bwithout\s+rowid\b/i.test(text.slice(close))) {
    throw new ApkgRefusal(withoutRowid(table));
  }
  const parts: string[] = [];
  let depth = 0;
  let start = open + 1;
  for (let i = start; i < close; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')') depth--;
    else if (text[i] === ',' && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start, close));
  const columns = parts.map((part) => part.trim()).filter((part) => !TABLE_CONSTRAINT.test(part));
  // INTEGER PRIMARY KEY DESC isn't an alias: SQLite stores its value in the record
  const isAlias = (column: string) =>
    /^\S+\s+integer\b/i.test(column) && /\bprimary\s+key\b(?!\s+desc)/i.test(column);
  return {
    names: columns.map((column) => unquote(column.split(/\s+/)[0])),
    alias: columns.findIndex(isAlias),
  };
}

/**
 * Opens a SQLite database held in memory, reading its header and table list once. Throws
 * ApkgRefusal for bytes that aren't SQLite or hold UTF-16 text; `table()` throws it for a missing
 * or WITHOUT ROWID table, or a damaged file.
 */
export function openDatabase(bytes: Uint8Array): Database {
  const magic = decoder.decode(bytes.subarray(0, MAGIC.length));
  if (bytes.length < HEADER_LENGTH || magic !== MAGIC) throw new ApkgRefusal(NOT_SQLITE);
  const view = viewOf(bytes);
  const stored = view.getUint16(16);
  const pageSize = stored === 1 ? LARGEST_PAGE : stored;
  const usable = pageSize - bytes[20];
  if (pageSize < MIN_PAGE || (pageSize & (pageSize - 1)) !== 0 || usable < MIN_USABLE) {
    throw new ApkgRefusal(NOT_SQLITE);
  }
  if (UTF16.includes(view.getUint32(56))) throw new ApkgRefusal(UTF16_TEXT);
  const file = { bytes, pageSize, usable, pageCount: Math.floor(bytes.length / pageSize) };
  // sqlite_schema's columns: type, name, tbl_name, rootpage, sql
  const tables = new Map<string, { root: SqlValue; sql: SqlValue }>();
  for (const { values } of readRows(file, SCHEMA_PAGE)) {
    if (values[0] === 'table') tables.set(String(values[1]), { root: values[3], sql: values[4] });
  }
  return {
    table(name) {
      const found = tables.get(name);
      if (!found) throw new ApkgRefusal(missingTable(name));
      const root = Number(found.root);
      if (typeof found.sql !== 'string') throw new ApkgRefusal(damaged(SCHEMA_PAGE));
      const columns = columnsOf(found.sql, name);
      return readRows(file, root).map(({ rowid, values }) => {
        if (values.length > columns.names.length) throw new ApkgRefusal(damaged(root));
        // A column added later is missing from older records: null
        const valueOf = (i: number) => (i === columns.alias ? rowid : (values[i] ?? null));
        return Object.fromEntries(columns.names.map((column, i) => [column, valueOf(i)]));
      });
    },
  };
}
