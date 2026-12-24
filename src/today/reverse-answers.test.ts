import { describe, expect, it } from 'vitest';
import type { Schedule } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import {
  askedCard,
  backPool,
  editedFronts,
  frontGroups,
  gameFor,
  optionPool,
  questionFor,
} from './choice';
import { expectedAnswer } from './gap';
import { roundAt } from './rounds';
import type { TodayState } from './todayActions';
import { checkTyped } from './typing';

// M11 9.1d: a reverse card's answers are its word's front and the same deck's synonyms.
const SCHEDULE = { due: 0, lastReview: 0, stability: 1, difficulty: 5, reps: 1, lapses: 0 };
const word = (front: string, back: string, deck = 'Spanish'): StoredCard => ({
  ...{ key: `front:${front}`, front, back, tags: [], deck, archived: false, createdAt: 1 },
  schedule: SCHEDULE as Schedule,
});
const reverse = (w: StoredCard): StoredCard => ({
  ...w,
  key: `rev:${w.key}`,
  front: w.back,
  back: w.front,
});
const PERRO = word('perro', 'dog');
const WORDS = [
  PERRO,
  word('can', 'Dog '),
  word('Perro', 'dog'), // the same front again: counted once
  word('chien', 'dog', 'French'),
  word('gato', 'cat'),
  word('casa', 'house'),
  { ...word('viejo', 'old'), archived: true },
];
const FRONTS = frontGroups(WORDS);

describe('frontGroups', () => {
  it("groups each deck's fronts by meaning, distinct, without archived words", () => {
    expect(FRONTS).toEqual({
      'spanish\ndog': ['perro', 'can'],
      'french\ndog': ['chien'],
      'spanish\ncat': ['gato'],
      'spanish\nhouse': ['casa'],
    });
  });

  it('leaves reverse cards out, as backPool does', () => {
    expect(frontGroups([PERRO, reverse(PERRO)])).toEqual({ 'spanish\ndog': ['perro'] });
    expect(backPool([PERRO, reverse(PERRO)])).toEqual(['dog']);
  });
});

describe("a reverse card's question", () => {
  const asked = askedCard(reverse(PERRO), FRONTS);

  it("asks the word's meaning and takes any front of the same deck as its answer", () => {
    expect(asked).toMatchObject({ key: 'rev:front:perro', front: 'dog', back: 'perro / can' });
    expect(askedCard(PERRO, FRONTS)).toBe(PERRO);
  });

  it('puts its own front first, for a synonym added after another word', () => {
    expect(askedCard(reverse(word('can', 'dog')), FRONTS).back).toBe('can / perro');
  });

  it.each([
    ['perro', 'right'],
    ['can', 'right'],
    ['chien', 'wrong'], // a French word for a Spanish card
  ])('typed "%s" is %s', (typed, result) => {
    expect(checkTyped(typed, expectedAnswer(asked, 'typing'))).toBe(result);
  });

  it('offers one option per meaning, the right one being the whole group', () => {
    const question = questionFor(asked, optionPool(reverse(PERRO), [], FRONTS), 'seed', false);
    expect(question.kind).toBe('choice');
    if (question.kind !== 'choice') return;
    expect(question.options[question.answer]).toBe('perro / can');
    expect(question.options).toHaveLength(4);
    expect(new Set(question.options).size).toBe(4);
  });
});

