// Text into cards: card files (CSV, TSV, Anki's text export) and pasted lists, plus rows already
// split into fields (an Anki deck's notes). One place for the skip and repeat rules and for
// turning Anki HTML into plain text.
import { cardKey } from './cardKey';
import { isComment, isIgnored, readRecords, sniffDelimiter } from './csv';

export interface ParsedCard {
  front: string;
  back: string;
  example?: string;
  notes?: string;
  tags: string[];
  id?: string;
  /** 1-based line of the file where the row starts. */
  line: number;
}
export interface SkippedRow {
  line: number;
  reason: string;
}
/** A pasted line without a tab added to the card line above it (`onto`), in a tab paste. */
export interface JoinedLine {
  line: number;
  onto: number;
}
/** A key used by more than one row: the last row won; `front` is the winner's. */
export interface DuplicateKey {
  front: string;
  lines: number[];
}
export interface ParseResult {
  cards: ParsedCard[];
  skipped: SkippedRow[];
  duplicates: DuplicateKey[];
}

type Field = 'front' | 'back' | 'example' | 'notes' | 'tags' | 'id';
type Columns = Partial<Record<Field, number>>;
type Row = { line: number; fields: Partial<Record<Field, string>>; tagSeparator: RegExp };

const HEADER_NAMES: Record<string, Field> = {
  front: 'front',
  term: 'front',
  word: 'front',
  question: 'front',
  back: 'back',
  definition: 'back',
  translation: 'back',
  answer: 'back',
  meaning: 'back',
  example: 'example',
  notes: 'notes',
  note: 'notes',
  tags: 'tags',
  tag: 'tags',
  id: 'id',
};
const NOTES_COLUMN = 2;
const HEADERLESS: Columns = { front: 0, back: 1, notes: NOTES_COLUMN };
const TAG_SEPARATOR = /[;|]/;
const ANKI_TAG_SEPARATOR = /\s+/;
const ANKI_SEPARATORS: Record<string, string> = {
  tab: '\t',
  comma: ',',
  semicolon: ';',
  pipe: '|',
  colon: ':',
  space: ' ',
};
// In priority order; each line of a file splits at the first one it contains.
// The long dashes come after ':' so a file line that split at ':' before still does (its front, and
// so its key, stays the same on re-import).
const PLAIN_SEPARATORS = ['\t', ' = ', ' - ', ':', ' – ', ' — '];
// A pasted line splits at the earliest of these; ':' only when none is there, so "10:30 – half
// past ten" keeps its time.
const PASTE_SEPARATORS = [' = ', ' - ', ' – ', ' — '];
const PASTE_FALLBACK = ':';
// A .txt is read as a table only when its separator splits nearly every sampled row.
const TABLE_SHARE = 0.8;
const SAMPLE_LINES = 10;

/**
 * Reads a card file: CSV (separator sniffed), TSV, an Anki "Notes in Plain Text" export, or plain
 * text lines like `hola - hello`. Never throws: rows it can't use are listed in `skipped` with
 * their line, and repeated keys (see `cardKey`) keep the last row and are listed in `duplicates`.
 */
export function parseCards(text: string, filename: string): ParseResult {
  const extension = /\.([^.]+)$/.exec(filename)?.[1].toLowerCase();
  const skipped: SkippedRow[] = [];
  return toResult(readRows(normalise(text), extension, skipped), skipped);
}

/**
 * Reads pasted text, one card per line, never as CSV. A line with a tab is front, back and
 * notes (a spreadsheet's columns; a first `Front⇥Back` line is a header); any other line splits at
 * its earliest ` = `, ` - `, ` – ` or ` — `, else at `:`. In a tab paste (its first card line holds
 * a tab inside its text), a line without one instead continues the line above, joined with a space:
 * Quizlet quotes nothing, so a definition with a line break arrives as a second line (`pasteJoins`
 * lists them).
 * Never throws; see `parseCards`.
 */
export function parsePaste(text: string): ParseResult {
  const skipped: SkippedRow[] = [];
  return toResult(pasteRows(normalise(text), skipped), skipped);
}

/** The lines `parsePaste` added to the line above, for the import report: a wrong join (a typed
 * `word - meaning` line under spreadsheet rows) is then never silent. */
