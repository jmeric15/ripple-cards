import { describe, expect, it } from 'vitest';
import { cardKey } from '../cards/cardKey';
import type { ParsedCard } from '../cards/parseCards';
import type { StoredCard } from './db';
import { mergeAdd } from './merge';

const stored = (front: string, deck?: string): StoredCard => {
  const made = { front, back: 'old', tags: [], archived: false, createdAt: 1, deck };
  return { ...made, key: cardKey(made) };
};
const row = (front: string, back: string): ParsedCard => ({ front, back, tags: [], line: 1 });

describe('mergeAdd into a deck', () => {
  it('leaves a pasted word already on the phone in its own deck, new words in the chosen one', () => {
    let n = 0;
    const plan = mergeAdd(
      [stored('perro', 'Animals')],
      [row('perro', 'dog'), row('gato', 'cat')],
      5,
      () => `app-${++n}`,
      'Spanish',
    );
    const byFront = new Map(plan.put.map((card) => [card.front, card]));
    expect(byFront.get('perro')).toMatchObject({ back: 'dog', deck: 'Animals' });
    expect(byFront.get('gato')).toMatchObject({ deck: 'Spanish', id: 'app-1' });
  });
});
