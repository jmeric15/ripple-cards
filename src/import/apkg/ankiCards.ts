// An Anki deck's notes as Ripple cards: field 1 the front and field 2 the back (or swapped), the
// other fields notes, all as plain text without sounds. Cloze notes are counted and left out.
// Sits between readAnkiNotes and the import: skips and repeats follow parseCards' rules.
import { cardsFromRows, stripHtml, type CardRow, type ParseResult } from '../../cards/parseCards';
import { deckNameFrom } from '../../decks/deck';
import { DECK_LEVEL, type AnkiNote } from './anki';

export interface AnkiCards extends ParseResult {
  /** Cloze (and Image Occlusion) notes left out. */
  cloze: number;
  /** Notes whose sounds were removed (Ripple plays no audio); the notes themselves are kept. */
  sounds: number;
  /** The Anki deck the kept notes share (`::` between levels), '' when they share none. */
  deck: string;
}

const SOUND = /\[sound:[^\]]*\]/g;
const LEVEL_MARK = ' · ';

/** `notes` (in readAnkiNotes' order) as cards; a card's line is its note's 1-based position. */
export function ankiCards(notes: AnkiNote[], { swapped }: { swapped: boolean }): AnkiCards {
  const rows: CardRow[] = [];
  const decks: string[] = [];
  let sounds = 0;
  notes.forEach((note, i) => {
    if (note.cloze) return;
    const silent = note.fields.map((field) => field.replace(SOUND, ''));
    if (silent.some((field, at) => field !== note.fields[at])) sounds += 1;
    const [first = '', second = '', ...rest] = silent.map((field) => stripHtml(field).trim());
    const [front, back] = swapped ? [second, first] : [first, second];
    rows.push({
      line: i + 1,
      front,
      back,
      notes: rest.filter(Boolean).join('\n'),
      tags: note.tags,
    });
    decks.push(note.deck);
  });
  const cloze = notes.length - rows.length;
  return { ...cardsFromRows(rows), cloze, sounds, deck: sharedDeck(decks) };
}

/** The longest run of leading deck levels every name shares, so subdecks suggest their parent. */
function sharedDeck(decks: string[]): string {
  const [first = [], ...others] = decks.map((deck) => deck.split(DECK_LEVEL));
  const differs = first.findIndex((level, at) => others.some((levels) => levels[at] !== level));
  return first.slice(0, differs === -1 ? first.length : differs).join(DECK_LEVEL);
}

/** An Anki deck's name as a Ripple deck name: levels joined by " · " (a deck name can't hold `:`),
 * and a cut at the name limit that ends on " ·" dropping it. */
export function ankiDeckName(deck: string): string {
  const name = deckNameFrom(deck.replaceAll(DECK_LEVEL, LEVEL_MARK));
  const dangling = LEVEL_MARK.trimEnd();
  return name.endsWith(dangling) ? name.slice(0, -dangling.length).trimEnd() : name;
}