export function pasteJoins(text: string): JoinedLine[] {
  return pasteLines(normalise(text)).cardLines.flatMap(({ line, joined = [] }) =>
    joined.map((continued) => ({ line: continued, onto: line })),
  );
}

/** A row already split into fields, as an Anki deck's notes are. */
export interface CardRow {
  line: number;
  front: string;
  back: string;
  notes: string;
  tags: string[];
}

/** Cards from rows already split into fields, skipped and repeated by parseCards' own rules. */
export function cardsFromRows(rows: CardRow[]): ParseResult {
  const toRow = ({ line, front, back, notes, tags }: CardRow): Row => ({
    line,
    fields: { front, back, notes, tags: tags.join(' ') },
    tagSeparator: ANKI_TAG_SEPARATOR,
  });
  return toResult(rows.map(toRow), []);
}

const normalise = (text: string) => text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');

function toResult(rows: Row[], skipped: SkippedRow[]): ParseResult {
  const cards = rows.flatMap((row) => toCard(row, skipped));
  return { ...dedupe(cards), skipped: skipped.sort((a, b) => a.line - b.line) };
}

function readRows(text: string, extension: string | undefined, skipped: SkippedRow[]): Row[] {
  const anki = readAnkiHeader(text);
  if (anki) {
    const delimiter = anki.separator ?? sniffDelimiter(text).delimiter;
    return tableRows(text, delimiter, skipped, anki);
  }
  if (extension === 'tsv') return tableRows(text, '\t', skipped);
  const sniffed = sniffDelimiter(text);
  if (extension === 'txt' && !looksLikeTable(text, sniffed)) return plainRows(text, skipped);
  return tableRows(text, sniffed.delimiter, skipped);
}

function looksLikeTable(
  text: string,
  { delimiter, score, rows }: ReturnType<typeof sniffDelimiter>,
) {
  const lines = text
    .split('\n')
    .filter((line) => line.trim() !== '' && !isComment(line))
    .slice(0, SAMPLE_LINES);
  const plainFirst = lines.filter((line) => {
    const plain = firstPlainSeparator(line);
    const delimiterAt = line.indexOf(delimiter);
    return plain && (delimiterAt === -1 || plain.index < delimiterAt);
  }).length;
  if (plainFirst >= TABLE_SHARE * lines.length) return false;
  return rows > 0 && score >= TABLE_SHARE * rows;
}

function tableRows(
  text: string,
  delimiter: string,
  skipped: SkippedRow[],
  anki?: AnkiHeader,
): Row[] {
  const rows: Row[] = [];
  let columns: Columns | undefined;
  for (const record of readRecords(text, delimiter)) {
    if (!('cells' in record)) {
      skipped.push({ line: record.line, reason: 'unclosed quote' });
      continue;
    }
    if (isIgnored(record)) continue;
    if (!columns) {
      const chosen = anki
        ? { columns: anki.columns, isHeader: false }
        : headerColumns(record.cells);
      columns = chosen.columns;
      if (chosen.isHeader) continue;
    }
    const fields: Row['fields'] = {};
    for (const [field, index] of Object.entries(columns) as [Field, number][]) {
      const cell = record.cells[index] ?? '';
      fields[field] = anki?.html ? stripHtml(cell) : cell;
    }
    rows.push({
      line: record.line,
      fields,
      tagSeparator: anki ? ANKI_TAG_SEPARATOR : TAG_SEPARATOR,
    });
  }
  return rows;
}

function headerColumns(firstRow: string[]): { columns: Columns; isHeader: boolean } {
  const columns: Columns = {};
  firstRow.forEach((cell, index) => {
    const field = HEADER_NAMES[cell.trim().toLowerCase()];
    if (field && columns[field] === undefined) columns[field] = index;
  });
  const isHeader = columns.front !== undefined && columns.back !== undefined;
  return isHeader ? { columns, isHeader } : { columns: HEADERLESS, isHeader };
}

interface AnkiHeader {
  separator?: string;
  html: boolean;
  columns: Columns;
}

