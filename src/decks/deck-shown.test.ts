import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { deckShown, progressDecks } from './DeckChips';

const card = (key: string, deck?: string, archived = false): StoredCard => ({
  ...{ key, front: key, back: `back ${key}`, tags: [], archived, createdAt: 1 },
  ...(deck === undefined ? {} : { deck }),
});
const keys = (cards: StoredCard[]) => cards.map((c) => c.key);

describe('progressDecks', () => {
  it('leaves out a deck whose cards are all archived, and lists My words first', () => {
    const cards = [card('z', 'Zulu'), card('m'), card('o', 'Old', true)];
    expect(progressDecks(cards)).toEqual(['My words', 'Zulu']);
  });
});

describe('deckShown', () => {
  const cards = [card('s', 'Spanish'), card('f', 'French')];

  it('falls back to All when the chosen deck has gone (renamed or emptied)', () => {
    const shown = deckShown(cards, 'Español');
    expect(shown.chosen).toBeUndefined();
    expect(keys(shown.shown)).toEqual(['s', 'f']);
  });

  it('falls back to All when the chosen deck has only archived cards left', () => {
    const shown = deckShown([...cards, card('o', 'Old', true)], 'Old');
    expect(shown.chosen).toBeUndefined();
    expect(keys(shown.shown)).toEqual(['s', 'f', 'o']);
  });

  it('matches the chosen deck ignoring case and gives its stored spelling', () => {
    const shown = deckShown(cards, 'spanish');
    expect(shown.chosen).toBe('Spanish');
    expect(keys(shown.shown)).toEqual(['s']);
  });

  it('shows the default deck’s words when My words is chosen', () => {
    const shown = deckShown([...cards, card('m')], 'My words');
    expect(shown.chosen).toBe('My words');
    expect(keys(shown.shown)).toEqual(['m']);
  });
});
