import { describe, expect, it } from 'vitest';
import {
  parseCards,
  parsePaste,
  type DuplicateKey,
  type ParsedCard,
  type SkippedRow,
} from './parseCards';

// Source keys used in the comments:
//   PP   = project-plan.md "Decisions › Card file"
//   B<n> = plan.md Step 2 behaviour n;  T = plan.md Step 2 test list
const card = (line: number, front: string, back: string, extra: Partial<ParsedCard> = {}) => ({
  front,
  back,
  tags: [],
  line,
  ...extra,
});

interface Row {
  name: string;
  text: string;
  file: string;
  cards: ParsedCard[];
  skipped?: SkippedRow[];
  duplicates?: DuplicateKey[];
}

const check = ({ text, file, cards, skipped = [], duplicates = [] }: Row) =>
  expect(parseCards(text, file)).toEqual({ cards, skipped, duplicates });

describe('parseCards: delimited files, quotes and line numbers', () => {
  it.each<Row>([
    {
      // T: Excel's BOM + `;` + CRLF in one file with a header (PP: BOM, CRLF, sniffed `;`; B1)
      name: 'Excel BOM, semicolons and CRLF with a header',
      text: '﻿front;back;notes\r\nhola;hello;greeting\r\nadiós;bye;\r\n',
      file: 'words.csv',
      cards: [card(2, 'hola', 'hello', { notes: 'greeting' }), card(3, 'adiós', 'bye')],
    },
    {
      // B1: CR-only line endings are treated like LF
      name: 'CR-only line endings',
      text: 'hola,hello\rgato,cat',
      file: 'cr.csv',
      cards: [card(1, 'hola', 'hello'), card(2, 'gato', 'cat')],
    },
    {
      // T: quoted comma, quote and newline; line numbers after a multi-line field (B2, B3)
      name: 'quoted comma, doubled quote and newline',
      text: 'front,back\n"uno, dos","one, two"\n"say ""hi""",hello\n"line\nbreak",two lines\nafter,next\n',
      file: 'q.csv',
      cards: [
        card(2, 'uno, dos', 'one, two'),
        card(3, 'say "hi"', 'hello'),
        card(4, 'line\nbreak', 'two lines'),
        card(6, 'after', 'next'),
      ],
    },
    {
      // T: a multi-line field and a short row inside the sniff window (B5, B10 "no back")
      name: 'multi-line field and short row in the sniff window',
      text: 'hola,hello\n"a\nb",c\nsolo\ngato,cat\n',
      file: 'x.csv',
      cards: [card(1, 'hola', 'hello'), card(2, 'a\nb', 'c'), card(5, 'gato', 'cat')],
      skipped: [{ line: 4, reason: 'no back' }],
    },
    {
      // T: a comma file with `;` in some backs still sniffs `,` (B5); tags split on `;` (B9)
      name: 'comma file with semicolons in backs',
      text: 'front,back,tags\nperro,dog;hound,animals\ngato,cat,animals;pets\n',
      file: 'pets.csv',
      cards: [
        card(2, 'perro', 'dog;hound', { tags: ['animals'] }),
        card(3, 'gato', 'cat', { tags: ['animals', 'pets'] }),
      ],
    },
    {
      // B5: ties go tab, then `;`, then `,`
      name: 'sniff tie prefers semicolon over comma',
      text: 'a;b,c\nd;e,f\n',
      file: 'tie.csv',
      cards: [card(1, 'a', 'b,c'), card(2, 'd', 'e,f')],
    },
    {
      // B4: `,` if no separator scores; B10: a row without a back is skipped
      name: 'no separator scores: one-cell row skipped',
      text: 'solo\n',
      file: 'one.csv',
      cards: [],
      skipped: [{ line: 1, reason: 'no back' }],
    },
    {
      // T: unclosed quote followed by more rows, including quoted ones (B2 second rule)
      name: 'unclosed quote before a quoted row',
      text: 'front,back\n"Hola,hello\n"adios",bye\ngato,"cat"\n',
      file: 'u.csv',
      cards: [card(3, 'adios', 'bye'), card(4, 'gato', 'cat')],
      skipped: [{ line: 2, reason: 'unclosed quote' }],
    },
    {
      // B2: a quote that never closes before end of file; tokenizing resumes at the next line
      name: 'quote never closes',
      text: 'a,b\n"never closes,x\nc,d\n',
      file: 'u2.csv',
      cards: [card(1, 'a', 'b'), card(3, 'c', 'd')],
      skipped: [{ line: 2, reason: 'unclosed quote' }],
    },
    {
      // T: a mid-field quote is literal; text after a closing quote is appended (B2)
      name: 'mid-field quote and text after a closing quote',
      text: 'tv,5" screen\n"Hola" amigo,hi friend\n',
      file: 'm.csv',
      cards: [card(1, 'tv', '5" screen'), card(2, 'Hola amigo', 'hi friend')],
    },
    {
      // T: trailing newlines add no row and no skip (B3)
      name: 'trailing newlines',
      text: 'a,b\n\n\n',
      file: 't.csv',
      cards: [card(1, 'a', 'b')],
    },
  ])('$name', check);
});

