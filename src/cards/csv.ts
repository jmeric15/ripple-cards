// A tolerant RFC 4180 reader that remembers the line each row starts on, so the import summary can
// point at bad rows. Written here rather than using papaparse, whose API doesn't give row lines.

/** `firstQuoted`: the first cell was written in quotes, so a `#` there is text, not a comment. */
type Cells = { cells: string[]; firstQuoted: boolean };
type CsvRecord = ({ line: number } & Cells) | { line: number; unclosedQuote: true };

const QUOTE = '"';

/** Splits normalised text (LF line endings) into records. */
export function readRecords(text: string, delimiter: string): CsvRecord[] {
  const records: CsvRecord[] = [];
  const lineStarts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') lineStarts.push(i + 1);
  let line = 0; // reading only moves forward, so the line cursor does too
  const lineAt = (index: number) => {
    while (line + 1 < lineStarts.length && lineStarts[line + 1] <= index) line++;
    return line;
  };

  let i = 0;
  while (i < text.length) {
    const startLine = lineAt(i);
    const row = readRow(text, i, delimiter);
    if (row.unclosedQuote) {
      records.push({ line: startLine + 1, unclosedQuote: true });
      i = startLine + 1 < lineStarts.length ? lineStarts[startLine + 1] : text.length;
    } else {
      records.push({ line: startLine + 1, cells: row.cells, firstQuoted: row.firstQuoted });
      i = row.end;
    }
  }
  return records;
}

type Row = { unclosedQuote: true } | ({ unclosedQuote: false; end: number } & Cells);

function readRow(text: string, start: number, delimiter: string): Row {
  const cells: string[] = [];
  let i = start;
  for (;;) {
    let cell = '';
    if (text[i] === QUOTE) {
      const close = findClosingQuote(text, i + 1);
      if (close === -1) return { unclosedQuote: true };
      cell = text.slice(i + 1, close).replaceAll('""', QUOTE);
      i = close + 1;
      const next = text[i];
      // A field that ran over a newline and closed mid-text almost certainly swallowed the start
      // of the next row (a stray quote), so treat its quote as unclosed.
      if (cell.includes('\n') && next !== undefined && next !== delimiter && next !== '\n') {
        return { unclosedQuote: true };
      }
    }
    while (i < text.length && text[i] !== delimiter && text[i] !== '\n') cell += text[i++];
    cells.push(cell);
    if (text[i] !== delimiter) {
      return { unclosedQuote: false, cells, firstQuoted: text[start] === QUOTE, end: i + 1 };
    }
    i++;
  }
}

function findClosingQuote(text: string, from: number): number {
  for (let i = from; i < text.length; i++) {
    if (text[i] !== QUOTE) continue;
    if (text[i + 1] === QUOTE) i++;
    else return i;
  }
  return -1;
}

/** Candidates in tie-break order. */
const DELIMITERS = ['\t', ';', ','] as const;
const SNIFF_ROWS = 10;

/** The one comment rule for every format: text starting with `#`. */
export const isComment = (text: string) => text.trimStart().startsWith('#');

/** A blank row, or one whose first cell is an unquoted comment. */
export const isIgnored = ({ cells, firstQuoted }: Cells) =>
  cells.every((cell) => cell.trim() === '') || (!firstQuoted && isComment(cells[0]));

/**
 * How well a delimiter splits the first rows: the number of rows that have the most common cell
 * count of 2 or more. Counting whole records (not physical lines) keeps a multi-line field or one
 * short row from deciding the separator.
 */
function delimiterScore(text: string, delimiter: string): { score: number; rows: number } {
  const sample = readRecords(text, delimiter)
    .flatMap((record) => ('cells' in record && !isIgnored(record) ? [record.cells] : []))
    .slice(0, SNIFF_ROWS);
  const counts = new Map<number, number>();
  for (const { length } of sample)
    if (length >= 2) counts.set(length, (counts.get(length) ?? 0) + 1);
  return { score: Math.max(0, ...counts.values()), rows: sample.length };
}

/** The delimiter that splits the sample best, with its score; `,` when none splits anything. */
export function sniffDelimiter(text: string): { delimiter: string; score: number; rows: number } {
  let best = { delimiter: ',', score: 0, rows: 0 };
  for (const delimiter of DELIMITERS) {
    const result = delimiterScore(text, delimiter);
    if (result.score > best.score) best = { delimiter, ...result };
  }
  return best;
}
