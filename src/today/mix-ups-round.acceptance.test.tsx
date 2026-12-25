import { describe, expect, it } from 'vitest';
import type { DayRecord, StoredCard } from '../storage/db';
import { questionFor, sameKey, type Question } from './choice';
import type { MixUp } from './mixUps';
import { mixUpRound, mixUpStages, mixUpsAt } from './rounds';
import type { TodayState } from './todayActions';

// Acceptance, M16 16.6, plan v2 Step 2 (rounds.ts, choice.ts; Round's partners: mix-ups-today). Sources: milestone plan
// ripple-m13-16-plan.md:171-172 "Practice (saves nothing): each pair's words as Multiple choice with
// the other's meaning among the options"; plan.md:86-93 (v1: mixUpStages "one Multiple choice
// stage"; the words "each word once, in pair order … current versions via the open cards; words gone
// are dropped"; undefined "before load, with no day"; practiceSeconds becomes stageSeconds(stages,
// pace)); :164-170 (v2 F9/F13/F4: mixUpRound keeps a pair "only when both its words are still open
// and they differ in both meaning and word (by sameKey of back and of front)", partners "in pair
// order"; mixUpsAt is that over openCards(state) "with the day and pools; undefined with no kept
// pair"); :38 "Pairs may … share a word"; :94-96, :171-173 (v1, v2 F3: include's backs, "not the
// right one, distinct by sameKey, at most CHOICE_COUNT − 1, first ones first", out of the others
// "before the seeded draw, so options are always distinct"); :174-175 (v2 F7: each "partner among
// the options" test first shows plain practice leaves it out).

const word = (key: string, front: string, back: string): StoredCard => ({
  ...{ key: `id:${key}`, front, back, tags: [], archived: false, createdAt: 1 },
});
// Keys sort id:dom < id:dym < id:kit < id:kot < id:rot, so each MixUp lists its words in that order.
const [DOM, DYM] = [word('dom', 'дом', 'house'), { ...word('dym', 'дым', 'smoke'), deck: 'Ru' }];
const [KIT, KOT, ROT] = [
  word('kit', 'кит', 'whale'),
  word('kot', 'кот', 'cat'),
  word('rot', 'рот', 'mouth'),
];
const KOSHKA = word('koshka', 'кошка', ' Cat '); // KOT's meaning, spelt otherwise
const KIT2 = word('kit2', ' Кит', 'whale shark'); // KIT's word, spelt otherwise
const OPEN = [DOM, DYM, KIT, KOT, ROT];
const pair = (first: StoredCard, second: StoredCard): MixUp => ({
  words: [first, second],
  picks: 2,
});
const keysOf = (cards: StoredCard[]) => cards.map((card) => card.key);
const TWO_PAIRS = {
  'id:kit': ['cat'],
  'id:kot': ['whale'],
  'id:dom': ['smoke'],
  'id:dym': ['house'],
};

describe('mixUpRound (plan v2 F9)', () => {
  it("asks each pair's words in pair order, each with its partner's meaning", () => {
    const round = mixUpRound([pair(KIT, KOT), pair(DOM, DYM)], OPEN);
    expect(round.pairs.map((each) => keysOf(each.words))).toEqual([
      ['id:kit', 'id:kot'],
      ['id:dom', 'id:dym'],
    ]);
    expect(keysOf(round.cards)).toEqual(['id:kit', 'id:kot', 'id:dom', 'id:dym']);
    expect(round.partners).toEqual(TWO_PAIRS);
  });

  it('asks a word in two pairs once, with both partners’ meanings in pair order', () => {
    const round = mixUpRound([pair(KIT, KOT), pair(KOT, ROT)], OPEN);
    expect(keysOf(round.cards)).toEqual(['id:kit', 'id:kot', 'id:rot']);
    expect(round.partners).toEqual({
      'id:kit': ['cat'],
      'id:kot': ['whale', 'mouth'],
      'id:rot': ['cat'],
    });
  });

  // v1 :88 "current versions via the open cards": KIT's meaning was edited after the pairs were read.
  it('asks each word as it is open now', () => {
    const edited = { ...KIT, back: 'whale (animal)' };
    const round = mixUpRound([pair(KIT, KOT)], [edited, KOT]);
    expect(round.cards).toEqual([edited, KOT]);
    expect(round.partners).toEqual({ 'id:kit': ['cat'], 'id:kot': ['whale (animal)'] });
  });

  // The left-out pair comes first, so its words would lead the round if it were kept.
  it.each<[string, MixUp]>([
    ['a word no longer open (deleted, or its deck paused)', pair(DOM, DYM)],
    ['two words sharing a meaning (" Cat " and "cat")', pair(KOSHKA, KOT)],
    ['one word twice (" Кит" and "кит")', pair(KIT, KIT2)],
  ])('leaves out a pair with %s', (_, left) => {
    const round = mixUpRound([left, pair(KIT, KOT)], [DOM, KIT, KOT, KOSHKA, KIT2]);
    expect(round.pairs.map((each) => keysOf(each.words))).toEqual([['id:kit', 'id:kot']]);
    expect(keysOf(round.cards)).toEqual(['id:kit', 'id:kot']);
    expect(round.partners).toEqual({ 'id:kit': ['cat'], 'id:kot': ['whale'] });
  });
});

