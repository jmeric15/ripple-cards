import type { ReviewGame } from '../schedule/stage';
import type { DayRecord, StoredCard } from '../storage/db';
import type { ReviewLevel } from './rounds';
import type { TodayState } from './todayActions';

// Fixtures for the level practice acceptance tests: reviewed words at each review level (the shared
// fixtures' cards have no schedule, so every one of them is at Meet).
export type Ready = Extract<TodayState, { status: 'ready' }>;
const DAY_MS = 86_400_000;
export const DAY = '2026-03-10';
export const DUE_TODAY = Date.UTC(2026, 2, 10, 6);
/** Next month: due on no day these tests build. */
export const LATER = Date.UTC(2026, 3, 20, 9);
// A gap (due − last review) inside each level's band in levelOf (stage.ts): under 3 days
// Recognise, 3 or more Build, 7 or more Recall, 21 or more Master.
const GAP_DAYS: Record<ReviewLevel, number> = { recognise: 2, build: 4, recall: 10, master: 30 };
// The game a day stores for a review at each level (stage.ts LEVEL_GAMES): the round it joins.
const STORED: Record<ReviewLevel, ReviewGame> = {
  ...{ recognise: 'choice', build: 'unscramble', recall: 'hint', master: 'typing' },
};

export const schedule = (level: ReviewLevel, due: number, stability = 5, lapses = 0) => ({
  ...{ due, lastReview: due - GAP_DAYS[level] * DAY_MS, stability, lapses },
  ...{ difficulty: 5, reps: 3 },
});
type WordOptions = { due?: number; stability?: number; lapses?: number } & Partial<
  Pick<StoredCard, 'archived' | 'deck' | 'front' | 'back' | 'example'>
>;
/** A reviewed word at `level`, due next month unless `due` says otherwise. */
export const word = (key: string, level: ReviewLevel, options: WordOptions = {}): StoredCard => {
  const { due = LATER, stability = 5, lapses = 0, ...rest } = options;
  return {
    ...{ key, front: `слово ${key}`, back: `meaning ${key}`, tags: [], archived: false },
    ...{ createdAt: 1, ...rest, schedule: schedule(level, due, stability, lapses) },
  };
};
/** `n` words at `level` keyed `${prefix}0`…, `${prefix}0` the least stable (the hardest). */
export const words = (level: ReviewLevel, n: number, prefix: string, due = LATER) =>
  Array.from({ length: n }, (_, i) => word(`${prefix}${i}`, level, { due, stability: i + 1 }));
export const keysOf = (cards: StoredCard[]) => cards.map((card) => card.key);
/** `n` cards never answered (no schedule), keyed `${prefix}0`…. */
export const fresh = (n: number, prefix = 'n'): StoredCard[] =>
  Array.from({ length: n }, (_, i) => ({
    ...{ key: `${prefix}${i}`, front: `новое ${prefix}${i}`, back: `new ${prefix}${i}` },
    ...{ tags: [], archived: false, createdAt: 2 + i },
  }));

/** A ready day over `cards` whose reviews are `due`'s cards, each stored with its level's game. */
export const today = (
  due: Partial<Record<ReviewLevel, StoredCard[]>>,
  cards: StoredCard[],
  lists: { answered?: string[]; newCards?: string[]; extraRounds?: string[][]; day?: string } = {},
  extra: Partial<Ready> = {},
): Ready => {
  const { answered = [], newCards = [], extraRounds, day = DAY } = lists;
  const byLevel = Object.entries(due) as [ReviewLevel, StoredCard[]][];
  const record: DayRecord = {
    ...{ day, newCards, ...(extraRounds && { extraRounds }) },
    reviews: byLevel.flatMap(([, list]) => keysOf(list)),
    games: Object.fromEntries(
      byLevel.flatMap(([level, list]) => list.map((card) => [card.key, STORED[level]])),
    ),
    answered: Object.fromEntries(answered.map((key) => [key, 'right' as const])),
  };
  return { status: 'ready', day: record, cards, streak: 4, ...extra };
};

// The mockup's "Proposed: every level, always" frame (request.md:116-125): 5 new words, Recognise
// 12 due, Build 6 due, Recall nothing due · 9 words, Master nothing due · 6 words.
export const MORNING_DUE = {
  recognise: words('recognise', 12, 'r', DUE_TODAY),
  build: words('build', 6, 'b', DUE_TODAY),
};
export const MORNING_CARDS = [
  ...[...MORNING_DUE.recognise, ...MORNING_DUE.build, ...fresh(5)],
  ...[...words('recall', 9, 'c'), ...words('master', 6, 'm')],
];
const MORNING_LISTS = { newCards: keysOf(fresh(5)) };
export const MORNING = today(MORNING_DUE, MORNING_CARDS, MORNING_LISTS);
/** The morning with every card answered: Day complete. */
export const MORNING_DONE = today(MORNING_DUE, MORNING_CARDS, {
  ...MORNING_LISTS,
  answered: keysOf([...MORNING_DUE.recognise, ...MORNING_DUE.build, ...fresh(5)]),
});
// Only Master due; Recognise, Build and Recall have words and nothing due.
const MASTER_DUE = words('master', 5, 'm', DUE_TODAY);
export const ONLY_MASTER = today({ master: MASTER_DUE }, [
  ...[...words('recognise', 3, 'r'), ...words('build', 4, 'b'), ...words('recall', 2, 'c')],
  ...MASTER_DUE,
]);
// Build 5 due and Recall 2 due: Recall's 2 (under 4) join Build's round, the review round before
// them. Recall has 4 more words, not due, so it has words to practise whichever practice may take.
export const JOINED_DUE = {
  build: words('build', 5, 'b', DUE_TODAY),
  recall: words('recall', 2, 'c', DUE_TODAY),
};
const JOINED_CARDS = [
  ...[...words('recognise', 3, 'r'), ...JOINED_DUE.build, ...JOINED_DUE.recall],
  ...words('recall', 4, 'c-later'),
];
export const JOINED = today(JOINED_DUE, JOINED_CARDS);
/** JOINED once Build's round (Recall's 2 with it) is done. */
export const JOINED_DONE = today(JOINED_DUE, JOINED_CARDS, {
  answered: keysOf([...JOINED_DUE.build, ...JOINED_DUE.recall]),
});
/** JOINED once Build's round and one of Recall's 2 are answered: 1 still due in Build. */
export const JOINED_ONE = today(JOINED_DUE, JOINED_CARDS, {
  answered: keysOf([...JOINED_DUE.build, JOINED_DUE.recall[0]]),
});
// Build 5 due and Recall 2 due, and no other word: Recall's only words wait in Build's round, so
// Recall has none to practise (request.md Gate 1 G5, G10).
export const JOINED_ALONE = today(JOINED_DUE, [...JOINED_DUE.build, ...JOINED_DUE.recall]);
// JOINED_ALONE once Build's round is done, Recall's 2 answered and gone up to Master: the day still
// deals them as Recall's (its stored game), but Recall has no word now.
const RISEN = JOINED_DUE.recall.map((card) => word(card.key, 'master'));
export const JOINED_RISEN = today(
  { build: JOINED_DUE.build, recall: RISEN },
  [...JOINED_DUE.build, ...RISEN],
  { answered: keysOf([...JOINED_DUE.build, ...RISEN]) },
);