/** Anki's leading `#key:value` lines; undefined unless they include `#separator:`. */
function readAnkiHeader(text: string): AnkiHeader | undefined {
  const settings = new Map<string, string>();
  for (const line of text.split('\n')) {
    const setting = /^#([^:]+):(.*)$/.exec(line);
    if (!setting) break;
    settings.set(setting[1].trim().toLowerCase(), setting[2].trim());
  }
  const separator = settings.get('separator');
  if (separator === undefined) return undefined;

  const special = new Map<number, Field | 'ignored'>();
  const columnOf = (name: string) => Number(settings.get(`${name} column`)) - 1;
  special.set(columnOf('guid'), 'id');
  special.set(columnOf('tags'), 'tags');
  special.set(columnOf('notetype'), 'ignored');
  special.set(columnOf('deck'), 'ignored');

  const columns: Columns = {};
  for (const [index, field] of special)
    if (index >= 0 && field !== 'ignored') columns[field] = index;
  const remaining: Field[] = ['front', 'back', 'notes'];
  for (let index = 0; remaining.length > 0; index++) {
    if (!special.has(index)) columns[remaining.shift()!] = index;
  }
  return {
    separator:
      ANKI_SEPARATORS[separator.toLowerCase()] ?? (separator.length === 1 ? separator : undefined),
    html: settings.get('html') === 'true',
    columns,
  };
}

// Comments, styles and scripts are markup, not text: dropped with their contents, as Anki does
const HIDDEN = /<!--[\s\S]*?-->|<style\b[\s\S]*?<\/style>|<script\b[\s\S]*?<\/script>/gi;
// Ripple's own list (Anki's TTS list less the containers ul, ol, dl and table, which would add
// blank lines): each opening tag starts a new line
const LINE_BREAK_TAGS = [
  ...['br', 'div', 'p', 'li', 'dd', 'dt', 'tr', 'h[1-6]', 'blockquote', 'pre', 'hr'],
  ...['section', 'article', 'header', 'footer', 'figure', 'figcaption'],
];
const LINE_BREAK = new RegExp(`<(?:${LINE_BREAK_TAGS.join('|')})\\b[^>]*>`, 'gi');
const ENTITY = /&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi;
const MAX_CODE_POINT = 0x10ffff;
const SURROGATES = { from: 0xd800, to: 0xdfff };