const DONE: DayRecord = { day: '2026-03-10', reviews: [KOT.key], newCards: [], answered: {} };
const READY: Extract<TodayState, { status: 'ready' }> = {
  ...{ status: 'ready', day: DONE, cards: OPEN, streak: 3 },
};

describe('mixUpsAt (plan v1 :87-91, v2 :169-170)', () => {
  // poolsOf: every stored word's distinct meaning, in stored order, is the options' pool.
  it('gives the day, the words, their partners and the deck pool', () => {
    const at = mixUpsAt(READY, [pair(KIT, KOT), pair(DOM, DYM)]);
    expect(at && { ...at, cards: keysOf(at.cards) }).toMatchObject({
      ...{ day: DONE, cards: ['id:kit', 'id:kot', 'id:dom', 'id:dym'], partners: TWO_PAIRS },
      pool: ['house', 'smoke', 'whale', 'cat', 'mouth'],
    });
  });

  it.each<[string, TodayState | undefined, MixUp[]]>([
    ['before the day loads', undefined, [pair(KIT, KOT)]],
    ['a failed load', { status: 'error', message: 'Could not load today.' }, [pair(KIT, KOT)]],
    ['no day record', { ...READY, day: undefined }, [pair(KIT, KOT)]],
    ['no pair', READY, []],
    ['only a pair sharing a meaning', { ...READY, cards: [...OPEN, KOSHKA] }, [pair(KOSHKA, KOT)]],
  ])('is undefined with %s', (_, state, pairs) => {
    expect(mixUpsAt(state, pairs)).toBeUndefined();
  });
});

// Twelve meanings, so a draw of three wrong options leaves most of them out.
const POOL = 'cat whale mouth house smoke forest weight peace juice bough feast bread'.split(' ');
const SEED = '2026-03-13|id:kot';
const choiceOf = (question: Question) => {
  if (question.kind !== 'choice') throw new Error(`a ${question.kind} question`);
  return question;
};
const optionsFor = (include?: string[], reask = false) =>
  choiceOf(questionFor(KOT, POOL, SEED, reask, include)).options;
const sameAs = (options: string[], back: string) =>
  options.filter((o) => sameKey(o) === sameKey(back));
// F7's precondition for the tests below: with no include, SEED leaves "whale" and "mouth" out.
const PLAIN = optionsFor(undefined);

describe('questionFor with include (plan v1 :94-96, v2 F3)', () => {
  it("deals the partner's meaning among 4 distinct options, the right answer once", () => {
    expect(PLAIN).not.toContain('whale');
    const question = choiceOf(questionFor(KOT, POOL, SEED, false, ['whale']));
    expect(question.options).toContain('whale');
    expect(question.options[question.answer]).toBe('cat');
    expect(sameAs(question.options, 'cat')).toHaveLength(1);
    expect(new Set(question.options.map(sameKey)).size).toBe(4);
  });

  // v2 F3 "Test: 4 distinct options when the partner's back is in the pool". Five meanings: were
  // "whale" left among the others, the draw of the other two would pick it again half the time.
  it('never offers the partner twice when the pool holds it too (10 seeds)', () => {
    for (let i = 0; i < 10; i++) {
      const five = choiceOf(questionFor(KOT, POOL.slice(0, 5), `seed ${i}`, false, ['whale']));
      expect(five.options, `seed ${i}`).toContain('whale');
      expect(new Set(five.options.map(sameKey)).size, `seed ${i}`).toBe(4);
    }
  });

  // v2 F4 (README): "a word paired with more than 3 others gets its first 3 partners' meanings".
  it("takes the first 3 partners' meanings, each once", () => {
    expect(PLAIN).not.toContain('mouth');
    const four = optionsFor(['whale', 'mouth', 'house', 'smoke']);
    expect([...four].sort()).toEqual(['cat', 'house', 'mouth', 'whale']);
    const twice = optionsFor(['whale', ' WHALE', 'mouth']);
    expect(sameAs(twice, 'whale')).toEqual(['whale']);
    expect(twice).toContain('mouth');
  });

  // "not the right one"; plan.md:138-139 "`include` drops it, so the question is as any practice".
  it('drops the right meaning from include: no second "cat", and the question is as without', () => {
    const options = optionsFor([' Cat', 'whale']);
    expect([sameAs(options, 'cat').length, options.includes('whale')]).toEqual([1, true]);
    expect(questionFor(KOT, POOL, SEED, false, ['CAT'])).toEqual(
      questionFor(KOT, POOL, SEED, false),
    );
  });

  // choice.ts: seeded, so the options survive re-renders; a re-ask shows them in a fresh order.
  it('keeps its options for a seed, and a re-ask shows the same ones', () => {
    expect(optionsFor(['whale'])).toContain('whale');
    expect(optionsFor(['whale'])).toEqual(optionsFor(['whale']));
    expect([...optionsFor(['whale'], true)].sort()).toEqual([...optionsFor(['whale'])].sort());
  });
});

// plan v1 :86. Its seconds: mix-ups-tile's minutes, and keep-going-tiles over practiceStages.
describe('mixUpStages (plan v1 :86)', () => {
  it('plays the words as one Multiple choice stage', () => {
    expect(mixUpStages([KIT, KOT])).toEqual([{ game: 'choice', cards: [KIT, KOT] }]);
  });
});
