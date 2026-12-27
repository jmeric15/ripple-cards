import { describe, expect, it } from 'vitest';
import { openCardsOf } from '../cards/reverse';
import type { ReviewGame } from '../schedule/stage';
import type { StoredCard } from '../storage/db';
import { fresh, JOINED, JOINED_DONE, keysOf, LATER, MORNING, schedule } from './levelFixtures';
import { today, word, words, type Ready } from './levelFixtures';
import { aheadRound, levelPracticeAt, type ReviewLevel } from './rounds';
import type { Stage } from './session';
import type { TodayState } from './todayActions';
import { screenFor } from './TodayScreen';

// Acceptance, level practice LP1a, plan.md Step 3 "Practice round", its pure parts:
// levelPracticeAt(state, level) in rounds.ts and the { screen: 'levelPractice', level } mode through
// screenFor (plan.md :120-127). Today's Practise rows opening it, and the play-through, are LP1b's
// (level-practice-today.acceptance.test.tsx). Expected behaviour only from request.md (the user's
// words):
// - :23-24 "Practise plays up to 10 of that level's open words (not archived, not in a paused
//   deck), hardest first as Practise weak words orders them, each in the level's own games as
//   Review ahead deals them."
// - :32-33 out of scope: "which words fall due, and any stored data or backup format change".
// - Gate 1 (:175-207, each "accepted your recommendation"): G4 the title, G10 the day's waiting
//   cards left out, G11 the order across a level's games, and Today when there is no practice.

const nothingDue = (cards: StoredCard[], extra: Partial<Ready> = {}) => today({}, cards, {}, extra);
const stagesOf = (stages: Stage[]) => stages.map((s) => [s.game, keysOf(s.cards)]);
const played = (state: Ready, level: ReviewLevel) =>
  stagesOf(levelPracticeAt(state, level)?.round.stages ?? []);
/** Each card's game in `stages`, by key. */
const gamesByKey = (stages: Stage[]) =>
  Object.fromEntries(stages.flatMap((s) => s.cards.map((card) => [card.key, s.game])));
const C = (n: number) => keysOf(words('recall', n, 'c'));

describe("levelPracticeAt: up to 10 of the level's open words, hardest first (plan Step 3)", () => {
  // request.md:23 "up to 10"; :24 "hardest first as Practise weak words orders them" (here the
  // least stable first, none slipping). Recall words with no example all play typing with a hint
  // (README "Review, typing with a hint"), one stage, so the play order is the pick's order.
  it.each([
    [1, C(1)],
    [9, C(9)],
    [10, C(10)],
    [11, C(10)], // the 11th, the most stable, is left out
  ])('%i Recall words: plays %j', (n, expected) => {
    expect(played(nothingDue(words('recall', n, 'c')), 'recall')).toEqual([['hint', expected]]);
  });

  // request.md:23 "that level's open words (not archived, not in a paused deck)"; "words", as
  // Practise weak words takes them (:24), so never a back-to-front card; a word never answered is
  // at no review level; another level's words aren't this level's.
  it("plays only the level's open words: archived, paused, reverse, new and other levels left out", () => {
    const spanish: StoredCard = {
      ...word('es-perro', 'master', { stability: 40, deck: 'Spanish' }),
      reverse: { schedule: schedule('recall', LATER, 0.3) },
    };
    const cards = [
      ...[word('c0', 'recall', { stability: 2 }), word('c1', 'recall', { stability: 4 })],
      word('c-archived', 'recall', { stability: 0.1, archived: true }),
      word('c-paused', 'recall', { stability: 0.2, deck: 'Paused' }),
      ...[
        spanish,
        word('b0', 'build', { stability: 0.4 }),
        word('m0', 'master', { stability: 0.5 }),
      ],
      ...fresh(1),
    ];
    const state = nothingDue(cards, { paused: ['Paused'], reverseDecks: ['Spanish'] });
    expect(keysOf(openCardsOf(cards, [], ['Spanish']))).toContain('rev:es-perro'); // at Recall
    expect(played(state, 'recall')).toEqual([['hint', ['c0', 'c1']]]);
  });

  // request.md:24 "each in the level's own games as Review ahead deals them": Recognise multiple
  // choice (Review ahead never swipes: that is drawn over a day's Recognise round), Build Spell the
  // word, Recall typing with a hint (no example), Master typing.
  it.each<[ReviewLevel, ReviewGame]>([
    ['recognise', 'choice'],
    ['build', 'unscramble'],
    ['recall', 'hint'],
    ['master', 'typing'],
  ])('%s words with no example play %s', (level, game) => {
    const cards = words(level, 10, 'w');
    expect(played(nothingDue(cards), level)).toEqual([[game, keysOf(cards)]]);
  });

  // request.md:24 with examples that fit the levels' other games: each card plays the game Review
  // ahead deals it (aheadRound over the same words): Pick the word, Fill the gap, Sentence builder.
  it.each<ReviewLevel>(['recognise', 'recall'])(
    '%s words with examples play as Review ahead deals them',
    (level) => {
      const fronts = ['кот', 'дом', 'лес', 'мир', 'сад', 'суп', 'чай', 'сыр'];
      const cards = fronts.map((front, i) => {
        const example = i % 2 === 0 ? `Я вижу ${front} сегодня.` : 'Мы идём домой вместе.';
        return word(`w${i}`, level, { stability: i + 1, front, back: `meaning ${front}`, example });
      });
      const state = nothingDue(cards);
      const practice = gamesByKey(levelPracticeAt(state, level)?.round.stages ?? []);
      const ahead = gamesByKey(aheadRound(state.day!, cards, keysOf(cards)).stages);
      expect(Object.keys(practice)).toHaveLength(8);
      expect(practice).toEqual(ahead);
      expect(Object.values(practice)).not.toContain('swipe');
    },
  );
});

