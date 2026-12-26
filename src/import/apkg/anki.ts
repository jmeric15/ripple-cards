// The Anki layer: every note in an opened .apkg package as Ripple's import needs it (fields by
// position, tags, the deck its first card sits in, a cloze flag), in Anki's new-card order. Reads
// the collection Anki's own importer would, from schema 11 (note types and decks as JSON in `col`)
// or schema 18 (their own tables). Media aren't read here (19.3). The unpacked
// collection is capped at MAX_COLLECTION_BYTES; runImport reads packages through here.
import { Decompress } from 'fzstd';
import { ApkgRefusal } from './refusal';
import { openDatabase, type Database, type SqlValue } from './sqlite';
import type { Zip } from './zip';

export interface AnkiNote {
  /** Its fields' HTML in the note type's order, unchanged. */
  fields: string[];
  /** Its tags, in stored order. */
  tags: string[];
  /**
   * The deck its first card (lowest template ord) sits in, or that card's home deck while it is in
   * a filtered deck, levels joined with DECK_LEVEL; '' when the note has no card or the deck is
   * gone.
   */
  deck: string;
  /** Its note type is cloze (Anki's Image Occlusion is cloze too): 19.2 skips these. */
  cloze: boolean;
}

const NOT_A_PACKAGE = "This file isn't an Anki deck package.";
const NEWER_ANKI =
  "This deck comes from a newer Anki. Export it again with 'Support older Anki versions' ticked.";
const DAMAGED = 'This collection is damaged.';
const TOO_BIG =
  'This deck is too big to read on a phone. In Anki, export one deck at a time rather than the ' +
  'whole collection.';
/**
 * The largest unpacked collection read. Reading needs about 8 bytes of memory per byte (A13: a
 * 47 MB collection read within a 256 MB heap, +394 MB in all), so 50 MiB (~170,000 short notes)
 * stays near 400 MB, which a phone's tab should survive (an iPhone check).
 */
export const MAX_COLLECTION_BYTES = 50 * 1024 * 1024;

// PackageMetadata.version names the collection file (Anki's meta.rs); 3 is zstd-compressed
const META = 'meta';
const COLLECTION_BY_VERSION: Record<number, string> = {
  1: 'collection.anki2',
  2: 'collection.anki21',
  3: 'collection.anki21b',
};
const ZSTD_COLLECTION = 'collection.anki21b';
/** With no meta (Anki before 2.1.50, genanki), Anki prefers anki21 to anki2. */
const COLLECTIONS_WITHOUT_META = ['collection.anki21', 'collection.anki2'];
/** PackageMetadata's version and Notetype.Config's kind are both protobuf field 1. */
const FIELD_ONE = 1;
const CLOZE = 1; // schema 11 model `type`, schema 18 config `kind`
const NEW_CARD = 0; // cards.type
const FIELD_SEPARATOR = '\u001f';
const DECK_LEVEL_SEPARATOR = '\u001f'; // between deck name levels in schema 18
/** Between deck name levels in `AnkiNote.deck`, as Anki shows them ("Russian::Basics"). */
export const DECK_LEVEL = '::';
const TAGS_SEPARATOR = /[ \u3000]/; // as Anki's split_tags
const MAX_VARINT = 10;

const refuse = (message: string) => new ApkgRefusal(message);

function numberOf(value: SqlValue): number {
  if (typeof value !== 'number') throw refuse(DAMAGED);
  return value;
}

function textOf(value: unknown): string {
  if (typeof value !== 'string') throw refuse(DAMAGED);
  return value;
}

/** A protobuf varint at `at` and where the next field starts; past 2^53 it loses precision. */
function protoVarint(bytes: Uint8Array, at: number): [number, number] {
  let value = 0;
  for (let i = 0; i < MAX_VARINT; i++) {
    if (at + i >= bytes.length) throw refuse(DAMAGED);
    value += (bytes[at + i] & 0x7f) * 2 ** (7 * i);
    if (bytes[at + i] < 0x80) return [value, at + i + 1];
  }
  throw refuse(DAMAGED);
}

/** Where the field after a value of wire type `wire` at `at` starts. */
function skipValue(bytes: Uint8Array, at: number, wire: number): number {
  const next = (() => {
    if (wire === 0) return protoVarint(bytes, at)[1];
    if (wire === 1) return at + 8;
    if (wire === 5) return at + 4;
    if (wire !== 2) throw refuse(DAMAGED); // 3 and 4 are groups; 6 and 7 aren't defined
    const [length, start] = protoVarint(bytes, at);
    return start + length;
  })();
  if (next > bytes.length) throw refuse(DAMAGED);
  return next;
}

/** Field 1's varint in a protobuf message (the last one, as protobuf reads it), or undefined. */
function fieldOne(bytes: Uint8Array): number | undefined {
  let found: number | undefined;
  for (let at = 0; at < bytes.length;) {
    const [tag, value] = protoVarint(bytes, at);
    const wire = tag % 8;
    if (wire === 0 && Math.floor(tag / 8) === FIELD_ONE) found = protoVarint(bytes, value)[0];
    at = skipValue(bytes, value, wire);
  }
  return found;
}

async function collectionName(zip: Zip): Promise<string> {
  if (!zip.names.has(META)) {
    const name = COLLECTIONS_WITHOUT_META.find((candidate) => zip.names.has(candidate));
    if (!name) throw refuse(NOT_A_PACKAGE);
    return name;
  }
  const version = fieldOne(await zip.read(META));
  const name = version === undefined ? undefined : COLLECTION_BY_VERSION[version];
  // Every export also holds a dummy collection.anki2 ("Please update…"): never fall back to it
  if (!name) throw refuse(NEWER_ANKI);
  if (!zip.names.has(name)) throw refuse(NOT_A_PACKAGE);
  return name;
}

