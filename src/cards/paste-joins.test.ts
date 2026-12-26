import { describe, expect, it } from 'vitest';
import { parsePaste, pasteJoins } from './parseCards';

// 17.3 code review round 1: a tab paste is one whose first card line holds a tab, however many
// lines its definitions run to; every line it joins is listed, so a wrong join is never silent.
const fronts = (text: string) => parsePaste(text).cards.map((c) => [c.front, c.back]);

describe('a tab paste: its first card line holds a tab (review r1 #1)', () => {
  it('joins definitions that run to three lines, though most lines have no tab', () => {
    const paste = [
      'кот\tcat',
      'У меня есть кот - I have a cat',
      'кошка, котик',
      'дом\thouse',
      'Мой дом - my house',
      'дома, домой',
    ].join('\n');
    expect(fronts(paste)).toEqual([
      ['кот', 'cat У меня есть кот - I have a cat кошка, котик'],
      ['дом', 'house Мой дом - my house дома, домой'],
    ]);
    expect(parsePaste(paste).skipped).toEqual([]);
  });
});

describe('pasteJoins lists each joined line (review r1 #2)', () => {
  it('names typed dash lines joined under spreadsheet rows', () => {
    const paste = 'кот\tcat\nсобака\tdog\nрыба\tfish\nдом - house\nсад - garden';
    expect(fronts(paste).at(-1)).toEqual(['рыба', 'fish дом - house сад - garden']);
    expect(pasteJoins(paste)).toEqual([
      { line: 4, onto: 3 },
      { line: 5, onto: 3 },
    ]);
  });

  it('names a heading line joined to the card above, counting blank lines', () => {
    const paste = 'кот\tcat\nсобака\tdog\n\nFood\nхлеб\tbread';
    expect(pasteJoins(paste)).toEqual([{ line: 4, onto: 2 }]);
  });

  it('is empty for a paste that is not a tab paste, or has no tabless lines', () => {
    expect(pasteJoins('ёж - hedgehog\nкот\tcat\nдом\thouse')).toEqual([]);
    expect(pasteJoins('Term\tDefinition\nкот\tcat\nдом\thouse')).toEqual([]);
    expect(pasteJoins('')).toEqual([]);
  });
});

// 17.3 code review round 2 (A): a stray tab with no text on one side doesn't make a tab paste.
describe('a stray tab on the first line (review r2 A)', () => {
  it.each([
    ['an indented first line', '\tкот - cat\nдом - house\nсад - garden'],
    ['a trailing tab', 'кот - cat\t\nдом - house\nсад - garden'],
  ])('%s: the lines under it read as their own cards, none joined', (_, paste) => {
    expect(fronts(paste).slice(-2)).toEqual([
      ['дом', 'house'],
      ['сад', 'garden'],
    ]);
    expect(pasteJoins(paste)).toEqual([]);
  });
});

// 17.3 code review round 3: a space beside the first line's tab still makes a tab paste.
it.each(['кот \tcat', 'кот\t cat'])('a first line %j still joins the lines under it', (first) => {
  const paste = `${first}\nёж\thedgehog,\nsmall and prickly`;
  expect(fronts(paste).at(-1)).toEqual(['ёж', 'hedgehog, small and prickly']);
  expect(pasteJoins(paste)).toEqual([{ line: 3, onto: 2 }]);
});
