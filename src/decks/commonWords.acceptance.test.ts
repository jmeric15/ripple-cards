import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { sameKey } from '../today/choice';
import { normaliseTyped } from '../today/typing';
import {
  COMMON_RUSSIAN,
  COMMON_WORDS_BATCH,
  commonWordsDeck,
  nextCommonWords,
} from './commonWords';

// Acceptance, M16 16.9 "Next 50 common Russian words", plan Step 1 (src/decks/commonWords.ts).
// plan.md = .git/pr-cycle/feat__common-words/plan.md. Sources:
// - milestone plan ripple-m13-16-plan.md:181-187 "A built-in list of 250 common Russian words
//   (dictionary forms) with English meanings …; "Best next step" for a deck whose fronts are mostly
//   Cyrillic (else the row isn't shown); adds the next 50 the phone doesn't have (by front …)".
// - plan.md:73-75 (D4 which deck), :90-97 (v1 Step 1), :161-167 (v2 D2 no stress marks, D3 "had"),
//   :182-196 (v2 data rules), :204 nextCommonWords(cards).
// Rows come from the real export, picked by index; never a copied word list. Fixture fronts hold a
// digit ("слово 1"), which no list front can (letters, spaces, hyphens), so they never match a row.
const word = (front: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key: `id:${front}|${extra.deck ?? ''}`, front, back: 'x', tags: [], archived: false },
  ...{ createdAt: 1, ...extra },
});
const fronts = COMMON_RUSSIAN.map(([front]) => front);
const dupes = (keys: string[]) => keys.filter((k, i) => keys.indexOf(k) !== i);

describe('COMMON_RUSSIAN: the data rules (plan v2 "Data rules")', () => {
  // milestone plan :182 "250 common Russian words"; plan.md:183 "250 rows"; :94 "COMMON_WORDS_BATCH = 50"
  // (milestone plan :184 "the next 50").
  it('holds 250 rows, and a batch is 50', () => {
    expect(COMMON_RUSSIAN).toHaveLength(250);
    expect(COMMON_WORDS_BATCH).toBe(50);
  });

  // plan.md:193 "unique fronts by `normaliseTyped`" (D3 :165, so no two rows are one word had).
  it('has no two fronts alike once normalised as D3 compares them', () => {
    expect(dupes(fronts.map((f) => normaliseTyped(f)))).toEqual([]);
  });

  // plan.md:189-193 "Unique backs (`sameKey`), so multiple choice never offers two answers that read
  // the same".
  it('has no two backs alike', () => {
    expect(dupes(COMMON_RUSSIAN.map(([, back]) => sameKey(back)))).toEqual([]);
  });

  // plan.md:194 "fronts only Cyrillic letters, spaces and hyphens, no combining marks"; :161 (v2 D2)
  // no stress marks; milestone plan :182 Russian words. A mark, even one NFC folds into a letter
  // (е + U+0300 = ѐ), falls outside the Russian alphabet.
  it('writes each front in Russian letters, spaces and hyphens only', () => {
    expect(fronts.filter((f) => !/^[А-Яа-яЁё -]+$/u.test(f) || f.trim() === '')).toEqual([]);
  });

  // plan.md:195-196 "backs with no Cyrillic letter, no comma/slash/brackets, no leading "the/a/an/to
  // " (as starterDecks.acceptance), none empty"; milestone plan :182 "English meanings".
  it('gives each an English back: no Cyrillic, comma, slash or bracket, article or leading "to"', () => {
    const bad = COMMON_RUSSIAN.filter(
      ([, b]) =>
        b.trim() === '' ||
        /\p{Script=Cyrillic}/u.test(b) ||
        /[,/()[\]]/.test(b) ||
        /^(the|a|an|to)\s/i.test(b.trim()),
    );
    expect(bad).toEqual([]);
  });

  // plan.md:185-186 "Left out: particles … (же, бы, ли, ни, ну, вот, ведь, то), prepositions with no
  // one main meaning (по, к, у, от, за)".
  it('leaves out the particles and prepositions the plan names', () => {
    const named = ['же', 'бы', 'ли', 'ни', 'ну', 'вот', 'ведь', 'то', 'по', 'к', 'у', 'от', 'за'];
    const listed = new Set(fronts.map((f) => normaliseTyped(f)));
    expect(named.filter((w) => listed.has(w))).toEqual([]);
  });

  // plan.md:167 "(the list has only "всё")"; milestone plan :187 "ё kept as written".
  it('writes всё with its ё, and has no все', () => {
    expect(fronts).toContain('всё');
    expect(fronts).not.toContain('все');
  });
});

