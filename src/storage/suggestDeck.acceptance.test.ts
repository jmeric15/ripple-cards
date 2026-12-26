import { describe, expect, it } from 'vitest';
import type { ParsedCard } from '../cards/parseCards';
import { fileDeckName } from '../decks/deck';
import type { StoredCard } from './db';
import { suggestDeck } from './merge';

// Acceptance, plan step 3 (suggestDeck). request.md Gate 0 Q2: "a new deck named after the file
// … Re-importing the same file picks its deck again"; m10 plan F3 "suggest an existing deck only
// when at least half the file's rows match cards in that one deck; else the file name.
// French-vs-Spanish test"; D2 "Ties: fixed order (default deck first, then name)".
const row = (front: string): ParsedCard => ({ front, back: 'b', tags: [], line: 1 });
const card = (front: string, deck?: string, id?: string) =>
  ({
    ...{ key: id ? `id:${id}` : `front:${front}`, front, back: 'b', tags: [], archived: false },
    ...{ createdAt: 1, ...(deck === undefined ? {} : { deck }), ...(id ? { id } : {}) },
  }) as StoredCard;
const CARDS = [
  card('chat', 'French'),
  card('chien', 'French'),
  card('hola', 'Spanish'),
  card('adiós', 'Spanish'),
  card('perro'),
  card('gato'),
];
const rows = (...fronts: string[]) => fronts.map(row);

describe('suggestDeck (plan step 3)', () => {
  // plan Tests: "F3 French-vs-Spanish suggestion"
  it('suggests the deck holding at least half the rows', () => {
    expect(suggestDeck(CARDS, rows('hola', 'adiós', 'nuevo'), fileDeckName('spanish 2.csv'))).toBe(
      'Spanish',
    );
  });

  it("suggests the file's name when one French match sits among new Spanish words", () => {
    expect(
      suggestDeck(CARDS, rows('chat', 'uno', 'dos', 'tres'), fileDeckName('Spanish verbs.csv')),
    ).toBe('Spanish verbs');
  });

  // plan Tests: "half threshold edges (exactly half → deck)"
  it.each([
    [['hola', 'nuevo'], 'Spanish'],
    [['hola', 'adiós', 'uno', 'dos'], 'Spanish'],
    [['hola', 'uno', 'dos'], 'words'],
    [['hola', 'adiós', 'uno', 'dos', 'tres'], 'words'],
  ])('rows %j suggest %j', (fronts, deck) => {
    expect(suggestDeck(CARDS, rows(...fronts), fileDeckName('words.csv'))).toBe(deck);
  });

  // plan step 3: "ties: My words first, then by name"
  it.each([
    [['perro', 'hola'], 'My words'],
    [['chat', 'hola'], 'French'],
  ])('breaks a tie between %j as %j', (fronts, deck) => {
    expect(suggestDeck(CARDS, rows(...fronts), fileDeckName('words.csv'))).toBe(deck);
  });

  // plan step 3: "beside matchRows which it reuses" (the front fallback counts)
  it('counts an app-made card matched by front', () => {
    const cards = [card('uno', 'Numbers', 'app-1'), card('dos', 'Numbers', 'app-2')];
    expect(suggestDeck(cards, rows('uno', 'dos', 'tres'), fileDeckName('x.csv'))).toBe('Numbers');
  });

  // plan step 3: "else fileDeckName(fileName)"
  it('falls back to My words for a file with no usable name', () => {
    expect(suggestDeck([], rows('uno'), fileDeckName('.csv'))).toBe('My words');
    expect(suggestDeck([], rows('uno'), fileDeckName('Spanish: A1.csv'))).toBe('Spanish A1');
  });
});
