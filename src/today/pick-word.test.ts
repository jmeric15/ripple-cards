import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { frontGroups, pickWordFor, pickWordPool, suitsPickWord } from './choice';

// M13 13.6a plan step 1. Milestone plan 13.6a: "The example with a blank and 4 words: the word and
// 3 other fronts of its deck sharing no answer with it (seeded like questionFor)". Design table:
// "Pick the word that fits (example with a blank, 4 words from the same deck; only when the example
// holds the word, as Fill the gap's rule)".
const word = (front: string, back: string, deck = 'Spanish', example?: string): StoredCard => ({
  ...{ key: `${deck}:${front}`, front, back, deck, ...(example ? { example } : {}) },
  ...{ tags: [], archived: false, createdAt: 1 },
});
const PERRO = word('perro', 'dog', 'Spanish', 'Veo un perro grande.');
const SPANISH = [PERRO, word('gato', 'cat'), word('casa', 'house'), word('mesa', 'table')];
const poolOf = (card: StoredCard, cards: StoredCard[]) => pickWordPool(card, frontGroups(cards));
const SEEDS = Array.from({ length: 20 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}|k`);

describe('pickWordPool: the wrong options', () => {
  it("is the deck's other words, never a meaning", () => {
    const cards = [...SPANISH, word('libro', 'book')];
    expect(poolOf(PERRO, cards).sort()).toEqual(['casa', 'gato', 'libro', 'mesa']);
  });

  // A deck named as another's prefix ("Russian" and "Russian 2") keeps its words to itself.
  it("never takes another deck's words, even one whose name starts the same", () => {
    const sobaka = word('собака', 'dog', 'Russian', 'Моя собака большая.');
    const cards = [
      ...[sobaka, word('кот', 'cat', 'Russian'), word('дом', 'house', 'Russian')],
      ...[word('стол', 'table', 'Russian 2'), word('книга', 'book', 'Russian 2')],
      ...SPANISH,
    ];
    expect(poolOf(sobaka, cards).sort()).toEqual(['дом', 'кот']);
  });

  // "sharing no answer with it": a word meaning the same would fit the blank too.
  it.each([
    ['the same meaning', word('can', 'dog')],
    ['the same meaning in another case', word('chucho', 'Dog')],
    ['a meaning sharing an alternative', word('can', 'hound / dog')],
  ])('leaves out a word with %s', (_, synonym) => {
    expect(poolOf(PERRO, [...SPANISH, synonym])).not.toContain(synonym.front);
  });

  // Typing compares answers with case, accents and brackets free: these are the word itself.
  it.each([
    ['in brackets', '(el) perro'],
    ['in another case', 'Perro'],
    ['with an accent', 'perró'],
  ])('leaves out the word written %s', (_, same) => {
    expect(poolOf(PERRO, [...SPANISH, word(same, 'something else')])).not.toContain(same);
  });

  // gapOf never blanks a word with alternatives or brackets, so such an option is never right.
  it.each([
    ['alternatives', 'кошка / кот'],
    ['a comma list', 'привет, здравствуй'],
    ['brackets', '(мой) дом'],
  ])('leaves out a word with %s, which could never be the answer', (_, shaped) => {
    expect(poolOf(PERRO, [...SPANISH, word(shaped, 'other')])).not.toContain(shaped);
  });

  // 13.6a review: an option shaped unlike the blanked word, or already in the sentence, is ruled out
  // without knowing the language.
  it.each([
    ['a phrase', '¿Cómo estás?'],
    ['two words', 'la casa'],
    ['sentence punctuation', '¡Hola!'],
    ['a capital, when the word has none', 'Madrid'],
    ['punctuation alone', '…'],
  ])('leaves out a word shaped unlike it: %s', (_, shaped) => {
    expect(poolOf(PERRO, [...SPANISH, word(shaped, `meaning of ${shaped}`)])).not.toContain(shaped);
  });

  it('keeps words shaped as a capitalised word, for a capitalised word', () => {
    const hola = word('Hola', 'hello', 'Spanish', 'Hola, ¿qué tal?');
    expect(poolOf(hola, [hola, ...SPANISH, word('Adiós', 'goodbye')])).toEqual(['Adiós']);
  });

  it('leaves out a word already in the sentence', () => {
    const perro = word('perro', 'dog', 'Spanish', 'El gato y el perro juegan.');
    expect(poolOf(perro, [perro, ...SPANISH.slice(1)]).sort()).toEqual(['casa', 'mesa']);
  });

  // 13.6a review round 2: a word starting the sentence is capitalised there.
  it('leaves out a word in the sentence with a capital, as it starts it', () => {
    const sobaka = word('собака', 'dog', 'Russian', 'Кошка и собака дружат.');
    const russian = ['кошка', 'дом', 'стол', 'книга'].map((w, i) => word(w, `m${i}`, 'Russian'));
    expect(poolOf(sobaka, [sobaka, ...russian]).sort()).toEqual(['дом', 'книга', 'стол']);
  });

  it('reads a capital after leading punctuation ("¿Qué?" is capitalised)', () => {
    const como = word('¿Cómo?', 'how', 'Spanish', 'Dijo ¿Cómo? y se fue.');
    const asks = [word('¿Qué?', 'what'), word('¿dónde?', 'where'), word('¿Quién?', 'who')];
    expect(poolOf(como, [como, ...asks]).sort()).toEqual(['¿Qué?', '¿Quién?'].sort());
  });

  it('never offers two options of punctuation alone, even for a word with punctuation', () => {
    const que = word('¿qué?', 'what', 'Spanish', 'Dijo ¿qué? y se fue.');
    const dots = [word('…', 'and so on'), word('…', 'ellipsis')];
    expect(poolOf(que, [que, ...dots, word('¿dónde?', 'where')])).toEqual(['¿dónde?']);
  });

  it('offers a word once, however many meanings or spellings it has', () => {
    const cards = [...SPANISH, word('banco', 'bank'), word('banco', 'bench'), word('bancó', 'pew')];
    expect(poolOf(PERRO, cards).filter((w) => w.startsWith('banc'))).toEqual(['banco']);
  });
});

describe('pickWordFor: the question', () => {
  it('blanks the word in its example and offers it among three other words of the deck', () => {
    const question = pickWordFor(PERRO, poolOf(PERRO, SPANISH), SEEDS[0], false)!;
    expect(question.gap).toEqual(['Veo un ', ' grande.']);
    expect([...question.options].sort()).toEqual(['casa', 'gato', 'mesa', 'perro']);
    expect(question.options[question.answer]).toBe('perro');
  });

  it('needs three other words: a deck of 4 words deals, one of 3 does not', () => {
    expect(pickWordFor(PERRO, ['gato', 'casa', 'mesa'], SEEDS[0], false)).toBeDefined();
    expect(pickWordFor(PERRO, ['gato', 'casa'], SEEDS[0], false)).toBeUndefined();
  });

  it.each([
    ['no example', word('perro', 'dog')],
    ['an example without the word', word('perro', 'dog', 'Spanish', 'Veo un gato.')],
    ['a word with alternatives', word('perro / can', 'dog', 'Spanish', 'Veo un perro / can.')],
  ])('deals nothing for a card with %s', (_, card) => {
    expect(pickWordFor(card, ['gato', 'casa', 'mesa'], SEEDS[0], false)).toBeUndefined();
  });

  it('is the same for a seed and varies the words and their order across seeds', () => {
    const pool = ['gato', 'casa', 'mesa', 'libro', 'mano', 'agua'];
    expect(pickWordFor(PERRO, pool, SEEDS[3], false)).toEqual(
      pickWordFor(PERRO, pool, SEEDS[3], false),
    );
    const questions = SEEDS.map((seed) => pickWordFor(PERRO, pool, seed, false)!);
    expect(new Set(questions.map((q) => [...q.options].sort().join('|'))).size).toBeGreaterThan(1);
    expect(new Set(questions.map((q) => q.answer)).size).toBeGreaterThan(1);
  });

  it('re-asks with the same words, reordered for some seed', () => {
    const pool = ['gato', 'casa', 'mesa', 'libro', 'mano', 'agua'];
    const pairs = SEEDS.map((seed) => [
      pickWordFor(PERRO, pool, seed, false)!.options,
      pickWordFor(PERRO, pool, seed, true)!.options,
    ]);
    for (const [first, again] of pairs) expect([...again].sort()).toEqual([...first].sort());
    expect(pairs.some(([first, again]) => first.join() !== again.join())).toBe(true);
  });
});

// M13 13.6b: staging asks suitsPickWord (which stops at the third word); Round deals pickWordFor.
// They must agree, or a card would sit in Pick the word's stage and be asked something else.
describe('suitsPickWord', () => {
  it('agrees with pickWordFor for every card of a mixed deck', () => {
    const cards = [
      ...SPANISH,
      word('libro', 'book', 'Spanish', 'Leo un libro.'),
      word('gato', 'cat', 'Spanish', 'Sin la palabra.'),
      word('Madrid', 'Madrid', 'Spanish', 'Vivo en Madrid.'),
      word('sol', 'sun', 'Small', 'El sol sale.'),
      word('mar', 'sea', 'Small'),
      word('собака', 'dog', 'Russian', 'Моя собака большая.'),
    ];
    const fronts = frontGroups(cards);
    const suits = cards.map((card) => suitsPickWord(card, fronts));
    const deals = cards.map(
      (card) => pickWordFor(card, pickWordPool(card, fronts), SEEDS[0], false) !== undefined,
    );
    expect(suits).toEqual(deals);
    expect(suits.filter(Boolean).length).toBeGreaterThan(0);
    expect(suits.filter((s) => !s).length).toBeGreaterThan(0);
  });
});