describe('nextCommonWords: the next rows no stored front matches (D3, D6)', () => {
  const allBut = (i: number) => fronts.filter((_, j) => j !== i).map((f) => word(f));

  // milestone plan :184 "the next 50 the phone doesn't have"; plan.md:95 "the first 50 rows"; v1 D5
  // :77 "in list order"; fronts not on the list hide nothing.
  it('gives the first 50 rows, in list order, when no front is on the list', () => {
    expect(nextCommonWords([])).toEqual(COMMON_RUSSIAN.slice(0, 50));
    expect(nextCommonWords([word('слово 1'), word('palabra 1')])).toEqual(
      COMMON_RUSSIAN.slice(0, 50),
    );
  });

  // plan.md:95 "the first 50 rows no stored card … has": had rows are skipped, the order kept.
  it('skips had rows and keeps list order', () => {
    const had = fronts.filter((_, i) => i % 2 === 0).map((f) => word(f));
    expect(nextCommonWords(had)).toEqual(COMMON_RUSSIAN.filter((_, i) => i % 2 === 1).slice(0, 50));
  });

  // plan.md:165-166 (v2 D3) "as any stored card's front, any deck, archived included".
  it.each<[string, Partial<StoredCard>]>([
    ['in another deck', { deck: 'Spanish' }],
    ['archived', { archived: true }],
  ])('counts a front %s as had', (_, extra) => {
    const expected = COMMON_RUSSIAN.filter((__, i) => i !== 3).slice(0, 50);
    expect(nextCommonWords([word(fronts[3], extra)])).toEqual(expected);
  });

  // plan.md:165 (v2 D3) "`normaliseTyped(front)` (case, punctuation, spacing, every combining mark
  // U+0300–U+036F stripped, ё→е …)". Every row is had, one through its variant: nothing is left.
  const yo = fronts.indexOf('всё'); // plan.md:167
  const vowel = fronts.findIndex((f) => /[аеиоуыэюя]/u.test(f));
  const mark = (f: string, m: string) => f.replace(/[аеиоуыэюя]/u, (v) => v + m);
  it.each<[string, number, (f: string) => string]>([
    ['ё written as е', yo, (f) => f.replace(/ё/g, 'е')],
    ['a stress mark (U+0301)', vowel, (f) => mark(f, '́')],
    ['a grave mark (U+0300)', vowel, (f) => mark(f, '̀')],
    ['capitals', 0, (f) => f.toUpperCase()],
    ['extra spacing', 1, (f) => `  ${f.replace(/ /g, '   ')} `],
  ])('counts a front with %s as had', (_, i, vary) => {
    const variant = vary(fronts[i]);
    expect(variant).not.toBe(fronts[i]);
    expect(nextCommonWords([...allBut(i), word(variant)])).toEqual([]);
  });

  // plan.md:179 (v2 D6) "N = min(50, left)"; :84 "0 left → no row" (nothing to give).
  it.each([
    [210, 40],
    [249, 1],
    [250, 0],
  ])('gives what is left once %i rows are had (%i)', (had, left) => {
    const rows = nextCommonWords(fronts.slice(0, had).map((f) => word(f)));
    expect(rows).toEqual(COMMON_RUSSIAN.slice(had));
    expect(rows).toHaveLength(left);
  });
});

describe('commonWordsDeck: the open deck the words go into (D4)', () => {
  /** Per deck, how many active Cyrillic (`ru`) and Latin (`es`) words, and archived ones (`…Gone`). */
  type Spec = Record<string, Partial<Record<'ru' | 'es' | 'ruGone' | 'esGone', number>>>;
  const cardsOf = (spec: Spec) =>
    Object.entries(spec).flatMap(([deck, counts]) =>
      Object.entries(counts).flatMap(([kind, n]) =>
        Array.from({ length: n }, (_, i) =>
          word(
            `${kind.startsWith('ru') ? 'слово' : 'palabra'} ${kind.endsWith('Gone') ? 100 + i : i}`,
            {
              ...(deck === 'My words' ? {} : { deck }),
              archived: kind.endsWith('Gone'),
            },
          ),
        ),
      ),
    );

  // plan.md:73-75 (D4) "the open decks (`openDecks(cards, paused)`) whose active forward words are
  // mostly Cyrillic (more than half have a Cyrillic letter in the front); of several, the one with
  // the most active words; a tie → Decks order. None → no row"; milestone plan :183 "else the row
  // isn't shown". Decks order: My words first, then by name (compareDecks).
  it.each<[string, Spec, string[], string | undefined]>([
    ['no words', {}, [], undefined],
    ['only a Latin deck', { Spanish: { es: 3 } }, [], undefined],
    [
      'the only Cyrillic deck paused',
      { Russian: { ru: 3 }, Spanish: { es: 2 } },
      ['Russian'],
      undefined,
    ],
    [
      'the only Cyrillic deck archived',
      { Russian: { ruGone: 3 }, Spanish: { es: 2 } },
      [],
      undefined,
    ],
    ['exactly half Cyrillic', { Mixed: { ru: 2, es: 2 } }, [], undefined],
    ['more than half Cyrillic', { Mixed: { ru: 3, es: 2 } }, [], 'Mixed'],
    ['archived Latin out of the share', { Mixed: { ru: 2, esGone: 3 } }, [], 'Mixed'],
    ['archived Cyrillic out of the share', { Mixed: { ru: 1, es: 2, ruGone: 5 } }, [], undefined],
    ['a bigger Latin deck beside it', { Spanish: { es: 9 }, Russian: { ru: 2 } }, [], 'Russian'],
    ['several: the most active words', { Alpha: { ru: 2 }, Beta: { ru: 3 } }, [], 'Beta'],
    ['archived out of the size', { Alpha: { ru: 2, ruGone: 3 }, Beta: { ru: 3 } }, [], 'Beta'],
    ['a bigger paused deck beside it', { Old: { ru: 5 }, Russian: { ru: 2 } }, ['Old'], 'Russian'],
    ['a tie: Decks order', { Beta: { ru: 2 }, Alpha: { ru: 2 } }, [], 'Alpha'],
    [
      'a tie with My words: it comes first',
      { Alpha: { ru: 2 }, 'My words': { ru: 2 } },
      [],
      'My words',
    ],
  ])('with %s', (_, spec, paused, deck) => {
    expect(commonWordsDeck(cardsOf(spec), paused)).toBe(deck);
  });
});
