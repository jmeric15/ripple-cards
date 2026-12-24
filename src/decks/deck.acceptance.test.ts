import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import {
  DECK_NAME_MAX,
  DEFAULT_DECK,
  deckKey,
  deckOf,
  isDeckName,
  normaliseDeckName,
  storedDeck,
} from './deck';

// Acceptance, plan step 1 (src/decks/deck.ts), plan.md:6–14; m10 plan F6 ("NFC, trim, collapse
// whitespace; valid = 1–40 characters, none of / \ : or control characters. Comparisons by
// deckKey (normalised, lowercased). … a name equal to it by deckKey is stored as absent").
// request.md:31 "existing cards go into "My words"".
const FORTY = 'a'.repeat(40);
const NFC = 'Español'; // ñ as one code point
const NFD = 'Español'; // n + combining tilde
const card = (deck?: string) =>
  ({
    key: 'front:hola',
    front: 'hola',
    back: 'hello',
    tags: [],
    archived: false,
    createdAt: 1,
    ...(deck === undefined ? {} : { deck }),
  }) as StoredCard;

describe('deck constants (plan.md:7)', () => {
  it('the default deck is My words and names run to 40 characters', () => {
    expect(DEFAULT_DECK).toBe('My words');
    expect(DECK_NAME_MAX).toBe(40);
  });
});

describe('normaliseDeckName (plan.md:8)', () => {
  it.each([
    ['  Spanish  ', 'Spanish'],
    ['Spanish \t  \n Verbs', 'Spanish Verbs'],
    [NFD, NFC],
    ['   ', ''],
  ])('%j → %j', (raw, expected) => {
    expect(normaliseDeckName(raw)).toBe(expected);
  });
});

describe('deckKey (plan.md:9)', () => {
  it('lowercases the normalised name', () => {
    expect(deckKey('  Spanish   Verbs ')).toBe('spanish verbs');
  });

  it('NFD and NFC spellings, and any case, compare equal', () => {
    expect(deckKey(NFD)).toBe(deckKey(NFC));
    expect(deckKey(NFD.toUpperCase())).toBe(deckKey(NFC));
    expect(deckKey('MY WORDS')).toBe(deckKey('My words'));
  });
});

describe('isDeckName (plan.md:10)', () => {
  it.each([
    ['one character', 'a'],
    ['40 characters', FORTY],
    ['40 characters once trimmed', `  ${FORTY} `],
    ['spaces inside', 'Spanish Verbs'],
    ['accents in NFD', NFD],
    ['the default deck', 'My words'],
  ])('accepts %s', (_, raw) => {
    expect(isDeckName(raw)).toBe(true);
  });

  it.each([
    ['41 characters', `${FORTY}a`],
    ['blank', ''],
    ['whitespace only', ' \t '],
    ['a slash', 'Spanish/Verbs'],
    ['a backslash', 'Spanish\\Verbs'],
    ['a colon', 'Spanish: verbs'],
    ['a control character', 'Span\u0007ish'],
  ])('refuses %s', (_, raw) => {
    expect(isDeckName(raw)).toBe(false);
  });
});

describe('deckOf (plan.md:11)', () => {
  it('reads the stored deck, and a card without one is in My words', () => {
    expect(deckOf(card('Spanish'))).toBe('Spanish');
    expect(deckOf(card())).toBe('My words');
  });
});

describe('storedDeck (plan.md:12–13)', () => {
  it.each(['My words', 'MY WORDS', '  my   words '])('%j is stored as absent', (name) => {
    expect(storedDeck(name)).toBeUndefined();
  });

  it.each([
    [' Spanish ', 'Spanish'],
    ['Spanish  Verbs', 'Spanish Verbs'],
    [NFD, NFC],
  ])('%j is stored as %j', (name, expected) => {
    expect(storedDeck(name)).toBe(expected);
  });
});