describe('parseCards: headers and columns', () => {
  it.each<Row>([
    {
      // T: a header after `#` lines (B3 "first row" = first remaining record; PP aliases)
      name: 'header after comment lines',
      text: '# my words\n#\nword,meaning,example\n\ncomer,to eat,Yo como pan\n# later note\n',
      file: 'w.csv',
      cards: [card(5, 'comer', 'to eat', { example: 'Yo como pan' })],
    },
    {
      // PP aliases, case-insensitive (B6); notes/tag/id columns; `|` tags (B9); unknown column
      name: '.tsv header with every alias kind',
      text: 'Question\tAnswer\tNote\tTag\tID\tExtra\n¿Qué?\tWhat?\tinformal\tq|basic\tx1\tignored\n',
      file: 'deck.tsv',
      cards: [card(2, '¿Qué?', 'What?', { notes: 'informal', tags: ['q', 'basic'], id: 'x1' })],
    },
    {
      // PP: term → front, translation → back (B6)
      name: 'term/translation header',
      text: ' Term , Translation \nperro,dog\n',
      file: 'tt.csv',
      cards: [card(2, 'perro', 'dog')],
    },
    {
      // T: header-less 3-column CSV → notes; further columns ignored (PP, B6)
      name: 'no header: front, back, notes',
      text: 'hola,hello,greeting,extra\n',
      file: 'h.csv',
      cards: [card(1, 'hola', 'hello', { notes: 'greeting' })],
    },
    {
      // T: more cells than header columns are ignored (B6)
      name: 'more cells than header columns',
      text: 'front,back\nhola,hello,surplus\n',
      file: 'more.csv',
      cards: [card(2, 'hola', 'hello')],
    },
    {
      // B9: tags trimmed, empties dropped
      name: 'tags trimmed and empties dropped',
      text: 'front,back,tags\nx,y, a ;; b |\n',
      file: 'tags.csv',
      cards: [card(2, 'x', 'y', { tags: ['a', 'b'] })],
    },
    {
      // T: whitespace-only front; B9 whitespace-only field is empty; B10 reasons
      name: 'whitespace-only front or back',
      text: 'front,back\n   ,hello\nhola,   \n',
      file: 'ws.csv',
      cards: [],
      skipped: [
        { line: 2, reason: 'no front' },
        { line: 3, reason: 'no back' },
      ],
    },
    {
      // T: empty text
      name: 'empty text',
      text: '',
      file: 'empty.csv',
      cards: [],
    },
    {
      // T: header-only file
      name: 'header only',
      text: 'front,back\n',
      file: 'head.csv',
      cards: [],
    },
  ])('$name', check);

  // B9: "Empty optional fields are omitted" (keys absent, not undefined)
  it('omits empty optional fields', () => {
    const { cards } = parseCards('front,back,example,notes,tags,id\nx,y, , , ,\n', 'o.csv');
    expect(cards).toStrictEqual([{ front: 'x', back: 'y', tags: [], line: 2 }]);
  });
});

