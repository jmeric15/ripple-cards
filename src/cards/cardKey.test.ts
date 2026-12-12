import { describe, expect, it } from 'vitest';
import { cardKey } from './cardKey';

// Sources: project-plan "Merge on re-import" (key = id if present, otherwise front after NFC,
// trim, case folding and whitespace collapsing); plan.md Step 1 (the `id:` / `front:` prefixes).
describe('cardKey', () => {
  it.each([
    // plan Step 1 test: "  Hola  Mundo " and "hola mundo" give the same key
    {
      name: 'trims, folds case, collapses spaces',
      card: { front: '  Hola  Mundo ' },
      key: 'front:hola mundo',
    },
    { name: 'plain lower-case front', card: { front: 'hola mundo' }, key: 'front:hola mundo' },
    // project-plan: "whitespace collapsing" (any whitespace run, not only spaces)
    {
      name: 'collapses tabs and newlines',
      card: { front: 'buenos\t\n días' },
      key: 'front:buenos días',
    },
    // plan Step 1 test: composed vs decomposed "é" give the same key (NFC)
    { name: 'composed é', card: { front: 'Café' }, key: 'front:café' },
    { name: 'decomposed é', card: { front: 'Café' }, key: 'front:café' },
    // plan Step 1 test: an id wins over the front; `id:<id trimmed>`
    { name: 'id wins over front', card: { id: ' a1 ', front: 'Hola' }, key: 'id:a1' },
    // plan Step 1 test: empty/whitespace id falls back to the front
    { name: 'empty id falls back', card: { id: '', front: 'Hola' }, key: 'front:hola' },
    { name: 'whitespace id falls back', card: { id: '   ', front: 'Hola' }, key: 'front:hola' },
  ])('$name', ({ card, key }) => {
    expect(cardKey(card)).toBe(key);
  });

  // plan Step 1: "The prefixes keep an `id` from colliding with a front of the same text."
  it('keeps an id apart from a front with the same text', () => {
    expect(cardKey({ id: 'hola', front: 'x' })).not.toBe(cardKey({ front: 'hola' }));
  });
});