describe('optionPool', () => {
  const DECK = [...WORDS, word('mesa', 'table')];
  it.each(['perro', 'can'])(
    'never offers a synonym of the reverse card for "%s" as a wrong option',
    (front) => {
      const fronts = frontGroups(DECK);
      const rev = reverse(word(front, 'dog'));
      for (const seed of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) {
        const question = questionFor(
          askedCard(rev, fronts),
          optionPool(rev, [], fronts),
          seed,
          false,
        );
        if (question.kind !== 'choice') throw new Error('expected choice');
        const wrong = question.options.filter((_, i) => i !== question.answer);
        expect(wrong.join(' / ')).not.toMatch(/perro|can/);
      }
    },
  );

  it('never offers a group whose alternatives hold a right answer, nor the same synonyms twice', () => {
    const fronts = frontGroups([
      word('perro', 'dog', 'A'),
      word('gato', 'cat', 'A'),
      word('perro / chucho', 'dog', 'B'),
      word('can', 'dog', 'C'),
      word('lobo', 'dog', 'C'),
      word('lobo', 'dog', 'D'),
      word('can', 'dog', 'D'),
    ]);
    expect(optionPool(reverse(word('perro', 'dog', 'A')), [], fronts)).toEqual([
      'perro',
      'gato',
      'can / lobo',
    ]);
  });

  it.each([
    ['(el) perro', 'el perro'],
    ['¿qué?', 'qué'],
    ['x-ray', 'x ray'],
    ['qué', 'que'],
  ])('never offers "%s"\'s near twin "%s", right when typed, as a wrong option', (mine, twin) => {
    const fronts = frontGroups([
      word(mine, 'dog', 'A'),
      word(twin, 'dog', 'B'),
      word('gato', 'cat', 'A'),
    ]);
    expect(optionPool(reverse(word(mine, 'dog', 'A')), [], fronts)).toEqual([mine, 'gato']);
  });

  it('still offers a punctuation word beside another, as neither is right typed', () => {
    const fronts = frontGroups([word('?', 'question mark'), word('!', 'exclamation mark')]);
    expect(optionPool(reverse(word('?', 'question mark')), [], fronts)).toEqual(['?', '!']);
  });

  it("never offers another deck's group sharing a right answer", () => {
    const fronts = frontGroups([
      word('perro', 'dog', 'A'),
      word('perro', 'dog', 'B'),
      word('can', 'dog', 'B'),
      word('gato', 'cat', 'B'),
    ]);
    expect(optionPool(reverse(word('can', 'dog', 'B')), [], fronts)).toEqual([
      'can / perro',
      'gato',
    ]);
  });

  it('offers a word kept in two decks once', () => {
    const twice = frontGroups([PERRO, word('perro', 'dog', 'B'), word('gato', 'cat')]);
    expect(optionPool(reverse(PERRO), [], twice)).toEqual(['perro', 'gato']);
  });
});

describe('editedFronts', () => {
  it('moves an edited word so no option shows twice (a back typo fixed)', () => {
    const fronts = frontGroups([word('perro', 'dgo'), word('gato', 'cat')]);
    expect(editedFronts(fronts, { front: 'perro', back: 'dgo', deck: 'Spanish' }, PERRO)).toEqual({
      'spanish\ndog': ['perro'],
      'spanish\ncat': ['gato'],
    });
  });

  it('replaces a fixed front in its group', () => {
    const fronts = frontGroups([word('pero', 'dog'), word('can', 'dog')]);
    expect(editedFronts(fronts, word('pero', 'dog'), PERRO)).toEqual({
      'spanish\ndog': ['can', 'perro'],
    });
  });
});

describe('a round with reverse cards', () => {
  const met = [word('perro', 'dog'), word('gato', 'cat')];
  const day: DayRecord = {
    ...{ day: '2026-12-24', reviews: ['front:perro', 'rev:front:perro'], newCards: [] },
    answered: {},
  };
  const state: TodayState = {
    ...{ status: 'ready', day, cards: met, streak: 0 },
    reverseDecks: ['Spanish'],
  };

  it('holds the reverse card, with the fronts to answer it from', () => {
    const found = roundAt(state, 0);
    expect(found?.round.cards.map((c) => c.key)).toEqual(['front:perro', 'rev:front:perro']);
    expect(found?.fronts).toEqual({ 'spanish\ndog': ['perro'], 'spanish\ncat': ['gato'] });
  });

  it('plays choice or flip by the words alone, as Round does: two words flip', () => {
    expect(gameFor(roundAt(state, 0)?.pool ?? [])).toBe('flip');
    const choice = roundAt(state, 0)?.round.stages.map((s) => s.game);
    expect(choice).not.toContain('choice');
  });
});
