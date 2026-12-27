import type { StoredCard } from '../storage/db';
import { DUE_TODAY, fresh, keysOf, today, word, words, type Ready } from './levelFixtures';

// Fixtures for LP2's acceptance tests (done rows that practise, a nothing-due day's rows), beside
// levelFixtures.ts's: reviewed words at each level, a day's lists, answers.

/** `state` with `keys` answered wrong (levelFixtures' today() answers every key right). */
export const missed = (state: Ready, keys: string[]): Ready => ({
  ...state,
  day: {
    ...state.day!,
    answered: {
      ...state.day!.answered,
      ...Object.fromEntries(keys.map((key) => [key, 'wrong' as const])),
    },
  },
});

// The mockup's "Proposed: later in the day" frame (request.md:138-148): 5 new words done (5 of 5
// right), Recognise done 11 of 12 right, Build 6 due (the round up next), Recall nothing due · 9
// words, Master no words. Recognise's 12 words are still at Recognise, so it has words to practise.
export const AFTERNOON_DUE = {
  recognise: words('recognise', 12, 'r', DUE_TODAY),
  build: words('build', 6, 'b', DUE_TODAY),
};
const NEW_WORDS = fresh(5);
const AFTERNOON_CARDS = [
  ...[...AFTERNOON_DUE.recognise, ...AFTERNOON_DUE.build, ...NEW_WORDS],
  ...words('recall', 9, 'c'),
];
/** The later frame's Recognise word answered wrong: 11 of its 12 right. */
export const MISSED = 'r11';
export const AFTERNOON = missed(
  today(AFTERNOON_DUE, AFTERNOON_CARDS, {
    newCards: keysOf(NEW_WORDS),
    answered: keysOf([...NEW_WORDS, ...AFTERNOON_DUE.recognise]),
  }),
  [MISSED],
);

// Only done rows offer Practise: Recognise's 12 due all answered (11 right), its words still at
// Recognise; no word at Build, Recall or Master (each grey).
export const ONLY_DONE = missed(
  today({ recognise: AFTERNOON_DUE.recognise }, AFTERNOON_DUE.recognise, {
    answered: keysOf(AFTERNOON_DUE.recognise),
  }),
  [MISSED],
);

// A done round with no word to practise: Recognise's 12 due all answered right and gone up to
// Build since (a gap in Build's band): the day still deals them to Recognise's round (their stored
// game), but no word is at Recognise now. Build has those 12, nothing due.
const RISEN = AFTERNOON_DUE.recognise.map((card, i) =>
  word(card.key, 'build', { stability: i + 1 }),
);
export const RISEN_DONE = today({ recognise: RISEN }, RISEN, { answered: keysOf(RISEN) });

// Recognise split into Recognise and Sort (request.md:14-15 "Sort still shows only when Recognise
// splits"; README: over 15 cards, each part at least 4): 16 Recognise words with meanings of their
// own on this day (level-practice-model.acceptance's split day), every one answered right. Their
// words stay at Recognise; Recall has 4 words, nothing due.
export const SPLIT_DAY = '2026-10-05';
export const SPLIT_DUE = words('recognise', 16, 'r', Date.UTC(2026, 9, 5, 6));
export const SPLIT_DONE = today(
  { recognise: SPLIT_DUE },
  [...SPLIT_DUE, ...words('recall', 4, 'c')],
  { day: SPLIT_DAY, answered: keysOf(SPLIT_DUE) },
);

// The mockup's "Proposed: a day with nothing due" frame (request.md:127-136): nothing due, no new
// words; Recognise 22 words, Build 12, Recall 9, Master 6.
export const NOTHING_CARDS = [
  ...[...words('recognise', 22, 'r'), ...words('build', 12, 'b')],
  ...[...words('recall', 9, 'c'), ...words('master', 6, 'm')],
];
export const NOTHING = today({}, NOTHING_CARDS);
/** The same with no word at Master (so a grey Master row). */
export const NOTHING_NO_MASTER = today(
  {},
  NOTHING_CARDS.filter((card) => !card.key.startsWith('m')),
);
/** The same with 3 words never met, none queued today (new words join tomorrow's queue). */
export const NOTHING_NEW_WAITING = today({}, [...NOTHING_CARDS, ...fresh(3)]);

// Nothing due and no level with an open word (request.md:23 "open words (not archived, not in a
// paused deck)"; Gate 1 G6 :193-194 "the nothing-due day shows the rows card only when some level
// has words"): every reviewed word in a paused deck; or every reviewed word archived, with 2 words
// never met (so a card is active and Today is the nothing-due day, not "All your cards are
// archived").
const inDeck = (cards: StoredCard[], deck: string) => cards.map((card) => ({ ...card, deck }));
export const PAUSED = 'Paused';
export const NOTHING_ALL_PAUSED = today(
  {},
  inDeck(NOTHING_CARDS, PAUSED),
  {},
  { paused: [PAUSED] },
);
export const NOTHING_ALL_ARCHIVED = today({}, [
  ...NOTHING_CARDS.map((card) => ({ ...card, archived: true })),
  ...fresh(2),
]);
