import { describe, expect, it } from 'vitest';
import type { StoredCard } from '../storage/db';
import { backPool, editedPool, gameFor, sameKey } from './choice';
import { roundFocus, type Step } from './Round';
import { rekeyKept, withEditedCard, type KeptReasks, type Session } from './session';

// Acceptance, plan step 1 ("### 1. Pure helpers"). request.md:234 "The edit updates the session's
// copy of the card too"; request.md:237 "Editing a card never cuts it off from its history".
const card = (key: string, extra: Partial<StoredCard> = {}): StoredCard => ({
  ...{ key, front: `front-${key}`, back: `back-${key}`, tags: [], archived: false, createdAt: 1 },
  ...extra,
});
const [A, B, C] = [card('front:a'), card('front:b'), card('front:c')];
// The edit gave A a new front, so saveCard moved it to an id key (request.md:237, #60).
const EDITED = card('id:app-1', { front: 'a edited', back: 'back edited', id: 'app-1' });

describe('withEditedCard (plan step 1)', () => {
  // A staged session: A asked first, B, then A's re-ask at the end of its stage, then C typed.
  const SESSION: Session = {
    pending: [
      { card: A, reask: false, game: 'choice', stage: 0 },
      { card: B, reask: false, game: 'choice', stage: 0 },
      { card: A, reask: true, game: 'choice', stage: 0 },
      { card: C, reask: false, game: 'typing', stage: 1 },
    ],
    missed: 1,
  };

  // request.md:234 "updates the session's copy of the card"; plan step 1 "every pending item whose
  // card key is `from` gets `card`, keeping its re-ask flag and stage"
  it('swaps the edited card into every pending item under its old key, keeping flag and stage', () => {
    const next = withEditedCard(SESSION, 'front:a', EDITED);
    expect(next.pending).toEqual([
      { card: EDITED, reask: false, game: 'choice', stage: 0 },
      { card: B, reask: false, game: 'choice', stage: 0 },
      { card: EDITED, reask: true, game: 'choice', stage: 0 },
      { card: C, reask: false, game: 'typing', stage: 1 },
    ]);
    expect(next.missed).toBe(1);
  });

  // plan step 1 (an edit that keeps its key: `from` is the card's own key)
  it('swaps a card edited in place (same key) too', () => {
    const backOnly = { ...B, back: 'new back' };
    expect(withEditedCard(SESSION, 'front:b', backOnly).pending[1]).toEqual({
      ...{ card: backOnly, reask: false, game: 'choice', stage: 0 },
    });
  });

  // plan step 1: only items under `from` change
  it('leaves a session without that key as it was', () => {
    expect(withEditedCard(SESSION, 'front:zzz', EDITED)).toEqual(SESSION);
  });

  // Code standards "return values rather than mutating arguments"
  it('does not change the session it is given', () => {
    const before = structuredClone(SESSION);
    withEditedCard(SESSION, 'front:a', EDITED);
    expect(SESSION).toEqual(before);
  });
});

describe('rekeyKept (plan step 1)', () => {
  const KEPT: KeptReasks = { day: '2026-12-22', keys: ['front:x', 'front:a', 'front:y'] };

  // request.md:237 "never cuts it off from its history": a kept re-ask follows the card's new key
  it('moves a kept re-ask from the old key to the new one, on the same day', () => {
    const next = rekeyKept(KEPT, 'front:a', 'id:app-1');
    expect(next.day).toBe('2026-12-22');
    expect([...next.keys].sort()).toEqual(['front:x', 'front:y', 'id:app-1']);
  });

  // plan step 1 "the same object when `from` isn't kept"
  // request.md:242 (Gate 1, answer 2) "it re-keys in place": the key keeps its position
  it('re-keys in place, keeping the order of the kept keys', () => {
    expect(rekeyKept(KEPT, 'front:a', 'id:app-1')).toEqual({
      day: '2026-12-22',
      keys: ['front:x', 'id:app-1', 'front:y'],
    });
  });

  it('returns the same object when the old key is not kept', () => {
    expect(rekeyKept(KEPT, 'front:zzz', 'id:app-1')).toBe(KEPT);
  });

  it('returns the same object for an empty kept list', () => {
    const empty: KeptReasks = { day: '', keys: [] };
    expect(rekeyKept(empty, 'front:a', 'id:app-1')).toBe(empty);
  });

  it('does not change the kept re-asks it is given', () => {
    const before = structuredClone(KEPT);
    rekeyKept(KEPT, 'front:a', 'id:app-1');
    expect(KEPT).toEqual(before);
  });
});

