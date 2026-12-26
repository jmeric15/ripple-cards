import {
  parseCards,
  type DuplicateKey,
  type JoinedLine,
  type ParsedCard,
  type SkippedRow,
} from '../cards/parseCards';
import { deckNames } from '../decks/deck';
import { importCards, type ImportSummary } from '../storage/cards';
import { suggestDeck } from '../storage/merge';
import type { RippleDb } from '../storage/db';

export interface ImportResult {
  /** null when the file had no usable rows, so nothing was imported. */
  summary: ImportSummary | null;
  skipped: SkippedRow[];
  duplicates: DuplicateKey[];
  /** The file wasn't UTF-8 and was read as Windows text (Excel for Mac's plain CSV). */
  fallback: boolean;
  /** A paste's lines without a tab added to the line above (see `pasteJoins`). */
  joined?: JoinedLine[];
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

/** A card file read and parsed but not yet imported, with the deck it suggests. */
export interface ReadCardFile {
  fileName: string;
  cards: ParsedCard[];
  skipped: SkippedRow[];
  duplicates: DuplicateKey[];
  fallback: boolean;
  /** The deck at least half its words are in, else the file's own name (suggestDeck). */
  suggested: string;
  /** The decks there are now, to pick from (deckNames). */
  decks: string[];
}

/** Reads and parses a card file, and suggests its deck; stores nothing. */
export async function readCardFile(db: RippleDb, file: File): Promise<ReadCardFile> {
  const { text, fallback } = decodeCardFile(await file.arrayBuffer());
  const { cards, skipped, duplicates } = parseCards(text, file.name);
  const stored = await db.getAll('cards');
  const suggested = suggestDeck(stored, cards, file.name);
  return {
    fileName: file.name,
    cards,
    skipped,
    duplicates,
    fallback,
    suggested,
    decks: deckNames(stored),
  };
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
  const { cards, skipped, duplicates, fallback } = read;
  const summary = cards.length > 0 ? await importCards(db, cards, now, deck, { move }) : null;
  return { summary, skipped, duplicates, fallback };
}