describe('screenFor opens a level practice (plan Step 3)', () => {
  // request.md:17 "Practise ›" opens a practice of that level's words (:23).
  it("{ screen: 'levelPractice', level: 'recall' } shows the practice of Recall's words", () => {
    const state = nothingDue([...words('recall', 3, 'c'), ...words('master', 2, 'm')]);
    const shownFor = screenFor({ screen: 'levelPractice', level: 'recall' }, state);
    expect(shownFor.name).toBe('levelPractice');
    const { practice } = shownFor as { practice?: ReturnType<typeof levelPracticeAt> };
    expect(keysOf(practice?.round.cards ?? [])).toEqual(['c0', 'c1', 'c2']);
  });
});

// Gate 1 G4 (request.md:188-189): "The practice round's title. Options: "Recall practice" · none.
// Picked: "Recall practice"". Each level by the same pattern.
describe('the practice round is titled "<Level> practice" (Gate 1 G4; plan Step 3)', () => {
  it.each<[ReviewLevel, string]>([
    ['recognise', 'Recognise practice'],
    ['build', 'Build practice'],
    ['recall', 'Recall practice'],
    ['master', 'Master practice'],
  ])('%s: "%s"', (level, title) => {
    expect(levelPracticeAt(nothingDue(words(level, 3, 'w')), level)?.title).toBe(title);
  });
});

// Gate 1 G10 (request.md:201-202): "Practice leaves out the day's cards still waiting
// unanswered." Recall's 2 due cards wait in Build's round (JOINED); once answered they are
// Recall's words to practise again.
describe("practice leaves out the day's cards still waiting (Gate 1 G10; plan Step 3)", () => {
  const LATER_RECALL = ['c-later0', 'c-later1', 'c-later2', 'c-later3'];

  it("Recall's 2 due cards waiting in Build's round are not practised", () => {
    expect(played(JOINED, 'recall')).toEqual([['hint', LATER_RECALL]]);
  });

  it("once answered, they are practised with Recall's other words", () => {
    const practised = keysOf(levelPracticeAt(JOINED_DONE, 'recall')?.round.cards ?? []);
    expect(practised.sort()).toEqual([...LATER_RECALL, 'c0', 'c1'].sort());
  });
});

// Gate 1 G11 (request.md:203-204): '"Hardest first" picks which 10; they play in their games'
// stage order'. 12 Recall words, w0 the hardest (least stable): no example plays typing with a
// hint; an example of the word alone, Fill the gap only (one word is no sentence); an example
// without the word, Sentence builder only. README: "Sentence builder, then typing with a hint,
// then Fill the gap". Worked by hand: w10 and w11 (the easiest) left out; each stage hardest first.
describe("the 10 hardest play in their games' stage order (Gate 1 G11; plan Step 3)", () => {
  const fronts = 'кот дом лес мир сад суп чай сыр нос рот лук мех'.split(' ');
  const GAMES = ['hint', 'gap', 'sentence'];
  const examples: Record<string, (front: string) => string> = {
    gap: (front) => `${front}!`,
    sentence: () => 'Мы идём домой вместе.',
  };
  const cards = fronts.map((front, i) => {
    const example = examples[GAMES[i % 3]]?.(front);
    const options = { stability: i + 1, front, back: `meaning ${front}` };
    return word(`w${i}`, 'recall', { ...options, ...(example && { example }) });
  });

  it('plays Sentence builder, then typing with a hint, then Fill the gap', () => {
    expect(played(nothingDue(cards), 'recall')).toEqual([
      ['sentence', ['w2', 'w5', 'w8']],
      ['hint', ['w0', 'w3', 'w6', 'w9']],
      ['gap', ['w1', 'w4', 'w7']],
    ]);
  });
});

// Gate 1 (request.md:205-207): "Today shows again when a level has no word to practise (or before
// load / with no day)". Picked: as the plan says (plan Testing: "screenFor falls back to Today when
// levelPracticeAt is undefined").
describe('no practice to open: Today shows (Gate 1; plan Step 3)', () => {
  const withNoDay: Ready = { ...nothingDue(words('recall', 3, 'c')), day: undefined };
  it.each<[string, TodayState | undefined, ReviewLevel]>([
    ['before load', undefined, 'recall'],
    ['with no day', withNoDay, 'recall'],
    ['with no word at the level', nothingDue(words('master', 3, 'm')), 'recall'],
    ["with every word of the level waiting in today's round (G10)", MORNING, 'recognise'],
  ])('%s: levelPracticeAt is undefined and screenFor shows Today', (_, state, level) => {
    expect(levelPracticeAt(state, level)).toBeUndefined();
    const shownFor = screenFor({ screen: 'levelPractice', level }, state);
    expect(shownFor).toEqual({ name: 'today', celebrate: false });
  });
});
