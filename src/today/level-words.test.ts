import { describe, expect, it } from 'vitest';
import { reverseKey } from '../cards/reverse';
import type { StoredCard } from '../storage/db';
import { DUE_TODAY, keysOf, schedule, today, word } from './levelFixtures';
import { levelRounds, levelWords, openCards, todayRows } from './rounds';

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

// Code review r2-1: a level whose every word is held out that way still has words, so its row is
// never "No words here yet" (empty); it is a practise row with nothing to play while they wait.
describe("a level whose only word waits by its reverse card isn't empty", () => {
  const perro: StoredCard = {
    ...word('es-perro', 'master', { deck: 'Spanish' }),
    reverse: { schedule: schedule('recognise', DUE_TODAY) },
  };
  const masterRow = (answered: string[]) => {
    const due = { recognise: [{ ...perro, key: reverseKey('es-perro') }] };
    const state = today(due, [perro], { answered }, { reverseDecks: ['Spanish'] });
    const open = openCards(state);
    const rows = todayRows(state.day!, levelRounds(state.day!, open), open);
    return rows.find((row) => row.kind !== 'round' && row.level === 'master');
  };

  it('while rev:es-perro waits, Master is a practise row with no words', () => {
    expect(masterRow([])).toEqual({ kind: 'practise', level: 'master', words: [] });
  });

  it('once it is answered, Master practises es-perro', () => {
    expect(masterRow([reverseKey('es-perro')])).toMatchObject({
      kind: 'practise',
      level: 'master',
    });
    expect(keysOf((masterRow([reverseKey('es-perro')]) as { words: StoredCard[] }).words)).toEqual([
      'es-perro',
    ]);
  });
});
