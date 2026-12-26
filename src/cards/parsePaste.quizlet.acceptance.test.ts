import { describe, expect, it } from 'vitest';
import { parsePaste } from './parseCards';

// Acceptance, 17.3 plan v1 Step 1 (continued lines); lands with Step 1. request.md:16 "Also check
// that a real Quizlet export imports, and fix it if not." Quizlet's shape is R2 (milestone plan):
// Tab between term and definition, New line between rows, nothing quoted, no header, so a
// definition with a line break comes out as a second line. Words are made up (card data never in
// git; request.md:39 "Russian word lists"). Expected cards are literals.
const DOG = 'соба́ка'; // plan Tests: Cyrillic with a stress mark
const card = (line: number, front: string, back: string, notes?: string) => ({
  front,
  back,
  ...(notes === undefined ? {} : { notes }),
  tags: [],
  line,
});

describe("parsePaste: Quizlet's default export (Tab, New line, Copy text)", () => {
  // plan Tests 1: stress mark, ё, commas, double quotes and ` - ` stay in the back; a definition
  // running onto a second and a third line is one card joined with a space (Step 1); the card count
  // equals the number of terms; nothing skipped
  it('reads one card per term, whatever the definitions hold', () => {
    const paste = [
      'кот\tcat',
      `${DOG}\tdog, "good boy"`,
      'ёж\thedgehog - small, prickly',
      'дом\thouse,',
      'a home - where you live',
      'also: a building',
    ].join('\n');
    expect(parsePaste(paste)).toEqual({
      cards: [
        card(1, 'кот', 'cat'),
        card(2, DOG, 'dog, "good boy"'),
        card(3, 'ёж', 'hedgehog - small, prickly'),
        card(4, 'дом', 'house, a home - where you live also: a building'),
      ],
      skipped: [],
      duplicates: [],
    });
  });

  // plan Tests 2: a continuation line holding a separator is not split into its own card; Step 1
  // "a line without a tab continues the line above it", so one with no separator (today a "no
  // separator" skip, plan Facts) joins too
  it.each(['over - a river', 'over: a river', 'over = a river', 'over – a river', 'over a river'])(
    'joins the continuation %j to the definition above',
    (continuation) => {
      const { cards, skipped } = parsePaste(`кот\tcat\nмост\tbridge,\n${continuation}`);
      expect(cards).toEqual([card(1, 'кот', 'cat'), card(2, 'мост', `bridge, ${continuation}`)]);
      expect(skipped).toEqual([]);
    },
  );

  // decisions.md: a one-card Quizlet paste whose definition runs onto a second line still joins
  // (code review r1 replaced the share rule with "the first card line holds a tab")
  it('joins a one-card paste whose definition runs onto a second line', () => {
    expect(parsePaste('ёж\thedgehog\nsmall - and prickly').cards).toEqual([
      card(1, 'ёж', 'hedgehog small - and prickly'),
    ]);
  });

  // plan Tests 6: a Term⇥Definition header, then rows with a continued definition
  it('joins a continued definition under a Term/Definition header', () => {
    expect(parsePaste('Term\tDefinition\nкот\tcat\nмост\tbridge,\nover a river')).toEqual({
      cards: [card(2, 'кот', 'cat'), card(3, 'мост', 'bridge, over a river')],
      skipped: [],
      duplicates: [],
    });
  });

  // plan Tests 7; Step 1 "it extends that line's last cell (… notes in a 3-column paste)"
  it('joins a continuation to the notes in a 3-column paste', () => {
    expect(parsePaste(`кот\tcat\tmasc.\n${DOG}\tdog\tfem.\nplural: собаки`).cards).toEqual([
      card(1, 'кот', 'cat', 'masc.'),
      card(2, DOG, 'dog', 'fem. plural: собаки'),
    ]);
  });

  // request.md Gate 1 (17.3) answer 3: a continuation line's own leading and trailing spaces are
  // trimmed, so each join is one space
  it("trims a continuation line's own spaces, so each join is one space", () => {
    expect(parsePaste('кот\tcat\nмост\tbridge,\n   over a river   \n  and a road').cards).toEqual([
      card(1, 'кот', 'cat'),
      card(2, 'мост', 'bridge, over a river and a road'),
    ]);
  });

  // request.md Gate 1 (17.3) answer 1: the header counts toward "at least half" (2 of 4 here;
  // without it 1 of 3, which would read as today). Code review r1 replaced the share with "the first
  // card line holds a tab" (decisions.md); the expected card is unchanged.
  it('joins continued lines under a header whose first card line holds a tab', () => {
    expect(parsePaste('Term\tDefinition\nмост\tbridge,\nover - a river\nand: a road')).toEqual({
      cards: [card(2, 'мост', 'bridge, over - a river and: a road')],
      skipped: [],
      duplicates: [],
    });
  });

  // plan Tests 8; Step 1 "The joined card keeps the first line's number", as duplicates use it.
  // plan Assumptions (V): blank lines are dropped first, so the lines either side still join
  it("gives a joined card its first line's number, in cards and duplicates", () => {
    const paste = 'дом\thouse\na home\nкот\tcat\nдом\tbuilding\n\ntall';
    expect(parsePaste(paste)).toEqual({
      cards: [card(3, 'кот', 'cat'), card(4, 'дом', 'building tall')],
      skipped: [],
      duplicates: [{ front: 'дом', lines: [1, 4] }],
    });
  });
});

describe('parsePaste: pastes that read as today', () => {
  // plan Tests 3; Step 1 (v2) a paste whose first card line has no tab reads exactly as today
  it('reads a paste with no tab lines line by line, skipping a line with no separator', () => {
    expect(parsePaste('кот – cat\nёж: hedgehog\nмост\nдом = house')).toEqual({
      cards: [card(1, 'кот', 'cat'), card(2, 'ёж', 'hedgehog'), card(4, 'дом', 'house')],
      skipped: [{ line: 3, reason: 'no separator' }],
      duplicates: [],
    });
  });

  // plan Tests 4: a mostly-dash paste with one tab line; v2: its first card line has no tab
  it('reads tabless lines as their own cards when the first card line has no tab', () => {
    expect(parsePaste('кот – cat\nёж\thedgehog\nмост - bridge').cards).toEqual([
      card(1, 'кот', 'cat'),
      card(2, 'ёж', 'hedgehog'),
      card(3, 'мост', 'bridge'),
    ]);
  });

  // plan Tests 5; Step 1 "A tabless line with no line above (the paste's first card line, or right
  // after a header) is read as today"; v2: such a paste isn't a tab paste at all
  it.each([
    ['first card line', '# my set\nёж - hedgehog\nкот\tcat\nдом\thouse'],
    ['line after a header', 'Term\tDefinition\nёж - hedgehog\nкот\tcat\nдом\thouse'],
  ])('reads a paste whose %s is tabless as today', (_, paste) => {
    expect(parsePaste(paste).cards).toEqual([
      card(2, 'ёж', 'hedgehog'),
      card(3, 'кот', 'cat'),
      card(4, 'дом', 'house'),
    ]);
  });
});
