import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { DEFAULT_DECK, deckSpelling, fileDeckName } from './deck';

// Acceptance, plan step 1 (deckSpelling, fileDeckName). m10 plan F6 "A name equal to an existing
// deck by deckKey takes the existing spelling. Long file names are cut to 40"; R3-6 "strips / \ :
// and control characters (then normalises, then cuts to 40) before falling back to My words".
// request.md Gate 0 Q2: "a new deck named after the file".
const card = (front: string, deck?: string) =>
  ({
    ...{ key: `front:${front}`, front, back: 'b', tags: [], archived: false, createdAt: 1 },
    ...(deck === undefined ? {} : { deck }),
  }) as StoredCard;

describe('deckSpelling (plan step 1)', () => {
  // plan: "the stored spelling of the deck `name` names (a card's deckOf with the same deckKey)"
  it("takes an existing deck's spelling", () => {
    expect(deckSpelling([card('hola', 'Spanish'), card('perro')], '  SPANISH ')).toBe('Spanish');
  });

  // plan: "else normaliseDeckName(name)"
  it('normalises a name no card has', () => {
    expect(deckSpelling([card('hola', 'Spanish')], '  French   verbs ')).toBe('French verbs');
  });
});

describe('fileDeckName (plan step 1)', () => {
  // plan Tests: "fileDeckName edges ("Spanish: A1.csv" → "Spanish A1", ".csv" → My words, 50-char
  // name cut to 40, "a.b.csv" → "a.b")"; step 1: "/ \ : and control characters replaced by spaces"
  it.each([
    ['Spanish: A1.csv', 'Spanish A1'],
    ['a.b.csv', 'a.b'],
    ['spanish.csv', 'spanish'],
    ['French/verbs\\past.tsv', 'French verbs past'],
    ['Greek\u0007words.txt', 'Greek words'],
    ['  Italian   food .csv', 'Italian food'],
    ['no extension', 'no extension'],
    [`${'a'.repeat(50)}.csv`, 'a'.repeat(40)],
  ])('names %j as %j', (fileName, name) => {
    expect(fileDeckName(fileName)).toBe(name);
  });

  // plan step 1: "cut to DECK_NAME_MAX code points (then trimmed)"
  it('cuts by code points and trims what the cut leaves', () => {
    expect(fileDeckName(`${'a'.repeat(39)} bcdef.csv`)).toBe('a'.repeat(39));
    expect(fileDeckName(`${'😀'.repeat(45)}.csv`)).toBe('😀'.repeat(40));
  });

  // plan step 1: "DEFAULT_DECK when that isn't a deck name (e.g. ".csv", "   .csv")"
  it.each(['.csv', '   .csv', '::.csv', ''])('falls back to My words for %j', (fileName) => {
    expect(fileDeckName(fileName)).toBe(DEFAULT_DECK);
  });
});
