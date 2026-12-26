// Reading a picked file into cards (an Anki deck package by its first bytes, else text) and
// importing them into a deck. Stores nothing until importInto; importActions wraps both for the
// screen.
import {
  parseCards,
  type DuplicateKey,
  type JoinedLine,
  type ParsedCard,
  type SkippedRow,
} from '../cards/parseCards';
import { deckNames, fileDeckName } from '../decks/deck';
import { importCards, type ImportSummary } from '../storage/cards';
import { suggestDeck } from '../storage/merge';
import type { RippleDb } from '../storage/db';
import { readAnkiNotes, type AnkiNote } from './apkg/anki';
import { ankiCards, ankiDeckName } from './apkg/ankiCards';
import { openZip } from './apkg/zip';

export interface ImportResult {
  /** null when the file had no usable rows, so nothing was imported. */
  summary: ImportSummary | null;
  skipped: SkippedRow[];
  duplicates: DuplicateKey[];
  /** The file wasn't UTF-8 and was read as Windows text (Excel for Mac's plain CSV). */
  fallback: boolean;
  /** A paste's lines without a tab added to the line above (see `pasteJoins`). */
  joined?: JoinedLine[];
  /** What an Anki import left out: cloze notes (skipped), and sounds (from this many notes). */
  anki?: { cloze: number; sounds: number };
}

const UTF16_BOMS = [
  { bytes: [0xff, 0xfe], encoding: 'utf-16le' },
  { bytes: [0xfe, 0xff], encoding: 'utf-16be' },
];

/** Decodes a card file: UTF-16 by its BOM (Excel's "Unicode Text"), else UTF-8, else Windows. */
export function decodeCardFile(bytes: ArrayBuffer): { text: string; fallback: boolean } {
  const head = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
  const utf16 = UTF16_BOMS.find((bom) => bom.bytes.every((b, i) => head[i] === b));
  if (utf16) return { text: new TextDecoder(utf16.encoding).decode(bytes), fallback: false };
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), fallback: false };
  } catch {
    return { text: new TextDecoder('windows-1252').decode(bytes), fallback: true };
  }
}

/** An Anki deck as read: its notes, kept so Swap front and back needs no second read. */
export interface AnkiRead {
  notes: AnkiNote[];
  swapped: boolean;
  cloze: number;
  sounds: number;
}

/** A card file read and parsed but not yet imported, with the deck it suggests. */
export interface ReadCardFile {
  fileName: string;
  cards: ParsedCard[];
  skipped: SkippedRow[];
  duplicates: DuplicateKey[];
  fallback: boolean;
  /** The deck at least half its words are in, else the file's or Anki deck's name (suggestDeck). */
  suggested: string;
  /** The decks there are now, to pick from (deckNames). */
  decks: string[];
  /** Set for an Anki deck package. */
  anki?: AnkiRead;
}

/** A file parsed, with the deck name its words go to unless most are in a deck already. */
interface ParsedFile {
  parsed: Pick<ReadCardFile, 'cards' | 'skipped' | 'duplicates' | 'fallback' | 'anki'>;
  deck: string;
}

const ZIP_STARTS = [
  [0x50, 0x4b, 0x03, 0x04],
  [0x50, 0x4b, 0x05, 0x06], // an empty zip
];
const PACKAGE_NAME = /\.(apkg|colpkg)$/i;

/** A zip by its first bytes, whatever its name, or a damaged file named as an Anki package. */
async function isPackage(file: File): Promise<boolean> {
  if (PACKAGE_NAME.test(file.name)) return true;
  const head = new Uint8Array(await file.slice(0, ZIP_STARTS[0].length).arrayBuffer());
  return ZIP_STARTS.some((start) => start.every((byte, at) => head[at] === byte));
}

async function readText(file: File): Promise<ParsedFile> {
  const { text, fallback } = decodeCardFile(await file.arrayBuffer());
  return { parsed: { ...parseCards(text, file.name), fallback }, deck: fileDeckName(file.name) };
}

/** An Anki deck's notes as parsed cards, and the deck they share (`AnkiNote.deck` form). */
function fromNotes(notes: AnkiNote[], swapped: boolean) {
  const { cards, skipped, duplicates, cloze, sounds, deck } = ankiCards(notes, { swapped });
  const anki = { notes, swapped, cloze, sounds };
  return { parsed: { cards, skipped, duplicates, fallback: false, anki }, shared: deck };
}

async function readPackage(file: File): Promise<ParsedFile> {
  const { parsed, shared } = fromNotes(await readAnkiNotes(await openZip(file)), false);
  return { parsed, deck: shared ? ankiDeckName(shared) : fileDeckName(file.name) };
}

/**
 * Reads and parses a card file (an Anki deck package, read by slices, or text), and suggests its
 * deck; stores nothing. Throws ApkgRefusal for a package that can't be read.
 */
export async function readCardFile(db: RippleDb, file: File): Promise<ReadCardFile> {
  const { parsed, deck } = await ((await isPackage(file)) ? readPackage(file) : readText(file));
  const stored = await db.getAll('cards');
  const suggested = suggestDeck(stored, parsed.cards, deck);
  return { fileName: file.name, ...parsed, suggested, decks: deckNames(stored) };
}

/** The read Anki deck with front and back swapped; the suggested deck stays as it was. */
export function swapSides(read: ReadCardFile): ReadCardFile {
  if (!read.anki) return read;
  return { ...read, ...fromNotes(read.anki.notes, !read.anki.swapped).parsed };
}

/** The import's result for a read file: its skips, repeats and what an Anki deck left out. */
export function resultOf(read: ReadCardFile, summary: ImportSummary | null): ImportResult {
  const { skipped, duplicates, fallback, anki } = read;
  const result = { summary, skipped, duplicates, fallback };
  return anki ? { ...result, anki: { cloze: anki.cloze, sounds: anki.sounds } } : result;
}

/**
 * Imports a read file into `deck` (`move`: words in other decks move into it too). A file with no
 * usable rows imports nothing: the merge would otherwise list every stored card as missing, and a
 * broken file never means "archive all".
 */
export async function importInto(
  db: RippleDb,
  read: ReadCardFile,
  deck: string,
  now: number,
  { move = false } = {},
): Promise<ImportResult> {
  const { cards } = read;
  const summary = cards.length > 0 ? await importCards(db, cards, now, deck, { move }) : null;
  return resultOf(read, summary);
}