describe('editedPool (plan step 1)', () => {
  const POOL = ['cat', 'dog', 'owl', 'fox'];
  const sorted = (pool: string[]) => [...pool].sort();

  // plan step 1 "drops the old back (by `sameKey`) and adds the new one if it's missing"
  it('swaps the old back for a new one', () => {
    expect(sorted(editedPool(POOL, 'cat', 'lion'))).toEqual(['dog', 'fox', 'lion', 'owl']);
  });

  // plan step 1 "drops the old back (by `sameKey`)": " Cat " is the same answer as "cat"
  it('finds the old back by sameKey', () => {
    expect(sorted(editedPool(POOL, ' Cat ', 'lion'))).toEqual(['dog', 'fox', 'lion', 'owl']);
  });

  // plan step 1 "when that would shrink the pool (the new back already there), it keeps the old back"
  it('keeps the old back when the new back is already in the pool', () => {
    expect(sorted(editedPool(POOL, 'cat', 'dog'))).toEqual(['cat', 'dog', 'fox', 'owl']);
  });

  // plan step 1 "adds the new one if it's missing", compared by sameKey: "DOG " is already there
  it('does not add a back that is already there under another spelling', () => {
    const next = editedPool(POOL, 'cat', 'DOG ');
    expect(next).toHaveLength(4);
    expect(next.filter((back) => sameKey(back) === 'dog')).toHaveLength(1);
  });

  // An edit of the example or notes only: the back is unchanged
  it('leaves the pool as it was when the back is unchanged', () => {
    expect(sorted(editedPool(POOL, 'cat', 'cat'))).toEqual(sorted(POOL));
  });

  // plan step 1 "the pool's length never drops, so gameFor(pool) (choice or flip) can't switch
  // mid-round": exactly CHOICE_COUNT (4) backs stays multiple choice
  it.each([
    ['a new back', 'lion'],
    ['a back already there', 'dog'],
    ['the same back', 'cat'],
  ])('never shrinks the pool or switches the game: %s', (_, newBack) => {
    const next = editedPool(POOL, 'cat', newBack);
    expect(next.length).toBeGreaterThanOrEqual(POOL.length);
    expect(gameFor(next)).toBe('choice');
  });

  // request.md:241 (Gate 1, answer 1) "drop the old back unless that would shrink the pool": a
  // back two cards share is dropped too, since the pool can't see the other card
  it('drops a back that another card shares when the pool would not shrink', () => {
    const shared = backPool([card('k1', { back: 'cat' }), card('k2', { back: 'cat' })]);
    const pool = [...shared, 'dog', 'owl', 'fox'];
    expect(sorted(editedPool(pool, 'cat', 'lion'))).toEqual(['dog', 'fox', 'lion', 'owl']);
  });

  it('does not change the pool it is given', () => {
    const pool = [...POOL];
    editedPool(pool, 'cat', 'lion');
    expect(pool).toEqual(POOL);
  });
});

describe('roundFocus while editing (plan step 1)', () => {
  const SESSION: Session = { pending: [{ card: A, reask: false }], missed: 0 };
  const PICKED: Step = { revealed: false, pick: { index: 0, right: true } };
  const TYPED: Step = { revealed: false, typed: { text: 'x', result: 'wrong' } };
  const ANSWERED = { key: 'q|front:a|false|answered', selector: '[data-focus="next"]' };

  // plan step 1 "While editing, its key is `edit` and its selector `[data-focus="screen"]` (the
  // form's heading)". The argument's position is not in the plan: taken as the last (see index.md).
  it.each([
    ['a pick', PICKED],
    ['a typed answer', TYPED],
  ])('targets the form heading while editing after %s', (_, step) => {
    expect(roundFocus(SESSION, step, undefined, undefined, undefined, true)).toEqual({
      key: 'edit',
      selector: '[data-focus="screen"]',
    });
  });

  // plan step 1 "After Cancel, its key goes back to the answered key, so focus returns to Next"
  it('returns to Next with the answered key when editing ends', () => {
    expect(roundFocus(SESSION, PICKED, undefined, undefined, undefined, false)).toEqual(ANSWERED);
  });
});
