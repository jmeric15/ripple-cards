import { describe, expect, it } from 'vitest';
import { parseCards, parsePaste } from './parseCards';

// Acceptance, plan step 1. request.md:194-195 "5.1 Paste a list. Also accept – and — as
// separators."
const pairs = (text: string) => parsePaste(text).cards.map((c) => [c.front, c.back]);

describe('parsePaste', () => {
  // plan.md:17-21 the earliest spaced separator wins; ':' only when no spaced one is present
  it.each([
    ['to be – ser - estar', 'to be', 'ser - estar'],
    ['¿Cómo estás, amigo? – How are you?', '¿Cómo estás, amigo?', 'How are you?'],
    ['10:30 – half past ten', '10:30', 'half past ten'],
    ['hola: hello', 'hola', 'hello'],
    // request.md:194 en dash and em dash; plan.md:17 the full spaced list
    ['perro – dog', 'perro', 'dog'],
    ['gato — cat', 'gato', 'cat'],
  ])('splits %j', (line, front, back) => {
    expect(pairs(line)).toEqual([[front, back]]);
  });

  // plan.md:15 a paste never sniffs CSV: commas stay in the text
  it('reads comma lines as plain lines, not CSV', () => {
    expect(pairs('uno, dos - one, two\ntres, cuatro - three, four')).toEqual([
      ['uno, dos', 'one, two'],
      ['tres, cuatro', 'three, four'],
    ]);
  });

  // plan.md:16 a tab line is front, back, then notes; a Front⇥Back first line is a header
  it('splits tab lines into front, back and notes, skipping a Front/Back header', () => {
    const { cards, skipped } = parsePaste('Front\tBack\nperro\tdog\tmasc.\ngato\tcat');
    expect(cards.map(({ front, back, notes }) => ({ front, back, notes }))).toEqual([
      { front: 'perro', back: 'dog', notes: 'masc.' },
      { front: 'gato', back: 'cat', notes: undefined },
    ]);
    expect(skipped).toEqual([]);
  });

  // plan.md:22-25 blank and # lines ignored; no separator → "no separator"; 1-based lines
  it('ignores blank and comment lines and skips a line with no separator', () => {
    const { cards, skipped } = parsePaste('# Spanish\n\nperro – dog\nhola\ngato – cat\n');
    expect(cards.map((c) => [c.front, c.line])).toEqual([
      ['perro', 3],
      ['gato', 5],
    ]);
    expect(skipped).toEqual([{ line: 4, reason: 'no separator' }]);
  });

  // plan.md:24 repeated fronts keep the last line and are listed in duplicates
  it('keeps the last of repeated fronts and lists them', () => {
    const { cards, duplicates } = parsePaste('perro – dog\nPerro – hound');
    expect(cards.map((c) => [c.front, c.back])).toEqual([['Perro', 'hound']]);
    expect(duplicates).toEqual([{ front: 'Perro', lines: [1, 2] }]);
  });

  // plan.md:26 a leading BOM and \r\n are normalised as for files
  it('normalises a BOM and CRLF line ends', () => {
    expect(parsePaste('﻿perro – dog\r\ngato – cat\r\n').cards.map((c) => c.front)).toEqual([
      'perro',
      'gato',
    ]);
  });

  // plan.md:105 a paste with no usable rows: no cards, the skipped rows still listed
  it('returns no cards for a paste with no separators', () => {
    expect(parsePaste('perro\ngato')).toEqual({
      cards: [],
      skipped: [
        { line: 1, reason: 'no separator' },
        { line: 2, reason: 'no separator' },
      ],
      duplicates: [],
    });
  });
});

describe('parseCards with long dashes', () => {
  // plan.md:14 "`.txt` files with long dashes now split too"
  it('splits .txt lines at a spaced en dash or em dash', () => {
    const { cards } = parseCards('perro – dog\ngato — cat\n', 'words.txt');
    expect(cards.map((c) => [c.front, c.back])).toEqual([
      ['perro', 'dog'],
      ['gato', 'cat'],
    ]);
  });
});