/** Anki HTML as plain text: tags removed, line-break tags as newlines, entities decoded. */
export function stripHtml(cell: string): string {
  return cell
    .replace(HIDDEN, '')
    .replace(LINE_BREAK, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(ENTITY, (entity, decimal?: string, hex?: string, name?: string) => {
      if (name !== undefined) return ENTITIES.get(name) ?? entity;
      const code = decimal === undefined ? parseInt(hex!, 16) : Number(decimal);
      return isCharacter(code) ? String.fromCodePoint(code) : entity;
    });
}

// A number that names no character (0, past U+10FFFF, a lone surrogate) stays as written
const isCharacter = (code: number) =>
  code >= 1 && code <= MAX_CODE_POINT && (code < SURROGATES.from || code > SURROGATES.to);

// A Map, so a name like &constructor; can't reach Object's own properties
const ENTITIES = new Map([
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['quot', '"'],
  ['apos', "'"],
  ['nbsp', ' '],
  ['ndash', '–'],
  ['mdash', '—'],
  ['hellip', '…'],
  ['laquo', '«'],
  ['raquo', '»'],
  ['shy', ''],
]);

function firstPlainSeparator(line: string): Separator | undefined {
  for (const separator of PLAIN_SEPARATORS) {
    const index = line.indexOf(separator);
    if (index !== -1) return { separator, index };
  }
  return undefined;
}

type Separator = { separator: string; index: number };

function plainRows(text: string, skipped: SkippedRow[]): Row[] {
  return lines(text).flatMap(({ line, content }) =>
    splitRow(line, content, firstPlainSeparator(content), skipped),
  );
}

function pasteRows(text: string, skipped: SkippedRow[]): Row[] {
  const { columns, cardLines } = pasteLines(text);
  return cardLines.flatMap(({ line, content }) => {
    if (!content.includes('\t')) {
      return splitRow(line, content, earliestPasteSeparator(content), skipped);
    }
    const cells = content.split('\t');
    const fields: Row['fields'] = {};
    for (const [field, at] of Object.entries(columns) as [Field, number][])
      fields[field] = cells[at];
    return [{ line, fields, tagSeparator: TAG_SEPARATOR }];
  });
}

type Line = { line: number; content: string; joined?: number[] };

/** The lines that hold a card: blank and comment lines dropped, numbered from 1. */
const lines = (text: string): Line[] =>
  text
    .split('\n')
    .map((content, index) => ({ line: index + 1, content }))
    .filter(({ content }) => content.trim() !== '' && !isComment(content));

/**
 * A paste's columns and card lines: a first tab line naming its columns is taken off as the header;
 * in a tab paste (the first card line holds a tab inside its text) each line without a tab joins
 * the line above.
 */
function pasteLines(text: string): { columns: Columns; cardLines: Line[] } {
  const kept = lines(text);
  const first = kept[0]?.content ?? '';
  const header = first.includes('\t') ? headerColumns(first.split('\t')) : undefined;
  const cardLines = header?.isHeader ? kept.slice(1) : kept;
  return {
    columns: header?.isHeader ? withNotes(header.columns) : HEADERLESS,
    // Trimmed first: a stray indent or trailing tab on the first line doesn't make a table.
    cardLines: cardLines[0]?.content.trim().includes('\t') ? joinContinued(cardLines) : cardLines,
  };
}

// Later tab lines follow the header's order, as a .tsv does; a 3rd column it doesn't name stays
// notes, as with no header.
const withNotes = (columns: Columns): Columns =>
  Object.values(columns).includes(NOTES_COLUMN) ? columns : { notes: NOTES_COLUMN, ...columns };

/** Each line without a tab joined to the line above (the first line holds a tab). */
function joinContinued(cardLines: Line[]): Line[] {
  const joined: Line[] = [];
  for (const { line, content } of cardLines) {
    const above = joined.at(-1);
    if (above && !content.includes('\t')) {
      // Only spaces trimmed above: a trailing tab still marks an empty last column.
      above.content = `${above.content.replace(/ +$/, '')} ${content.trim()}`;
      above.joined = [...(above.joined ?? []), line];
    } else {
      joined.push({ line, content });
    }
  }
  return joined;
}

function earliestPasteSeparator(content: string): Separator | undefined {
  const found = PASTE_SEPARATORS.map((separator) => ({
    separator,
    index: content.indexOf(separator),
  }))
    .filter(({ index }) => index !== -1)
    .sort((a, b) => a.index - b.index)[0];
  if (found) return found;
  const index = content.indexOf(PASTE_FALLBACK);
  return index === -1 ? undefined : { separator: PASTE_FALLBACK, index };
}

function splitRow(
  line: number,
  content: string,
  found: Separator | undefined,
  skipped: SkippedRow[],
): Row[] {
  if (!found) {
    skipped.push({ line, reason: 'no separator' });
    return [];
  }
  const front = content.slice(0, found.index);
  const back = content.slice(found.index + found.separator.length);
  return [{ line, fields: { front, back }, tagSeparator: TAG_SEPARATOR }];
}

function toCard({ line, fields, tagSeparator }: Row, skipped: SkippedRow[]): ParsedCard[] {
  const value = (field: Field) => fields[field]?.trim() || undefined;
  const front = value('front');
  const back = value('back');
  if (!front || !back) {
    skipped.push({ line, reason: front ? 'no back' : 'no front' });
    return [];
  }
  const card: ParsedCard = { front, back, tags: splitTags(fields.tags, tagSeparator), line };
  for (const field of ['example', 'notes', 'id'] as const) {
    const optional = value(field);
    if (optional) card[field] = optional;
  }
  return [card];
}

const splitTags = (tags = '', separator: RegExp) =>
  tags
    .split(separator)
    .map((tag) => tag.trim())
    .filter(Boolean);

function dedupe(cards: ParsedCard[]): Pick<ParseResult, 'cards' | 'duplicates'> {
  const byKey = new Map<string, ParsedCard[]>();
  for (const card of cards) {
    const key = cardKey(card);
    const group = byKey.get(key);
    if (group) group.push(card);
    else byKey.set(key, [card]);
  }
  const winners = new Set([...byKey.values()].map((group) => group[group.length - 1]));
  const duplicates = [...byKey.values()]
    .filter((group) => group.length > 1)
    .map((group) => ({ front: group[group.length - 1].front, lines: group.map((c) => c.line) }));
  return { cards: cards.filter((card) => winners.has(card)), duplicates };
}
