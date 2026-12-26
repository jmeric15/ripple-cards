// A deck as a CSV the importer reads back (parseCards): the header names every column, `id` first
// so a front starting with # is never a row's first cell.
import type { ShareWords } from '../backup/shareFile';
import type { StoredCard } from '../storage/db';
import { inDeck } from './deck';

const HEADER = ['id', 'front', 'back', 'example', 'notes', 'tags'];
// The importer splits tags at either, so a tag holding one becomes a space.
const TAG_SPLITTERS = /[;|]/g;
// Quoted: anything the reader would split or end a row at, and a leading # (a comment unquoted).
const NEEDS_QUOTES = /[",\r\n]|^#/;
const BOM = '﻿'; // so spreadsheets read the file as UTF-8 (accents); the importer drops it

const cell = (text = '') => (NEEDS_QUOTES.test(text) ? `"${text.replaceAll('"', '""')}"` : text);

const row = (card: StoredCard) => [
  card.id,
  card.front,
  card.back,
  card.example,
  card.notes,
  card.tags.map((tag) => tag.replace(TAG_SPLITTERS, ' ')).join(';'),
];

/** Share as CSV's words in shareFile's messages (the Decks screen's and Add words' buttons). */
export const DECK_SHARE_WORDS: ShareWords = {
  action: 'share the deck',
  again: 'Tap Share as CSV again.',
};

/** What a shared CSV leaves out, said wherever Share as CSV is (pictures aren't in it). */
export const CSV_WORDS_ONLY = 'The CSV holds words only; pictures stay on this phone.';

/** The deck's active words as `<deck>.csv`, RFC 4180 (CRLF rows), in the order they're stored. */
export function deckCsv(cards: StoredCard[], deck: string): File {
  const rows = cards.filter((card) => !card.archived && inDeck(card, deck)).map(row);
  const text = [HEADER, ...rows].map((cells) => cells.map(cell).join(',')).join('\r\n');
  return new File([`${BOM}${text}\r\n`], `${deck}.csv`, { type: 'text/csv' });
}
