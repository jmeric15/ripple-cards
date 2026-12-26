// Test helper (19.1b plan Step 1, test seam): Anki packages built in memory. Each collection is
// written by real SQLite (sqliteBytes) with Anki's CREATE TABLEs: schema 11 (schema11.sql) for
// collection.anki2 and collection.anki21, schema 18 as Anki 26.11 wrote it (R3) for
// collection.anki21b, which is then zstd-compressed as Anki does. COLLATE unicase is left out:
// node:sqlite can't create it, and the real anki-latest.apkg fixture carries that schema text.
import { sqliteBytes, type SqliteWriter } from './testSqlite';
import { zipBytes, type TestEntry } from './testZip';
import { openZip, type Zip } from './zip';

const { zstdCompressSync } = (await import('node:zlib' as string)) as {
  zstdCompressSync: (data: Uint8Array) => Uint8Array<ArrayBuffer>;
};

export interface TestNotetype {
  id: number;
  /** Schema 11 `type` 1; schema 18 config `kind` 1. */
  cloze?: boolean;
  /** Schema 18's `notetypes.config` as given, in place of the one `cloze` makes. */
  config?: Uint8Array;
}
export interface TestDeck {
  id: number;
  /** Levels joined with '::' (schema 18 stores 0x1f between them). */
  name: string;
}
export interface TestNote {
  id: number;
  /** Its note type's id. */
  mid: number;
  /** Joined with 0x1f into `flds`. */
  fields: string[];
  /** `tags` as stored: Anki writes ' a b ', a space each side. Default ''. */
  tags?: string;
}
export interface TestCard {
  id: number;
  nid: number;
  did: number;
  /** Its template's position in the note type. Default 0. */
  ord?: number;
  /** Its home deck while it sits in a filtered deck (`did`); 0, the default, when it doesn't. */
  odid?: number;
  /** 0 new (the default), 1 learning, 2 review, 3 relearning. */
  type?: number;
  /** A new card's position in the new-card order. Default 0. */
  due?: number;
}
export interface TestCollection {
  notetypes?: TestNotetype[];
  decks?: TestDeck[];
  notes?: TestNote[];
  cards?: TestCard[];
  /** SQL run once the rows are in, to put values Anki wouldn't write. */
  sql?: string;
}
type CollectionName = 'collection.anki2' | 'collection.anki21' | 'collection.anki21b';
type Schema = 11 | 18;

/** The one note of the dummy collection.anki2 every export carries. */
const DUMMY_TEXT =
  'Please update to the latest Anki version, then import the .colpkg/.apkg file again.';

const SCHEMA_11 = `
  CREATE TABLE col (id integer PRIMARY KEY, crt integer NOT NULL, mod integer NOT NULL,
    scm integer NOT NULL, ver integer NOT NULL, dty integer NOT NULL, usn integer NOT NULL,
    ls integer NOT NULL, conf text NOT NULL, models text NOT NULL, decks text NOT NULL,
    dconf text NOT NULL, tags text NOT NULL);
  CREATE TABLE notes (id integer PRIMARY KEY, guid text NOT NULL, mid integer NOT NULL,
    mod integer NOT NULL, usn integer NOT NULL, tags text NOT NULL, flds text NOT NULL,
    sfld integer NOT NULL, csum integer NOT NULL, flags integer NOT NULL, data text NOT NULL);
  CREATE TABLE cards (id integer PRIMARY KEY, nid integer NOT NULL, did integer NOT NULL,
    ord integer NOT NULL, mod integer NOT NULL, usn integer NOT NULL, type integer NOT NULL,
    queue integer NOT NULL, due integer NOT NULL, ivl integer NOT NULL, factor integer NOT NULL,
    reps integer NOT NULL, lapses integer NOT NULL, left integer NOT NULL, odue integer NOT NULL,
    odid integer NOT NULL, flags integer NOT NULL, data text NOT NULL);`;
// Schema 18 keeps those three as they were and gives note types and decks tables of their own
const SCHEMA_18 = `${SCHEMA_11}
  CREATE TABLE notetypes (id integer NOT NULL PRIMARY KEY, name text NOT NULL,
    mtime_secs integer NOT NULL, usn integer NOT NULL, config blob NOT NULL);
  CREATE TABLE decks (id integer PRIMARY KEY NOT NULL, name text NOT NULL,
    mtime_secs integer NOT NULL, usn integer NOT NULL, common blob NOT NULL, kind blob NOT NULL);`;

const CSS = new TextEncoder().encode('.card { color: black; }');
/** Notetype.Config as Anki writes it: kind (field 1) for a cloze type, then css (field 3). */
const configOf = ({ cloze, config }: TestNotetype) =>
  config ?? Uint8Array.of(...(cloze ? [0x08, 0x01] : []), 0x1a, CSS.length, ...CSS);
