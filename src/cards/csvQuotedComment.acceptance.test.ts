import { describe, expect, it } from 'vitest';
import { parseCards } from './parseCards';

// Acceptance, plan step 1 (csv.ts comment rule). request.md:67-69 R3-1 "an id starting with # drops
// its row on re-import even with id first → ... the comment rule applies only to an unquoted #
// first cell, with a parser test ...; test the `#aB3x` scenario". Plan v1 Design picks the parser
// option of R3-1.
const rows = (text: string) =>
  parseCards(text, 'cards.csv').cards.map(({ id, front, back }) => ({ id, front, back }));

describe('quoted # first cell (plan step 1)', () => {
  // request.md:68 "the comment rule applies only to an unquoted # first cell"
  it('reads a row whose first cell is a quoted "#aB3x"', () => {
    const text = 'id,front,back\n"#aB3x",uno,one\nk2,dos,two\n';
    expect(rows(text)).toEqual([
      { id: '#aB3x', front: 'uno', back: 'one' },
      { id: 'k2', front: 'dos', back: 'two' },
    ]);
  });

  // request.md:68 the rule still applies to an unquoted # first cell
  it('still skips a row whose first cell is an unquoted #', () => {
    const text = 'id,front,back\n#aB3x,uno,one\nk2,dos,two\n';
    expect(rows(text)).toEqual([{ id: 'k2', front: 'dos', back: 'two' }]);
  });
});
