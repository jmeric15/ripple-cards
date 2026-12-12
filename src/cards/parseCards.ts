import { cardKey } from './cardKey';
import { isIgnored, readRecords, sniffDelimiter } from './csv';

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
const HEADERLESS: Columns = { front: 0, back: 1, notes: 2 };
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
// In priority order; each line splits at the first one it contains.
const PLAIN_SEPARATORS = ['\t', ' = ', ' - ', ':'];
// A .txt is read as a table only when its separator splits nearly every sampled row.
const TABLE_SHARE = 0.8;
const SAMPLE_LINES = 10;

/**
 * Reads a card file: CSV (separator sniffed), TSV, an Anki "Notes in Plain Text" export, or plain
 * text lines like `hola - hello`. Never throws: rows it can't use are listed in `skipped` with
 * their line, and repeated keys (see `cardKey`) keep the last row and are listed in `duplicates`.
 */
export function parseCards(text: string, filename: string): ParseResult {
  const normalised = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const extension = /\.([^.]+)$/.exec(filename)?.[1].toLowerCase();
  const skipped: SkippedRow[] = [];
  const rows = readRows(normalised, extension, skipped);
  const cards = rows.flatMap((row) => toCard(row, skipped));
  return { ...dedupe(cards), skipped: skipped.sort((a, b) => a.line - b.line) };
}

function readRows(text: string, extension: string | undefined, skipped: SkippedRow[]): Row[] {
  const anki = readAnkiHeader(text);
  if (anki) {
    const delimiter = anki.separator ?? sniffDelimiter(text).delimiter;
    const ankiColumns = () => ({ columns: anki.columns, isHeader: false });
    return tableRows(text, delimiter, skipped, ankiColumns, anki);
  }
  if (extension === 'tsv') return tableRows(text, '\t', skipped, headerColumns);
  const sniffed = sniffDelimiter(text);
  if (extension === 'txt' && !looksLikeTable(text, sniffed)) return plainRows(text, skipped);
  return tableRows(text, sniffed.delimiter, skipped, headerColumns);
}

function looksLikeTable(
  text: string,
  { delimiter, score, rows }: ReturnType<typeof sniffDelimiter>,
) {
  const lines = text
    .split('\n')
    .filter((line) => line.trim() !== '' && !line.trimStart().startsWith('#'))
    .slice(0, SAMPLE_LINES);
  const plainFirst = lines.filter((line) => {
    const plain = firstPlainSeparator(line);
    const delimiterAt = line.indexOf(delimiter);
    return plain && (delimiterAt === -1 || plain.index <= delimiterAt);
  }).length;
  if (plainFirst >= TABLE_SHARE * lines.length) return false;
  return rows > 0 && score >= TABLE_SHARE * rows;
}

function tableRows(
  text: string,
  delimiter: string,
  skipped: SkippedRow[],
  columnsFor: (firstRow: string[]) => { columns: Columns; isHeader: boolean },
  anki?: AnkiHeader,
): Row[] {
  const rows: Row[] = [];
  let columns: Columns | undefined;
  for (const record of readRecords(text, delimiter)) {
    if (!('cells' in record)) {
      skipped.push({ line: record.line, reason: 'unclosed quote' });
      continue;
    }
    if (isIgnored(record.cells)) continue;
    if (!columns) {
      const chosen = columnsFor(record.cells);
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
  const remaining: Field[] = ['front', 'back', 'notes'];
  for (let index = 0; remaining.length > 0; index++) {
    const field = special.has(index) ? special.get(index) : remaining.shift();
    if (field && field !== 'ignored') columns[field] = index;
  }
  return {
    separator:
      ANKI_SEPARATORS[separator.toLowerCase()] ?? (separator.length === 1 ? separator : undefined),
    html: settings.get('html') === 'true',
    columns,
  };
}

function stripHtml(cell: string): string {
  return cell
    .replace(/<(br|div)\b[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, entity: string) => ENTITIES[entity]);
}
const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  '#39': "'",
  nbsp: ' ',
};

function firstPlainSeparator(line: string) {
  for (const separator of PLAIN_SEPARATORS) {
    const index = line.indexOf(separator);
    if (index !== -1) return { separator, index };
  }
  return undefined;
}

function plainRows(text: string, skipped: SkippedRow[]): Row[] {
  return text.split('\n').flatMap((content, index) => {
    const line = index + 1;
    if (content.trim() === '' || content.trimStart().startsWith('#')) return [];
    const found = firstPlainSeparator(content);
    if (!found) {
      skipped.push({ line, reason: 'no separator' });
      return [];
    }
    const front = content.slice(0, found.index);
    const back = content.slice(found.index + found.separator.length);
    return [{ line, fields: { front, back }, tagSeparator: TAG_SEPARATOR }];
  });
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
