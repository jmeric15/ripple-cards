import { describe, expect, it } from 'vitest';
import { cardKey } from '../cards/cardKey';
import { parseCards } from '../cards/parseCards';
import type { StoredCard } from '../storage/db';
import { suggestDeck } from '../storage/merge';
import { fileDeckName } from './deck';
import { deckCsv } from './deckCsv';

// Acceptance, plan step 2 (deckCsv). request.md:13 "Export or share a deck as a CSV the importer
// reads"; request.md:56-60 "`<deck>.csv` ... tags joined by `;`; archived cards left out; RFC 4180
// quoting ... Round-trip test: export → parseCards → same rows; importing it suggests the same deck
// name"; request.md:55, 62-63 "#1", quotes, commas, newlines, tags with ; |; request.md:64-66 N7
// header `id,front,back,example,notes,tags`, ; and | inside a tag become a space; request.md:69
// the `#aB3x` scenario.
const card = (front: string, extra: Partial<StoredCard> = {}): StoredCard => {
  const base = { front, back: `${front}-back`, tags: [], archived: false, createdAt: 1, ...extra };
  return { key: cardKey(base), ...base };
};
const fields = ({ id, front, back, example, notes, tags }: Partial<StoredCard>) => ({
  ...{ id, front, back, example, notes, tags },
});
const byFront = <T extends { front?: string }>(list: T[]) =>
  [...list].sort((a, b) => String(a.front).localeCompare(String(b.front)));
const parsed = async (file: File) => parseCards(await file.text(), file.name);

const SPANISH = [
  card('#1', { deck: 'Spanish', back: 'number one' }), // request.md:55 "#1" front, no id
  card('uno', { deck: 'Spanish', id: '#aB3x' }), // request.md:69 the #aB3x id
  card('decir', { deck: 'Spanish', back: 'to say "hi"', example: 'Digo "hola", ¿vale?' }),
  card('casa', { deck: 'Spanish', back: 'house, home', notes: 'line one\nline two' }),
  card('perro', { deck: 'Spanish', id: 'app-1234', tags: ['animals', 'a1'] }),
];
const OTHERS = [
  card('gato', { deck: 'Spanish', archived: true }),
  card('chat', { deck: 'French' }),
  card('mine'),
];

describe('deckCsv (plan step 2)', () => {
  // request.md:56 "`<deck>.csv`"
  it('names the file after the deck', () => {
    expect(deckCsv([...SPANISH, ...OTHERS], 'Spanish').name).toBe('Spanish.csv');
  });

  // request.md:64-65 N7 "the header puts `id` first (`id,front,back,example,notes,tags`)"
  it('starts with the header id,front,back,example,notes,tags', async () => {
    const text = (await deckCsv(SPANISH, 'Spanish').text()).replace(/^\uFEFF/, '');
    expect(text.split(/\r?\n/)[0]).toBe('id,front,back,example,notes,tags');
  });

  // request.md:59 "export → parseCards → same rows"; :55 "#1", quotes, commas, newlines; :69 #aB3x
  it('round-trips through parseCards to the same rows', async () => {
    const result = await parsed(deckCsv([...SPANISH, ...OTHERS], 'Spanish'));
    expect(result.skipped).toEqual([]);
    expect(result.duplicates).toEqual([]);
    expect(byFront(result.cards.map(fields))).toEqual(byFront(SPANISH.map(fields)));
  });

  // request.md:56 "archived cards left out"; request.md:13 one deck, so other decks' cards too
  it('leaves out archived cards and other decks', async () => {
    const fronts = (await parsed(deckCsv([...SPANISH, ...OTHERS], 'Spanish'))).cards.map(
      (c) => c.front,
    );
    expect(fronts).not.toContain('gato');
    expect(fronts).not.toContain('chat');
    expect(fronts).not.toContain('mine');
  });

  // request.md:13 any deck, the default "My words" included (request.md:31 existing cards' deck)
  it('exports the default deck', async () => {
    const file = deckCsv([...SPANISH, ...OTHERS], 'My words');
    expect(file.name).toBe('My words.csv');
    expect((await parsed(file)).cards.map((c) => c.front)).toEqual(['mine']);
  });

  // request.md:56 "tags joined by `;`"; request.md:64 N7 "; and | inside a tag with a space"
  it('joins tags with ; after turning ; and | inside a tag into spaces', async () => {
    const tagged = [card('rojo', { deck: 'Colours', tags: ['a;b', 'c|d', 'plain'] })];
    const file = deckCsv(tagged, 'Colours');
    expect(await file.text()).toMatch(/,"?a b;c d;plain"?(\r?\n|$)/);
    expect((await parsed(file)).cards[0].tags).toEqual(['a b', 'c d', 'plain']);
  });

  // request.md:63 tags containing ; in the round trip: every row holding a ; (tags) and a tab
  // (notes) still reads as comma-separated
  it('round-trips when every row holds a ; and a tab', async () => {
    const cards = ['uno', 'dos', 'tres'].map((front) =>
      card(front, { deck: 'Spanish', tags: ['x', 'y'], notes: 'a\tb' }),
    );
    const result = await parsed(deckCsv(cards, 'Spanish'));
    expect(byFront(result.cards.map(fields))).toEqual(byFront(cards.map(fields)));
  });
});

describe('importing an exported deck suggests the same deck (plan step 2)', () => {
  // request.md:59-60 "importing it suggests the same deck name"
  it('on the same phone', async () => {
    const all = [...SPANISH, ...OTHERS];
    const file = deckCsv(all, 'Spanish');
    expect(suggestDeck(all, (await parsed(file)).cards, fileDeckName(file.name))).toBe('Spanish');
  });

  it('on a phone without the deck', async () => {
    const file = deckCsv(SPANISH, 'Spanish');
    expect(suggestDeck([card('mine')], (await parsed(file)).cards, fileDeckName(file.name))).toBe(
      'Spanish',
    );
  });
});
