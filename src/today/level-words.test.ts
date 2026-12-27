import { describe, expect, it } from 'vitest';
import { reverseKey } from '../cards/reverse';
import type { StoredCard } from '../storage/db';
import { DUE_TODAY, keysOf, schedule, today, word } from './levelFixtures';
import { levelWords, openCards } from './rounds';

// Code review r1-1: practice leaves out a word while either of its cards waits in today's lists
// (Gate 1 G10 is about words: the forward card would show the pair before its reverse review).
describe('levelWords leaves out a word whose back-to-front card is waiting', () => {
  const perro: StoredCard = {
    ...word('es-perro', 'master', { stability: 40, deck: 'Spanish' }),
    reverse: { schedule: schedule('recognise', DUE_TODAY) },
  };
  const cards = [perro, word('m0', 'master')];
  const due = { recognise: [{ ...perro, key: reverseKey('es-perro') }] };
  const spanish = { reverseDecks: ['Spanish'] };
  const masterWords = (answered: string[]) => {
    const state = today(due, cards, { answered }, spanish);
    return keysOf(levelWords(state.day!, openCards(state), 'master'));
  };

  it('while rev:es-perro waits in Recognise, Master practises only m0', () => {
    expect(masterWords([])).toEqual(['m0']);
  });

  it('once rev:es-perro is answered, es-perro is a Master word again', () => {
    expect(masterWords([reverseKey('es-perro')])).toEqual(['m0', 'es-perro']);
  });
});