describe('parseCards: file types and plain text', () => {
  it.each<Row>([
    {
      // T: `.txt` of `gato - cat, feline` lines stays plain text (B4)
      name: '.txt with commas in plain lines',
      text: 'gato - cat, feline\nperro - dog, hound\n',
      file: 'v.txt',
      cards: [card(1, 'gato', 'cat, feline'), card(2, 'perro', 'dog, hound')],
    },
    {
      // T: `.CSV` upper-case is delimited, so the same line splits at the comma (B4)
      name: 'upper-case .CSV',
      text: 'gato - cat, feline\n',
      file: 'V.CSV',
      cards: [card(1, 'gato - cat', 'feline')],
    },
    {
      // T: no extension is delimited (B4)
      name: 'no extension',
      text: 'gato - cat, feline\n',
      file: 'words',
      cards: [card(1, 'gato - cat', 'feline')],
    },
    {
      // B4: `.tsv` is tab-delimited even when commas are present
      name: '.tsv ignores commas',
      text: 'a,b\tc\n',
      file: 'x.tsv',
      cards: [card(1, 'a,b', 'c')],
    },
    {
      // T: Quizlet-style tab export saved as .txt (B4, B8)
      name: 'Quizlet tab export as .txt',
      text: 'hola\thello\nadiós\tgoodbye: bye\n',
      file: 'quizlet.txt',
      cards: [card(1, 'hola', 'hello'), card(2, 'adiós', 'goodbye: bye')],
    },
    {
      // T: a comma CSV saved as .txt is delimited, quotes honoured (B4). 17.3: was named a Quizlet
      // export, but Quizlet quotes nothing.
      name: 'Comma CSV as .txt, quotes honoured',
      text: 'hola,hello\ngato,"cat, kitty"\n',
      file: 'words.txt',
      cards: [card(1, 'hola', 'hello'), card(2, 'gato', 'cat, kitty')],
    },
    {
      // T: .txt with each plain separator and a line with both ` - ` and `:`;
      // PP plain separators; B8 priority, blank/# lines ignored, "no separator"
      name: '.txt plain separators',
      text: 'uno\tone\ndos = two\n\n# comment\ntres - three\ncuatro: four\nhora - time: 3:00\nnada\n',
      file: 'p.txt',
      cards: [
        card(1, 'uno', 'one'),
        card(2, 'dos', 'two'),
        card(5, 'tres', 'three'),
        card(6, 'cuatro', 'four'),
        card(7, 'hora', 'time: 3:00'),
      ],
      skipped: [{ line: 8, reason: 'no separator' }],
    },
    {
      // T: a plain-text line starting with `"` (B8: no quote handling)
      name: 'plain-text line starting with a quote',
      text: '"hola" - hello\n',
      file: 'p.txt',
      cards: [card(1, '"hola"', 'hello')],
    },
    {
      // B8: plain text has no header, so a header-like first line is a card
      name: 'plain text has no header',
      text: 'front - back\nhola - hello\n',
      file: 'p.txt',
      cards: [card(1, 'front', 'back'), card(2, 'hola', 'hello')],
    },
  ])('$name', check);
});

describe('parseCards: Anki "Notes in Plain Text" exports', () => {
  it.each<Row>([
    {
      // T: Anki sample with #separator:tab, #html:true, #tags column:3, #guid column:1 (B7)
      name: 'Anki sample with html, tags and guid',
      text:
        '#separator:tab\n#html:true\n#guid column:1\n#tags column:3\n' +
        'g1\t<b>la</b> casa\tnoun spanish\tthe house<br>la casa<br/>grande\tsee <i>casa</i>\n' +
        'g2\tpan &amp; queso\t\tbread &amp; cheese\n' +
        'g3\t&quot;sí&quot;\t\ta<div>b</div>\tit&#39;s 2 &gt; 1\n',
      file: 'deck.txt',
      cards: [
        card(5, 'la casa', 'the house\nla casa\ngrande', {
          id: 'g1',
          tags: ['noun', 'spanish'],
          notes: 'see casa',
        }),
        card(6, 'pan & queso', 'bread & cheese', { id: 'g2' }),
        card(7, '"sí"', 'a\nb', { id: 'g3', notes: "it's 2 > 1" }),
      ],
    },
    {
      // T: an Anki file whose first note looks like a header is kept as a card (B6, B7)
      name: 'Anki first note that looks like a header',
      text: '#separator:comma\nfront,back\nhola,hello\n',
      file: 'deck.txt',
      cards: [card(2, 'front', 'back'), card(3, 'hola', 'hello')],
    },
    {
      // B7: #notetype and #deck columns are ignored; separator by name
      name: 'Anki notetype and deck columns ignored',
      text: '#separator:semicolon\n#notetype column:1\n#deck column:2\nBasic;Spanish;hola;hello\n',
      file: 'deck.txt',
      cards: [card(4, 'hola', 'hello')],
    },
    {
      // B4: `#separator:<char>`
      name: 'Anki separator given as a character',
      text: '#separator:|\nhola|hello\n',
      file: 'deck.txt',
      cards: [card(2, 'hola', 'hello')],
    },
    {
      // 19.2: an entity named like an Object property is an unknown name, left as written
      name: 'Anki entity named like an Object property',
      text: '#separator:tab\n#html:true\n&constructor; &toString;\thello\n',
      file: 'deck.txt',
      cards: [card(3, '&constructor; &toString;', 'hello')],
    },
  ])('$name', check);
});

