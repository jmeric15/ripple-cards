import { describe, expect, it } from 'vitest';
import { newInImportOrder } from '../schedule/queue';
import type { Schedule } from '../schedule/scheduler';
import type { StoredCard } from '../storage/db';
import { openCardsOf, storedForm, studyCardOf } from './reverse';

// M11 9.1c-1: the open day's set, the card a day key studies, and the one way a day card is stored.
const SCHEDULE = { due: 5, stability: 3 } as unknown as Schedule;
const REV_SCHEDULE = { due: 9, stability: 1 } as unknown as Schedule;
const card = (front: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  key: `front:${front}`,
  front,
  back: `${front}-back`,
  tags: [],
  archived: false,
  createdAt: 1,
  ...extra,
});
const keys = (cards: StoredCard[]) => cards.map((c) => c.key);

describe('openCardsOf', () => {
  const met = card('perro', { deck: 'Spanish', schedule: SCHEDULE });
  const paused = card('chat', { deck: 'French', schedule: SCHEDULE });
  const fresh = card('gato', { deck: 'Spanish' });

  it('is the unpaused cards, then the reverses of met cards in listed decks', () => {
    expect(keys(openCardsOf([met, paused, fresh], ['French'], ['Spanish', 'French']))).toEqual([
      'front:perro',
      'front:gato',
      'rev:front:perro',
    ]);
  });

  it('with no deck listed is the unpaused cards alone', () => {
    expect(keys(openCardsOf([met, paused, fresh], [], []))).toEqual([
      'front:perro',
      'front:chat',
      'front:gato',
    ]);
  });
});

describe('studyCardOf', () => {
  const base = card('perro', { deck: 'Spanish', schedule: SCHEDULE, reverse: { best: 2 } });

  it('is the stored card for a forward key', () => {
    expect(studyCardOf(base, 'front:perro', [])).toBe(base);
  });

  it('is the reverse card for a rev: key in a listed deck', () => {
    expect(studyCardOf(base, 'rev:front:perro', ['Spanish'])).toMatchObject({
      key: 'rev:front:perro',
      front: 'perro-back',
      back: 'perro',
      best: 2,
    });
  });

  it.each([
    ['its deck is not listed', base, ['French']],
    ['its word was never met', card('perro', { deck: 'Spanish' }), ['Spanish']],
    ['its word is gone', undefined, ['Spanish']],
  ])('is undefined for a rev: key when %s', (_, stored, listed) => {
    expect(studyCardOf(stored, 'rev:front:perro', listed)).toBeUndefined();
  });
});

describe('storedForm', () => {
  const base = card('perro', { schedule: SCHEDULE, best: 3 });

  it('stores a forward day card as it is', () => {
    const answered = { ...base, best: 4 as const };
    expect(storedForm(base, answered)).toBe(answered);
  });

  it('stores a reverse answer in the word, keeping the word’s own progress', () => {
    const answered = {
      ...card('perro-back'),
      key: 'rev:front:perro',
      schedule: REV_SCHEDULE,
      best: 1 as const,
    };
    expect(storedForm(base, answered)).toEqual({
      ...base,
      reverse: { schedule: REV_SCHEDULE, best: 1 },
    });
  });

  it('refuses to store a reverse card', () => {
    const reverse = { ...base, key: 'rev:front:perro' };
    expect(() => storedForm(reverse, reverse)).toThrow(
      'reverse card "rev:front:perro" can\'t be stored',
    );
  });
});

describe('newInImportOrder', () => {
  it('puts new reverse cards after every new word, each in import order', () => {
    const cards = [
      { ...card('b-back'), key: 'rev:front:b', createdAt: 1 },
      card('z', { createdAt: 9 }),
      { ...card('a-back'), key: 'rev:front:a', createdAt: 2 },
      card('y', { createdAt: 5 }),
    ];
    expect(keys(newInImportOrder(cards))).toEqual([
      'front:y',
      'front:z',
      'rev:front:b',
      'rev:front:a',
    ]);
  });
});
