import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { deckToSend } from './CardForm';

const card = (deck?: string) =>
  ({
    key: 'k',
    front: 'f',
    back: 'b',
    tags: [],
    archived: false,
    createdAt: 1,
    deck,
  }) as StoredCard;

describe('deckToSend', () => {
  it('sends a new word’s deck, My words included', () => {
    expect(deckToSend(undefined, 'My words')).toBe('My words');
    expect(deckToSend(undefined, 'Spanish')).toBe('Spanish');
  });

  it('sends nothing when an edit leaves the deck as it was, ignoring case and spacing', () => {
    expect(deckToSend(card('Spanish'), ' spanish ')).toBeUndefined();
    expect(deckToSend(card(), 'My words')).toBeUndefined();
  });

  it('sends the new deck when an edit changes it', () => {
    expect(deckToSend(card('Spanish'), 'French')).toBe('French');
    expect(deckToSend(card('Spanish'), 'My words')).toBe('My words');
  });
});