describe('parseCards: duplicates', () => {
  it.each<Row>([
    {
      // T: duplicate fronts differing in case/spacing; PP "last row wins and … reports it";
      // B11: the later row replaces the earlier at its own position; front = winner's
      name: 'fronts differing in case and spacing',
      text: 'Hola,hello\ngato,cat\n hola ,hi there\n',
      file: 'd.csv',
      cards: [card(2, 'gato', 'cat'), card(3, 'hola', 'hi there')],
      duplicates: [{ front: 'hola', lines: [1, 3] }],
    },
    {
      // T: duplicate ids with different fronts (PP: `id` is the merge key; B11)
      name: 'ids with different fronts',
      text: 'id,front,back\n7,uno,one\n7,eins,one (de)\n',
      file: 'ids.csv',
      cards: [card(3, 'eins', 'one (de)', { id: '7' })],
      duplicates: [{ front: 'eins', lines: [2, 3] }],
    },
  ])('$name', check);
});

// T: a seeded loop of 500 random/truncated strings asserting no throw (B12)
describe('parseCards: never throws', () => {
  const mulberry32 = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const alphabet = ['"', ',', ';', '\t', '\n', '\r', '#', ' ', ':', '-', '=', 'a', 'b', 'é'];
  const seeds = ['#separator:tab\n#html:true\n#tags column:3\n', '﻿front;back\r\n"a', ''];
  const files = ['x.csv', 'x.tsv', 'x.txt', 'x', 'X.CSV'];

  it('survives 500 seeded random and truncated strings', () => {
    const random = mulberry32(20261212);
    const pick = <T>(items: T[]) => items[Math.floor(random() * items.length)];
    for (let i = 0; i < 500; i++) {
      const length = Math.floor(random() * 60);
      const body = Array.from({ length }, () => pick(alphabet)).join('');
      const text = (pick(seeds) + body).slice(0, Math.floor(random() * (length + 40)));
      const file = pick(files);
      expect(() => parseCards(text, file), JSON.stringify({ text, file })).not.toThrow();
    }
  });
});

// M5 PR 1 review: a pasted header's column order is followed, as for a .tsv file
describe('parsePaste with a header in another order', () => {
  it('reads the columns a Word⇥Example⇥Meaning header names', () => {
    const { cards } = parsePaste('Word\tExample\tMeaning\nperro\tel perro ladra\tdog');
    expect(
      cards.map(({ front, back, example, notes }) => ({ front, back, example, notes })),
    ).toEqual([{ front: 'perro', back: 'dog', example: 'el perro ladra', notes: undefined }]);
  });

  it('swaps a Translation⇥Word header', () => {
    expect(parsePaste('Translation\tWord\ndog\tperro').cards.map((c) => [c.front, c.back])).toEqual(
      [['perro', 'dog']],
    );
  });
});

// M5 PR 1 review: the long dashes come after ':' in files, so an old .txt keeps its fronts
it('keeps splitting a .txt line with a colon at the colon', () => {
  const { cards } = parseCards('word – meaning: x\n', 'old.txt');
  expect(cards.map((c) => [c.front, c.back])).toEqual([['word – meaning', 'x']]);
});

// 17.3 Gate 1 answer 5: a continued line joins with one space, whatever the line above ends in.
describe('parsePaste: the line above a continuation', () => {
  it('drops its trailing spaces, so the join is one space', () => {
    const { cards } = parsePaste('кот\tcat\nмост\tbridge,   \nover a river');
    expect(cards.map((c) => [c.front, c.back])).toEqual([
      ['кот', 'cat'],
      ['мост', 'bridge, over a river'],
    ]);
  });

  it('keeps its trailing tab, so the continuation joins the empty notes column', () => {
    const { cards } = parsePaste('кот\tcat\tsmall\nмост\tbridge\t\nover a river');
    expect(cards.map(({ back, notes }) => [back, notes])).toEqual([
      ['cat', 'small'],
      ['bridge', 'over a river'],
    ]);
  });
});
