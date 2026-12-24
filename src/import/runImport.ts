import { parseCards, type DuplicateKey, type SkippedRow } from '../cards/parseCards';
import { DEFAULT_DECK, deckKey, deckOf } from '../decks/deck';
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

/**
 * Reads, parses and imports a card file into the deck it suggests when that deck exists, else the
 * default deck (choosing a new deck arrives with the import screen's deck field). A file with no
 * usable rows imports nothing: the merge would otherwise list every stored card as missing, and a
 * broken file never means "archive all".
 */
export async function runImport(db: RippleDb, file: File, now: number): Promise<ImportResult> {
  const { text, fallback } = decodeCardFile(await file.arrayBuffer());
  const { cards, skipped, duplicates } = parseCards(text, file.name);
  if (cards.length === 0) return { summary: null, skipped, duplicates, fallback };
  const stored = await db.getAll('cards');
  const suggested = suggestDeck(stored, cards, file.name);
  const exists = stored.some((card) => deckKey(deckOf(card)) === deckKey(suggested));
  const summary = await importCards(db, cards, now, exists ? suggested : DEFAULT_DECK);
  return { summary, skipped, duplicates, fallback };
}
