import { describe, expect, it } from 'vitest';
import type { Schedule } from '../schedule/scheduler';
import type { StoredCard } from '../storage/db';
import {
  baseKeyOf,
  foldReverse,
  isReverseKey,
  reverseKey,
  reverseOf,
  withReverses,
} from './reverse';

const SCHEDULE = { due: 5, stability: 3 } as unknown as Schedule;
const REV_SCHEDULE = { due: 9, stability: 1 } as unknown as Schedule;
const card = (front: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  key: `front:${front}`,
  front,
  back: `${front}-back`,
  tags: ['t'],
  archived: false,
  createdAt: 1,
  ...extra,
});

describe('reverse keys', () => {
  it('prefixes, recognises and strips rev:', () => {
    expect(reverseKey('front:perro')).toBe('rev:front:perro');
    expect(isReverseKey('rev:front:perro')).toBe(true);
    expect(isReverseKey('front:rev')).toBe(false);
    expect(baseKeyOf('rev:id:7')).toBe('id:7');
    expect(baseKeyOf('id:7')).toBe('id:7');
  });
});

describe('reverseOf', () => {
  it('swaps front and back and takes the reverse direction progress', () => {
    const forward = card('perro', {
      id: '7',
      example: 'El perro come.',
      deck: 'Spanish',
      schedule: SCHEDULE,
      best: 4,
      reverse: { schedule: REV_SCHEDULE, best: 2 },
    });
    expect(reverseOf(forward)).toEqual({
      key: 'rev:front:perro',
      front: 'perro-back',
      back: 'perro',
      example: 'El perro come.',
      deck: 'Spanish',
      tags: ['t'],
      archived: false,
      createdAt: 1,
      schedule: REV_SCHEDULE,
      best: 2,
    });
  });

  it('is a new card while the reverse direction has no answer', () => {
    const reversed = reverseOf(card('perro', { schedule: SCHEDULE, best: 4 }));
    expect(reversed.schedule).toBeUndefined();
    expect(reversed.best).toBeUndefined();
    expect('reverse' in reversed).toBe(false);
  });

  it('round-trips through foldReverse onto the forward card', () => {
    const forward = card('perro', { schedule: SCHEDULE, best: 4 });
    const answered = { ...reverseOf(forward), schedule: REV_SCHEDULE, best: 1 as const };
    const folded = foldReverse(forward, answered);
    expect(folded).toEqual({ ...forward, reverse: { schedule: REV_SCHEDULE, best: 1 } });
    expect(reverseOf(folded)).toEqual(answered);
  });
});

describe('withReverses', () => {
  const met = card('perro', { deck: 'Spanish', schedule: SCHEDULE });
  const unmet = card('gato', { deck: 'Spanish' });
  const other = card('dog', { schedule: SCHEDULE });

  it('adds a reverse card only for met words in a listed deck, matched by deck key', () => {
    const cards = [met, unmet, other];
    expect(withReverses(cards, ['spanish']).map((c) => c.key)).toEqual([
      'front:perro',
      'front:gato',
      'front:dog',
      'rev:front:perro',
    ]);
  });

  it('lists My words by name, and returns the cards themselves with no deck listed', () => {
    expect(withReverses([other], ['My words']).map((c) => c.key)).toEqual([
      'front:dog',
      'rev:front:dog',
    ]);
    const cards = [met];
    expect(withReverses(cards, [])).toBe(cards);
  });

  it('keeps an archived word reverse beside it (studiable drops both)', () => {
    const archived = { ...met, archived: true };
    expect(withReverses([archived], ['Spanish'])[1]).toMatchObject({ archived: true });
  });
});

// Review round 1: a stray field in `reverse` can't change the reverse card; an undo to an
// unanswered reverse stores no empty `reverse`.
describe('reverseOf and foldReverse edges', () => {
  it('ignores anything in reverse but its schedule and best', () => {
    const stray = { reverse: { key: 'front:x', front: 'y', best: 2 } } as unknown as StoredCard;
    expect(reverseOf({ ...card('perro'), ...stray })).toMatchObject({
      key: 'rev:front:perro',
      front: 'perro-back',
      best: 2,
    });
  });

  it('folds an unanswered reverse card back to no reverse field', () => {
    const forward = card('perro', { reverse: { schedule: REV_SCHEDULE } });
    expect('reverse' in foldReverse(forward, reverseOf(card('perro')))).toBe(false);
  });
});