async function collectionOf(zip: Zip): Promise<Database> {
  const name = await collectionName(zip);
  // A zstd collection's stored size is its compressed size: a bigger one never unpacks smaller
  if (zip.sizeOf(name) > MAX_COLLECTION_BYTES) throw refuse(TOO_BIG);
  const bytes = await zip.read(name);
  return openDatabase(name === ZSTD_COLLECTION ? unzstd(bytes) : bytes);
}

/** A zstd collection, counted as it unpacks: Anki's frames don't say how big they'll be. */
function unzstd(bytes: Uint8Array): Uint8Array {
  const blocks: Uint8Array[] = [];
  let length = 0;
  const decoder = new Decompress((block) => {
    length += block.length;
    if (length > MAX_COLLECTION_BYTES) throw refuse(TOO_BIG);
    blocks.push(block);
  });
  try {
    decoder.push(bytes, true);
  } catch (error) {
    if (error instanceof ApkgRefusal) throw error;
    // fzstd throws a plain Error (with a numeric code) or a RangeError: bad bytes either way
    throw refuse(DAMAGED);
  }
  const decoded = new Uint8Array(length);
  let at = 0;
  for (const block of blocks) {
    decoded.set(block, at);
    at += block.length;
  }
  return decoded;
}

/** A JSON object of objects from `col`, by numeric key (genanki writes the ids inside as text). */
function jsonById(text: SqlValue): [number, Record<string, unknown>][] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(textOf(text));
  } catch {
    throw refuse(DAMAGED);
  }
  const isObject = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
  if (!isObject(parsed)) throw refuse(DAMAGED);
  return Object.entries(parsed).map(([key, value]) => {
    if (!isObject(value)) throw refuse(DAMAGED);
    return [Number(key), value];
  });
}

interface Collection {
  clozeTypes: Set<number>;
  deckNames: Map<number, string>;
}

function schema11(models: SqlValue, decks: SqlValue): Collection {
  const clozeTypes = new Set<number>();
  for (const [id, model] of jsonById(models)) {
    textOf(model.name);
    if (typeof model.type !== 'number') throw refuse(DAMAGED);
    if (model.type === CLOZE) clozeTypes.add(id);
  }
  const deckNames = new Map(jsonById(decks).map(([id, deck]) => [id, textOf(deck.name)]));
  return { clozeTypes, deckNames };
}

function schema18(db: Database): Collection {
  const clozeTypes = new Set<number>();
  for (const { id, config } of db.table('notetypes')) {
    if (!(config instanceof Uint8Array)) throw refuse(DAMAGED);
    if (fieldOne(config) === CLOZE) clozeTypes.add(numberOf(id));
  }
  const deckNames = new Map(
    db
      .table('decks')
      .map(({ id, name }) => [
        numberOf(id),
        textOf(name).replaceAll(DECK_LEVEL_SEPARATOR, DECK_LEVEL),
      ]),
  );
  return { clozeTypes, deckNames };
}

interface FirstCard {
  ord: number;
  deck: number;
  isNew: boolean;
  due: number;
}

/** Each note's card with the lowest ord, by note id. */
function firstCards(db: Database, deckNames: Map<number, string>): Map<number, FirstCard> {
  const first = new Map<number, FirstCard>();
  for (const row of db.table('cards')) {
    const nid = numberOf(row.nid);
    const ord = numberOf(row.ord);
    const [did, odid] = [numberOf(row.did), numberOf(row.odid)];
    // A new card in a filtered deck keeps its home position in odue (move_into_filtered_deck)
    const due = numberOf(odid === 0 ? row.due : row.odue);
    const card = { ord, isNew: numberOf(row.type) === NEW_CARD, due };
    // Older exports with scheduling can leave odid naming a deck the package lacks
    const deck = odid !== 0 && deckNames.has(odid) ? odid : did;
    if ((first.get(nid)?.ord ?? Infinity) > ord) first.set(nid, { ...card, deck });
  }
  return first;
}

interface ReadNote {
  id: number;
  card?: FirstCard;
  note: AnkiNote;
}

/** Anki's new-card order (cards.due holds a new card's position), then the rest, by note id. */
function newCardOrder(a: ReadNote, b: ReadNote): number {
  const [aNew, bNew] = [a.card?.isNew === true, b.card?.isNew === true];
  if (aNew !== bNew) return aNew ? -1 : 1;
  const byDue = aNew && bNew ? a.card!.due - b.card!.due : 0;
  return byDue || a.id - b.id;
}

/**
 * Every note in the package's collection, in Anki's new-card order. Throws ApkgRefusal for a
 * package with no collection, one from a newer Anki, a damaged one, or one whose tables don't
 * hold what Anki writes.
 */
export async function readAnkiNotes(zip: Zip): Promise<AnkiNote[]> {
  const db = await collectionOf(zip);
  const [col] = db.table('col');
  if (!col) throw refuse(DAMAGED);
  // Schema 18 leaves col.models '' and keeps note types and decks in tables of their own
  const { clozeTypes, deckNames } =
    textOf(col.models) === '' ? schema18(db) : schema11(col.models, col.decks);
  const first = firstCards(db, deckNames);
  const notes: ReadNote[] = db.table('notes').map((row) => {
    const id = numberOf(row.id);
    const card = first.get(id);
    const note = {
      fields: textOf(row.flds).split(FIELD_SEPARATOR),
      tags: textOf(row.tags).split(TAGS_SEPARATOR).filter(Boolean),
      deck: (card && deckNames.get(card.deck)) ?? '',
      cloze: clozeTypes.has(numberOf(row.mid)),
    };
    return { id, card, note };
  });
  return notes.sort(newCardOrder).map(({ note }) => note);
}