const nameOf = ({ cloze }: TestNotetype) => (cloze ? 'Cloze' : 'Basic');
/** node:sqlite binds a number as REAL, so integers go in as bigint. */
const int = (value: number) => BigInt(value);
const byId = <T extends { id: number }>(rows: T[], value: (row: T) => object) =>
  JSON.stringify(Object.fromEntries(rows.map((row) => [row.id, value(row)])));

function writeRows(db: SqliteWriter, schema: Schema, collection: TestCollection) {
  const { notetypes = [], decks = [], notes = [], cards = [] } = collection;
  const legacy = schema === 11;
  // Schema 11 keeps note types and decks as JSON keyed by id; schema 18 leaves both ''
  const models = legacy
    ? byId(notetypes, (type) => ({ id: type.id, name: nameOf(type), type: type.cloze ? 1 : 0 }))
    : '';
  const deckJson = legacy ? byId(decks, ({ id, name }) => ({ id, name })) : '';
  const empty = legacy ? '{}' : '';
  const col = db.prepare('INSERT INTO col VALUES (1, 0, 0, 0, ?, 0, 0, 0, ?, ?, ?, ?, ?)');
  col.run(int(schema), empty, models, deckJson, empty, empty);
  if (!legacy) {
    const notetype = db.prepare('INSERT INTO notetypes VALUES (?, ?, 0, 0, ?)');
    for (const type of notetypes) notetype.run(int(type.id), nameOf(type), configOf(type));
    const deck = db.prepare("INSERT INTO decks VALUES (?, ?, 0, 0, X'', X'0A020801')");
    for (const { id, name } of decks) deck.run(int(id), name.replaceAll('::', '\u001f'));
  }
  const note = db.prepare("INSERT INTO notes VALUES (?, ?, ?, 0, -1, ?, ?, ?, 0, 0, '')");
  for (const { id, mid, fields, tags = '' } of notes) {
    note.run(int(id), `guid${id}`, int(mid), tags, fields.join('\u001f'), fields[0] ?? '');
  }
  const card = db.prepare(
    "INSERT INTO cards VALUES (?, ?, ?, ?, 0, -1, ?, ?, ?, 0, 0, 0, 0, 0, 0, ?, 0, '')",
  );
  for (const { id, nid, did, ord = 0, odid = 0, type = 0, due = 0 } of cards) {
    card.run(int(id), int(nid), int(did), int(ord), int(type), int(type), int(due), int(odid));
  }
  if (collection.sql) db.exec(collection.sql);
}

const collectionBytes = (schema: Schema, collection: TestCollection) =>
  sqliteBytes((db) => {
    db.exec(schema === 11 ? SCHEMA_11 : SCHEMA_18);
    writeRows(db, schema, collection);
  });

/**
 * Its file in a package, as Anki writes each (R3): collection.anki21b as schema 18,
 * zstd-compressed; the others as schema 11, deflated.
 */
export function collectionEntry(name: CollectionName, collection: TestCollection): TestEntry {
  if (name !== 'collection.anki21b') {
    return { name, data: collectionBytes(11, collection), deflate: true };
  }
  // Copied out of Node's Buffer, whose slice() shares memory, so a test can damage a copy
  return { name, data: Uint8Array.from(zstdCompressSync(collectionBytes(18, collection))) };
}

/** A `meta` entry: PackageMetadata, whose field 1 `version` (0–127 here) names the collection. */
export const metaEntry = (version: number): TestEntry => ({
  name: 'meta',
  data: Uint8Array.of(0x08, version),
});

/** The dummy collection.anki2 every export carries, stored as Anki stores it. */
export const dummyEntry = (): TestEntry => ({
  name: 'collection.anki2',
  data: collectionBytes(11, {
    notetypes: [{ id: 1 }],
    decks: [{ id: 1, name: 'Default' }],
    notes: [{ id: 1, mid: 1, fields: [DUMMY_TEXT, ''] }],
    cards: [{ id: 1, nid: 1, did: 1, due: 1 }],
  }),
});

/** A package holding `entries`, opened as readAnkiNotes is given it. */
export const openPackage = (entries: TestEntry[]): Promise<Zip> =>
  openZip(new Blob([zipBytes(entries)]));

/**
 * `collection` as Anki 26.11 exports it (R3), beside the dummy collection.anki2: by default
 * (latest: meta 3, collection.anki21b) or with "Support older Anki versions" ticked (legacy:
 * meta 2, collection.anki21).
 */
export function exportedPackage(
  format: 'latest' | 'legacy',
  collection: TestCollection,
): Promise<Zip> {
  const latest = format === 'latest';
  return openPackage([
    metaEntry(latest ? 3 : 2),
    collectionEntry(latest ? 'collection.anki21b' : 'collection.anki21', collection),
    dummyEntry(),
  ]);
}
