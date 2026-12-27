import { baseKeyOf, isReverseKey, openCardsOf } from '../cards/reverse';
import { addDays, localKeyStart } from '../schedule/day';
import { newCapFor, type Goal } from '../schedule/goal';
import { SECONDS, type OwnPace } from '../schedule/pace';
import { byKey, heldBack, newInImportOrder } from '../schedule/queue';
import type { Outcome } from '../schedule/scheduler';
import {
  dayGames,
  stuckFirst,
  learntGap,
  LEVEL_NAMES,
  REVIEW_GAMES,
  reviewGame,
  reviewGames,
  storedGame,
  type ReviewGame,
} from '../schedule/stage';
import { dayKeys, queueKeys, type DayRecord, type StoredCard } from '../storage/db';
import {
  backPool,
  frontGroups,
  gameFor,
  sameKey,
  seededRandom,
  suitsPickWord,
  type FrontGroups,
} from './choice';
import { MATCH_MIN } from './matching';
import type { MixUp } from './mixUps';
import { gapOf } from './gap';
import { suitsSentence, suitsUnscramble } from './unscramble';
import { hasFalseMeaning } from './swipe';
import { liveCards, todayProgress, type Stage } from './session';
import { dayComplete } from './streak';
import type { TodayState } from './todayActions';

/** New words Keep going's Learn more words adds a tap. */
export const LEARN_MORE_SIZE = 5;
/** Words a practice asks at most: Keep going's Practise weak words, and a level's Practise. */
export const PRACTICE_SIZE = 10;
/** Cards Keep going's Review ahead asks a tap. */
export const AHEAD_SIZE = 10;
export type Game =
  | 'choice'
  | 'pick'
  | 'swipe'
  | 'flip'
  | 'unscramble'
  | 'sentence'
  | 'hint'
  | 'gap'
  | 'typing'
  | 'matching';

/** Each game's name, as the round's Next cards and Journey show it. */
export const GAME_NAMES: Record<Game, string> = {
  choice: 'Multiple choice',
  pick: 'Pick the word',
  swipe: 'Swipe true or false',
  flip: 'Flip cards',
  unscramble: 'Spell the word',
  sentence: 'Sentence builder',
  hint: 'Typing with a hint',
  gap: 'Fill the gap',
  typing: 'Typing',
  matching: 'Matching pairs',
};

/** What each game asks, in one line: the Next card shows it, and the puzzle view its own. */
export const STAGE_LINES: Record<Game, string> = {
  choice: 'Pick the answer for each word.',
  pick: 'Tap the word that fits each sentence.',
  // Names the buttons too: VoiceOver's gestures move between elements, so its users can't swipe.
  swipe: 'True or false? Swipe right or left, or tap True or False.',
  flip: 'Turn each card, then say how well you knew it.',
  unscramble: 'Tap the letters to spell the word.',
  sentence: 'Tap the words into order.',
  hint: 'Type the answer. Its first letter and length are shown.',
  gap: 'Type the missing word in each sentence.',
  typing: 'Type the answer for each word.',
  matching: 'Match each word to its answer.',
};

/** The names of new words' stage and of Keep going's rows. */
export const KIND_NAMES = { new: 'New words', extra: 'More new words' } as const;

/** Each game's short name, as round rows list them: "Choice · Pick the word · Swipe". */
export const GAME_SHORT_NAMES: Record<Game, string> = {
  choice: 'Choice',
  pick: 'Pick the word',
  swipe: 'Swipe',
  flip: 'Flip',
  unscramble: 'Spell',
  sentence: 'Sentence',
  hint: 'Hint',
  gap: 'Gap',
  typing: 'Typing',
  matching: 'Matching',
};

/** A stage's name: its game's, or New words for new words shown before their game. */
export const stageName = (stage: Stage): string =>
  stage.intro ? KIND_NAMES.new : GAME_NAMES[stage.game];

/** A round of the day: its stages in play order, their live cards (in that order) and progress. */
export interface TodayRound {
  stages: Stage[];
  cards: StoredCard[];
  done: number;
  total: number;
  /** Cards answered right first time (countsRight). */
  right: number;
  complete: boolean;
  /** Seconds the cards not yet answered might take (SECONDS). */
  estimate: number;
}

/** A new-words stage's game: matching, or the deck's `choice` game when too few for a board. */
const newWordsGame = (choice: Game, cards: number): Game =>
  cards < MATCH_MIN ? choice : 'matching';

/** The games answered by typing. */
export const isTypedGame = (game: Game): game is 'hint' | 'gap' | 'typing' =>
  game === 'hint' || game === 'gap' || game === 'typing';

/** The Recall games: Fill the gap and Sentence builder when the example suits, else the hint. */
const isRecall = (game: Game) => game === 'hint' || game === 'gap' || game === 'sentence';

/** The games answered by placing tiles: Spell the word and Sentence builder. */
export const isTileGame = (game: Game): game is 'unscramble' | 'sentence' =>
  game === 'unscramble' || game === 'sentence';

/** A stage's seconds a card (SECONDS). */
const secondsFor = (stage: Stage): number => {
  if (stage.intro) return SECONDS.new;
  const { game } = stage;
  return isTileGame(game) || isTypedGame(game) ? SECONDS[game] : SECONDS.review;
};

/**
 * A round of these stages over live cards, empty stages dropped, with its progress and estimate:
 * each unanswered review at the user's `pace` for its game (`games`: the day's stored games unless
 * given) when measured, else its stage's seconds; a new word always at its stage's.
 */
function liveRound(
  day: DayRecord,
  lists: Stage[],
  pace: OwnPace = {},
  games = dayGames(day),
): TodayRound {
  const stages = lists.filter((stage) => stage.cards.length > 0);
  const live = stages.flatMap((stage) => stage.cards);
  const seconds = (stage: Stage, key: string) =>
    (stage.intro ? undefined : pace[storedGame(games, key)]) ?? secondsFor(stage);
  const estimate = stages
    .flatMap((stage) => stage.cards.map((card) => ({ stage, key: card.key })))
    .filter(({ key }) => !(key in day.answered))
    .reduce((sum, { stage, key }) => sum + seconds(stage, key), 0);
  return { stages, cards: live, ...todayProgress(day, live), estimate };
}

/** About this share of a round's forward Recognise words swipe (Q6), drawn by day and word. */
const SWIPE_SHARE = 0.5;
/** A round needs this many swipe words: a lone word's two questions would come back to back. */
const SWIPE_MIN = 2;

/**
 * The keys of a round's `recognise` words that swipe: the forward ones drawn into SWIPE_SHARE that
 * have a false meaning among the open words (the list Round draws them from), or none under SWIPE_MIN.
 */
function swipeKeys(dayKey: string, recognise: StoredCard[], cards: StoredCard[]): Set<string> {
  const words = openWords(cards);
  const swipes = recognise.filter(
    (card) =>
      !isReverseKey(card.key) &&
      seededRandom(`${dayKey}|${card.key}|swipe`)() < SWIPE_SHARE &&
      hasFalseMeaning(card, words),
  );
  return new Set(swipes.length >= SWIPE_MIN ? swipes.map((card) => card.key) : []);
}

/** The stored games rounds deal reviews by, in order; 'choice' becomes flip cards for a small deck. */
const REVIEW_STAGES = ['choice', 'unscramble', 'hint', 'typing'] as const satisfies ReviewGame[];

/**
 * The stages a round plays, in order; a review joins the stage of the game playedGames gives it. A
 * Recognise review plays multiple choice, Pick the word or Swipe (the last Recognise game, as the
 * design has it); a Build review Spell the word or (no puzzle) multiple choice; a Recall review
 * Sentence builder, Fill the gap or the hint game (Sentence builder first, as the easiest).
 */
const PLAYED_STAGES: Game[] = [
  'choice',
  'pick',
  'swipe',
  'unscramble',
  'sentence',
  'hint',
  'gap',
  'typing',
];

/**
 * The game a card plays on `dayKey`, from its card as it is now (it may have been edited today, even
 * mid-round): a card of a Pick the word stage (`pick`) plays it while its example holds its word
 * and its deck has the words (suitsPickWord, from `fronts`), else multiple choice; a `choice` stays
 * itself, as Build cards without a puzzle, new words and Practice ask it; a Build review plays Spell
 * the word (unscramble), or multiple choice when its word (front) makes no puzzle; a Recall review plays Fill the gap (its example holds its word) or
 * Sentence builder (its example suits), one picked for the day when both fit, else the hint game.
 * A back-to-front card plays neither sentence game nor Spell the word. Rounds use it to stage
 * reviews, and Round again per question, since an edit doesn't rebuild the stages.
 */
export function playedGame(
  game: Game,
  card: StoredCard | undefined,
  dayKey: string,
  fronts: FrontGroups,
): Game {
  if (!card) return game;
  // The example is in the word's language, so a back-to-front card plays no sentence game; nor
  // Spell the word, which would deal the word its forward card spells.
  const forward = !isReverseKey(card.key);
  if (game === 'pick') return forward && suitsPickWord(card, fronts) ? 'pick' : 'choice';
  if (game === 'unscramble')
    return forward && suitsUnscramble(card.front) ? 'unscramble' : 'choice';
  if (isRecall(game)) return forward ? recallGame(card, dayKey) : 'hint';
  return game;
}

/**
 * A forward Recall card's game: whichever of Fill the gap and Sentence builder its example suits,
 * picked by day and card when both do (fixed all day, so a round's stage and its question agree),
 * else the hint.
 */
function recallGame(card: StoredCard, dayKey: string): Game {
  const fits: Game[] = [];
  if (gapOf(card)) fits.push('gap');
  if (suitsSentence(card.example)) fits.push('sentence');
  if (fits.length < 2) return fits[0] ?? 'hint';
  return fits[Math.floor(seededRandom(`${dayKey}|${card.key}|recall`)() * fits.length)];
}

/**
 * Each review's game today: `swiping` ones Swipe, the rest playedGame of their game (`games`: the
 * day's stored games unless given), a Recognise review asked as Pick the word (which playedGame
 * turns into choice when it can't). Worked out once per review: every stage filters them all, and
 * suitsPickWord may scan the deck.
 */
function playedGames(
  day: DayRecord,
  reviewed: StoredCard[],
  swiping: Set<string>,
  fronts: FrontGroups,
  games = dayGames(day),
): Map<string, Game> {
  const asked = (game: ReviewGame): Game => (game === 'choice' ? 'pick' : game);
  return new Map(
    reviewed.map((card) => [
      card.key,
      swiping.has(card.key)
        ? 'swipe'
        : playedGame(asked(storedGame(games, card.key)), card, day.day, fronts),
    ]),
  );
}

/**
 * `reviewed` staged by their `played` game, in PLAYED_STAGES order (empty stages kept), each stage's
 * stuck words first.
 */
const reviewStages = (reviewed: StoredCard[], played: Map<string, Game>, choice: Game): Stage[] =>
  PLAYED_STAGES.map((stage) => ({
    game: stage === 'choice' ? choice : stage,
    cards: stuckFirst(
      reviewed.filter((card) => played.get(card.key) === stage),
      (card) => card,
    ),
  }));

/** A round of the day by level, easiest first; Sort is the Recognise level's Swipe words. */
export type RoundLevel = 'new' | 'recognise' | 'sort' | 'build' | 'recall' | 'master';

/** A level a review can be at: every round level but New words and Sort (Recognise's Swipe words). */
export type ReviewLevel = Exclude<RoundLevel, 'new' | 'sort'>;

/** A round of the day by level (levelRounds): a merged round has the level of the one it joined. */
export interface LevelRound extends TodayRound {
  level: RoundLevel;
}

const [, RECOGNISE, BUILD, RECALL, MASTER] = LEVEL_NAMES;
/** Each level's round name, on its row and Round's line and result. */
export const ROUND_NAMES: Record<RoundLevel, string> = {
  new: KIND_NAMES.new,
  recognise: RECOGNISE,
  sort: 'Sort',
  build: BUILD,
  recall: RECALL,
  master: MASTER,
};

/** The round each stored game's reviews are dealt to: a review's stored game is its level. */
const GAME_LEVELS: Record<ReviewGame, ReviewLevel> = {
  choice: 'recognise',
  unscramble: 'build',
  hint: 'recall',
  typing: 'master',
};
/** The review levels, easiest first: Today lists a row for each, every day. */
const REVIEW_LEVELS = REVIEW_STAGES.map((game) => GAME_LEVELS[game]);
/** Recognise splits into Recognise and Sort (its Swipe words) over this many cards (Q5). */
const SORT_SPLIT_OVER = 15;
/** A review round under this many cards joins the one before it (the first joins the next). */
const LEVEL_ROUND_MIN = 4;

/** A review round's level and its live cards, before staging. */
interface LevelGroup {
  level: RoundLevel;
  cards: StoredCard[];
}

/**
 * Review rounds under LEVEL_ROUND_MIN cards (answered ones count, so nothing regroups as you
 * answer) join the round before them, skipping Sort, which keeps to Swipe words; a small first
 * round joins the next. Merged in level order, and the receiving round's level stays.
 */
function mergeSmall(groups: LevelGroup[]): LevelGroup[] {
  const merged: LevelGroup[] = [];
  for (const group of groups) {
    const last = merged.filter((earlier) => earlier.level !== 'sort').at(-1);
    if (last && group.cards.length < LEVEL_ROUND_MIN) last.cards = [...last.cards, ...group.cards];
    else merged.push({ ...group });
  }
  const [first, next] = merged;
  // Never into Sort: Sort only follows a Recognise round of LEVEL_ROUND_MIN or more.
  if (next && first.cards.length < LEVEL_ROUND_MIN) {
    next.cards = [...first.cards, ...next.cards];
    merged.shift();
  }
  return merged;
}

/**
 * Today's rounds by level, easiest first: New words, then a round per review level with cards
 * (Recognise, Sort, Build, Recall, Master). Reviews are dealt by their stored game, fixed with the
 * day, and staged by the game they play now. Recognise over SORT_SPLIT_OVER cards splits into
 * Recognise (multiple choice, Pick the word) and Sort (its Swipe words) when each has
 * LEVEL_ROUND_MIN cards; else it is one round that ends with Swipe. Small review rounds merge
 * (mergeSmall); New words never does. Both directions take part: a back-to-front Recognise card
 * never swipes, so it stays out of Sort. Rounds are sized from live cards, so an archive, a pause,
 * a re-key or an edit can regroup them between rounds; answers are by card, so nothing is lost.
 * Estimates time reviews at the user's `pace` (liveRound).
 */
export function levelRounds(day: DayRecord, cards: StoredCard[], pace: OwnPace = {}): LevelRound[] {
  const games = dayGames(day);
  const choice = gameFor(backPool(cards));
  const fronts = frontGroups(cards);
  const dealt = (game: ReviewGame) =>
    liveCards(
      day.reviews.filter((key) => storedGame(games, key) === game),
      cards,
    );
  const recognise = dealt('choice');
  // Drawn over the whole level, answered words included, so Stop and Continue don't regroup.
  const swiping = swipeKeys(day.day, recognise, cards);
  const sort = recognise.filter((card) => swiping.has(card.key));
  const rest = recognise.filter((card) => !swiping.has(card.key));
  // Both parts big enough to stand alone, so Sort never takes multiple choice from a small rest.
  const split =
    recognise.length > SORT_SPLIT_OVER && Math.min(sort.length, rest.length) >= LEVEL_ROUND_MIN;
  const levels: LevelGroup[] = [
    { level: 'recognise', cards: split ? rest : recognise },
    { level: 'sort', cards: split ? sort : [] },
    // Every other stored game, in order: a game added to REVIEW_STAGES gets its round too.
    ...REVIEW_STAGES.filter((game) => game !== 'choice').map((game) => ({
      level: GAME_LEVELS[game],
      cards: dealt(game),
    })),
  ];
  const groups = levels.filter((group) => group.cards.length > 0);
  const played = playedGames(
    day,
    groups.flatMap((group) => group.cards),
    swiping,
    fronts,
  );
  const newWords = liveCards(day.newCards, cards);
  const fresh: LevelRound = {
    level: 'new',
    ...liveRound(day, [
      { game: newWordsGame(choice, newWords.length), cards: newWords, intro: true },
    ]),
  };
  return [
    fresh,
    ...mergeSmall(groups).map((group) => ({
      level: group.level,
      ...liveRound(day, reviewStages(group.cards, played, choice), pace),
    })),
  ].filter((round) => round.cards.length > 0);
}

/** The open words at `level` now (their review game's level), hardest first as weakCards orders
 * them: forward, unarchived and reviewed only. */
function wordsAt(open: StoredCard[], level: ReviewLevel): StoredCard[] {
  const words = open.filter((card) => GAME_LEVELS[reviewGame(card)] === level);
  return weakCards(words, words.length);
}

/**
 * The words with a card (either direction) still waiting in today's rounds for an answer: live in
 * `open` as levelRounds reads them, so a reverse card left in the day after Back to front is
 * switched off holds no word back.
 */
const waitingWords = (day: DayRecord, open: StoredCard[]): Set<string> =>
  new Set(
    liveCards(
      dayKeys(day).filter((key) => !(key in day.answered)),
      open,
    ).map((card) => baseKeyOf(card.key)),
  );

/**
 * The open words at `level` (wordsAt) less any still waiting in the day (waitingWords), so practice
 * never shows a due card's pair before its review. A Practise row's words; practice plays the first
 * PRACTICE_SIZE.
 */
export function levelWords(day: DayRecord, open: StoredCard[], level: ReviewLevel): StoredCard[] {
  const waiting = waitingWords(day, open);
  return wordsAt(open, level).filter((card) => !waiting.has(card.key));
}

/**
 * A row of Today's rounds card: one of the day's rounds (its index in levelRounds; a review level's
 * done round with its level's words to practise), a review level with no round of its own and its
 * words to practise (none while every one waits in the day), or a level with no open words.
 * `joined`: the level's due cards sit in another level's round (mergeSmall), `left` of them not yet
 * answered.
 */
export type TodayRow =
  | { kind: 'round'; index: number; practise?: { level: ReviewLevel; words: StoredCard[] } }
  | {
      kind: 'practise';
      level: ReviewLevel;
      words: StoredCard[];
      joined?: { into: RoundLevel; left: number };
    }
  | { kind: 'empty'; level: ReviewLevel };

/** The words a row's Practise plays: a practise row's, a done review round's; none for the rest. */
export const practiceWords = (row: TodayRow): StoredCard[] =>
  (row.kind === 'practise' && row.words) || (row.kind === 'round' && row.practise?.words) || [];

/**
 * Today's rows in level order, whatever is queued: New words' round, then each review level's
 * round (Recognise's followed by Sort's), or, for a level with none, its practise row (levelWords;
 * `joined` when its due cards joined another round, read from the day's stored games, so a chain of
 * joins is followed too), else an empty row. Empty only with no open words at the level: a joined
 * level's cards, or words held out while they wait, are still there.
 */
export function todayRows(day: DayRecord, rounds: LevelRound[], open: StoredCard[]): TodayRow[] {
  const games = dayGames(day);
  const reviews = new Set(day.reviews);
  // The level the day dealt a review to (its stored game), not the level it is at now.
  const dealtTo = (card: StoredCard) =>
    reviews.has(card.key) ? GAME_LEVELS[storedGame(games, card.key)] : undefined;
  const roundRows = (level: RoundLevel): TodayRow[] =>
    rounds.flatMap((round, index) => (round.level === level ? [{ kind: 'round', index }] : []));
  // A review level's own round; once done, its row offers the level's practice.
  const ownRows = (level: ReviewLevel): TodayRow[] =>
    rounds.flatMap((round, index) => {
      if (round.level !== level) return [];
      if (!round.complete) return [{ kind: 'round', index }];
      return [{ kind: 'round', index, practise: { level, words: levelWords(day, open, level) } }];
    });
  const levelRow = (level: ReviewLevel): TodayRow => {
    const words = levelWords(day, open, level);
    const into = rounds.find((round) => round.cards.some((card) => dealtTo(card) === level));
    // Empty only with no open words at all: words held out while they wait are still the level's.
    if (!into) {
      const empty = words.length === 0 && wordsAt(open, level).length === 0;
      return empty ? { kind: 'empty', level } : { kind: 'practise', level, words };
    }
    const left = into.cards.filter(
      (card) => dealtTo(card) === level && !(card.key in day.answered),
    ).length;
    return { kind: 'practise', level, words, joined: { into: into.level, left } };
  };
  return [
    ...roundRows('new'),
    ...REVIEW_LEVELS.flatMap((level) => {
      const own = ownRows(level);
      const sort = level === 'recognise' ? roundRows('sort') : [];
      return [...(own.length > 0 ? own : [levelRow(level)]), ...sort];
    }),
  ];
}

/**
 * Keep going's extra rounds, one per stored list, played as New words rounds. Their own index
 * space: they aren't today's rounds, so the ring, the streak and "Day complete!" never see them.
 */
export function keepGoingRounds(day: DayRecord, cards: StoredCard[]): TodayRound[] {
  const choice = gameFor(backPool(cards));
  return (day.extraRounds ?? [])
    .map((keys) => liveCards(keys, cards))
    .map((live) =>
      liveRound(day, [{ game: newWordsGame(choice, live.length), cards: live, intro: true }]),
    )
    .filter((round) => round.cards.length > 0);
}

/**
 * Review ahead's round over `keys` (picked from aheadCards on the tap): their live cards, each
 * dealt the review game of its level now (reviewGames, the table a day's reviews are dealt by when
 * the day is built), staged as a day round stages its reviews, stuck words first. No Swipe: that is
 * drawn over a day's Recognise level. The games stay in memory; nothing about the round is stored.
 * Estimates each unanswered card at the user's `pace` for its game.
 */
export function aheadRound(
  day: DayRecord,
  cards: StoredCard[],
  keys: string[],
  pace: OwnPace = {},
): TodayRound {
  const live = liveCards(keys, cards);
  const games = reviewGames(keys, live);
  const played = playedGames(day, live, new Set(), frontGroups(cards), games);
  return liveRound(day, reviewStages(live, played, gameFor(backPool(cards))), pace, games);
}

/**
 * Overdue cards waiting for a later day's catch-up (heldBack): due before `day` began and not in
 * it. 0 for a day built before the catch-up cap, which took every overdue card.
 */
export const catchUpLeft = (day: DayRecord, cards: StoredCard[]): number =>
  heldBack(cards, localKeyStart(day.day), new Set(dayKeys(day)));

/**
 * Keep going's next words: the first `size` new cards in import order that today hasn't taken
 * (not in the queue or an extra round); none while overdue cards wait (catchUpLeft). Never a
 * reverse card: one joins only a day's queue, from the day after its word is met. The one rule
 * for the button's count, the round added, raising New per day and a known word's replacement.
 */
export function nextExtraKeys(day: DayRecord, cards: StoredCard[], size: number): string[] {
  if (catchUpLeft(day, cards) > 0) return [];
  return waitingNew(day, cards)
    .filter((card) => !isReverseKey(card.key))
    .slice(0, size)
    .map((card) => card.key);
}

/**
 * The new cards in import order that today hasn't taken (not in its queue or an extra round),
 * reverse cards included, as a day's queue would take them.
 */
export function waitingNew(day: DayRecord, cards: StoredCard[]): StoredCard[] {
  const taken = new Set(dayKeys(day));
  return newInImportOrder(cards).filter((card) => !taken.has(card.key));
}

/** The new words `goal` leaves room for after a stored day's reviews, timed by their games at `pace`. */
export const goalCap = (day: DayRecord, goal: Goal, pace: OwnPace): number =>
  newCapFor(day.reviews, dayGames(day), goal, pace);

/** Why today has the new words it has: the New words row's reason (newWordsWhy). */
export type NewWordsWhy = 'fits' | 'reviewsFill' | 'catchingUp';

/** The reason new words wait while overdue cards wait for a catch-up share. */
export const NEW_WORDS_WAIT = "New words wait until you've caught up";

/**
 * Why today has the new words it has under `goal`: 'fits' while they fit what its reviews leave of
 * the goal; 'catchingUp' or 'reviewsFill' when words wait but the day has none. Undefined when there
 * is nothing true to say: words a shorter goal no longer fits, a live Keep going round (it shows
 * more new words below), no word waiting (running out is the decks' to say), or cards imported
 * after the day was built (they wait for tomorrow).
 */
export function newWordsWhy(
  day: DayRecord,
  cards: StoredCard[],
  goal: Goal,
  pace: OwnPace,
): NewWordsWhy | undefined {
  if (day.newCards.length > 0) {
    const cap = goalCap(day, goal, pace);
    return cap > 0 && goalWords(day, cards) <= cap ? 'fits' : undefined;
  }
  const keepGoing = (day.extraRounds ?? []).some((keys) => liveCards(keys, cards).length > 0);
  if (keepGoing || waitingNew(day, cards).length === 0) return undefined;
  if (catchUpLeft(day, cards) > 0) return 'catchingUp';
  return goalCap(day, goal, pace) === 0 ? 'reviewsFill' : undefined;
}

/** Today's new words: its own and Keep going's, in that order. */
const newWordKeys = (day: DayRecord): string[] => [
  ...day.newCards,
  ...(day.extraRounds ?? []).flat(),
];

/** Test it first: the day's first this many known words free their place for the next one (D3). */
export const KNOWN_REPLACED_MAX = 10;

/** Whether an answer frees its new word's place: "knew it already", from Test it first. */
export const freesPlace = (outcome: Outcome | undefined): boolean => outcome === 'alreadyKnown';

// A forward word answered "knew it already": a new reverse card skips Test it first (D3).
const isKnownWord = (day: DayRecord, key: string): boolean =>
  !isReverseKey(key) && freesPlace(day.answered[key]);

const knownCount = (day: DayRecord, keys = newWordKeys(day)): number =>
  keys.filter((key) => isKnownWord(day, key)).length;

/** The places known words freed today: one each for the day's first KNOWN_REPLACED_MAX. */
export const placesFreed = (day: DayRecord): number =>
  Math.min(knownCount(day), KNOWN_REPLACED_MAX);

/**
 * Today's own new words its goal took: its live words (archived and paused ones are gone) less the
 * places the known words among them freed.
 */
const goalWords = (day: DayRecord, cards: StoredCard[]): number => {
  const live = liveCards(day.newCards, cards).map((card) => card.key);
  return live.length - Math.min(knownCount(day, live), KNOWN_REPLACED_MAX);
};

/**
 * Test it first: `day`, which holds the answer to `key`, after a known new word frees its place.
 * Among the day's first KNOWN_REPLACED_MAX known words, the next new word in import order
 * (nextExtraKeys) joins the list `key` is in: today's new words or its Keep going round. Any other
 * answer, a review or reverse card, a later known word or no word to take the place: `day` itself.
 */
export function withKnownReplaced(day: DayRecord, key: string, cards: StoredCard[]): DayRecord {
  const inNewCards = day.newCards.includes(key);
  const round = (day.extraRounds ?? []).findIndex((keys) => keys.includes(key));
  const frees = isKnownWord(day, key) && (inNewCards || round >= 0);
  if (!frees || knownCount(day) > KNOWN_REPLACED_MAX) return day;
  const [next] = nextExtraKeys(day, cards, 1);
  if (next === undefined) return day;
  if (inNewCards) return { ...day, newCards: [...day.newCards, next] };
  const extraRounds = (day.extraRounds ?? []).map((keys, i) =>
    i === round ? [...keys, next] : keys,
  );
  return { ...day, extraRounds };
}

/**
 * Today with its new-word cap raised to `cap` (a longer goal, or a reopened deck): the next new
 * words in import order, up to the cap counting Keep going's (less the places known words freed),
 * join today's new words, or come as one more extra round on a finished day, so the day stays
 * ticked (a day with nothing in its queue isn't finished: it takes them as its New words). A lower
 * cap, overdue cards still waiting or no word left returns `day` itself.
 */
export function withNewCap(day: DayRecord, cards: StoredCard[], cap: number): DayRecord {
  const taken = newWordKeys(day).length - placesFreed(day);
  if (cap <= taken) return day;
  const keys = nextExtraKeys(day, cards, cap - taken);
  if (keys.length === 0) return day;
  // Today shows rows, and so extra rows, only when its queue has a live card.
  if (dayComplete(day, cards) && liveCards(queueKeys(day), cards).length > 0) {
    return { ...day, extraRounds: [...(day.extraRounds ?? []), keys] };
  }
  const open = { ...day, newCards: [...day.newCards, ...keys] };
  // A day ticked with none of its own cards answered was ticked for having nothing to do: these
  // words are its to do (Review ahead's answers are outside its lists). One the user finished (its
  // cards since archived) keeps the tick it earned.
  if (!dayKeys(day).some((key) => key in day.answered)) delete open.complete;
  return open;
}

/** The index (in keepGoingRounds) of the first extra round still to finish, or -1. */
export const openExtraRound = (day: DayRecord, cards: StoredCard[]): number =>
  keepGoingRounds(day, cards).findIndex((round) => !round.complete);

/**
 * New words answered today, from the day's own list and Keep going's, each counted once; a new
 * reverse card is no new word. Day complete calls them "met today"; in code, learnt means a 21-day
 * gap.
 */
export const newWordsAnswered = (day: DayRecord): number =>
  new Set(newWordKeys(day).filter((key) => key in day.answered && !isReverseKey(key))).size;

/** Keep going offers something (new words or practice) only while no extra round is open. */
export const keepGoingOpen = (day: DayRecord, cards: StoredCard[]): boolean =>
  openExtraRound(day, cards) === -1;

/**
 * The words Keep going adds now: none while an extra round is still open (finish it first), else
 * nextExtraKeys. The one rule for the card's offer and for what addExtraRound stores.
 */
export const keepGoingPick = (day: DayRecord, cards: StoredCard[], size: number): string[] =>
  keepGoingOpen(day, cards) ? nextExtraKeys(day, cards, size) : [];

/**
 * Review ahead can take `card` on `day`: it is due from the day's start to the end of the day
 * after (key arithmetic, so a clock change can't shift it), outside the day's lists and not
 * answered (a miss today is due tomorrow and is never rated twice in a day). Overdue cards are
 * catch-up's. Archived cards are left out by the offer (aheadCards), not here, so one archived in
 * another tab mid-round still saves.
 */
export function isAhead(day: DayRecord, card: StoredCard): boolean {
  const due = card.schedule?.due;
  return (
    due !== undefined &&
    due >= localKeyStart(day.day) &&
    due < localKeyStart(addDays(day.day, 2)) &&
    !dayKeys(day).includes(card.key) &&
    !(card.key in day.answered)
  );
}

/** The open `cards` Review ahead offers on `day`: ahead (isAhead), not archived, soonest due first,
 * ties by key. */
export const aheadCards = (day: DayRecord, cards: StoredCard[]): StoredCard[] =>
  cards
    .filter((card) => !card.archived && isAhead(day, card))
    .sort((a, b) => a.schedule!.due - b.schedule!.due || byKey(a, b));

/**
 * Today has cards and every one is answered: the checklist's "Day complete!". Every round is then
 * done too.
 */
export function roundsComplete(day: DayRecord, cards: StoredCard[]): boolean {
  const live = liveCards([...day.reviews, ...day.newCards], cards);
  return live.length > 0 && todayProgress(day, live).complete;
}

/** The cards the open day reads: every card but a paused deck's, with reverses (openCardsOf). */
export const openCards = (state: Extract<TodayState, { status: 'ready' }>): StoredCard[] =>
  openCardsOf(state.cards, state.paused ?? [], state.reverseDecks ?? []);

/** The open cards' words, forward and not archived: where a swipe stage's false meanings come from. */
const openWords = (open: StoredCard[]): StoredCard[] =>
  open.filter((card) => !card.archived && !isReverseKey(card.key));

/**
 * A round's answer options from the stored words: both directions' (Round's pool and fronts), and
 * the open words a swipe stage draws false meanings from, the same list its staging checks.
 */
const poolsOf = (state: Extract<TodayState, { status: 'ready' }>) => ({
  pool: backPool(state.cards),
  fronts: frontGroups(state.cards),
  words: openWords(openCards(state)),
});

/** A round Today runs, with its day and pools; `title` names it ("Recognise", "Review ahead"). */
export type RunningRound = { day: DayRecord; round: TodayRound; title?: string } & ReturnType<
  typeof poolsOf
>;

/**
 * The round to run, its day and the deck's distinct backs (the whole active deck, not the round,
 * so a short round still has distractors), or undefined when the state isn't ready, has no day, or `index`
 * is out of range (a reload landing just after Start can leave fewer rounds).
 */
export function roundAt(state: TodayState | undefined, index: number): RunningRound | undefined {
  if (state?.status !== 'ready' || !state.day) return undefined;
  const round = levelRounds(state.day, openCards(state), state.pace)[index];
  return round && { day: state.day, round, title: ROUND_NAMES[round.level], ...poolsOf(state) };
}

/** Misses after a word's first answer (schedule.lapses) that make it slipping. */
export const SLIP_LAPSES = 2;

/** Reviewed words, not archived; never reverse cards. */
const reviewedWords = (cards: StoredCard[]) =>
  cards.filter((card) => !card.archived && card.schedule && !isReverseKey(card.key));

/**
 * The words that keep slipping: missed SLIP_LAPSES or more times after their first answer, and
 * not learnt since (last gap under 21 days). Stats lists them; Practise weak words starts with
 * them. Most slips first (ties: least stable, then key).
 */
export function slippingWords(cards: StoredCard[]): StoredCard[] {
  return reviewedWords(cards)
    .filter(
      ({ schedule }) =>
        schedule!.lapses >= SLIP_LAPSES && !learntGap(schedule!.lastReview, schedule!.due),
    )
    .sort(
      (a, b) =>
        b.schedule!.lapses - a.schedule!.lapses ||
        a.schedule!.stability - b.schedule!.stability ||
        byKey(a, b),
    );
}

/**
 * The words to practise, at most `size`: the slipping words, then the other reviewed words least
 * stable first (ties: most lapses, then key). Words answered today count too; practice saves
 * nothing.
 */
export function weakCards(cards: StoredCard[], size: number): StoredCard[] {
  const slipping = slippingWords(cards);
  const slipped = new Set(slipping);
  const rest = reviewedWords(cards)
    .filter((card) => !slipped.has(card))
    .sort(
      (a, b) =>
        a.schedule!.stability - b.schedule!.stability ||
        b.schedule!.lapses - a.schedule!.lapses ||
        byKey(a, b),
    );
  return [...slipping, ...rest].slice(0, size);
}

/**
 * Review ahead's round over `keys` (aheadRound) from the open cards, the ones its tile counted, with
 * its day and pools; undefined before load, with no day, or with no live card.
 */
export function aheadRoundAt(
  state: TodayState | undefined,
  keys: string[],
): RunningRound | undefined {
  if (state?.status !== 'ready' || !state.day) return undefined;
  const round = aheadRound(state.day, openCards(state), keys, state.pace);
  return round.cards.length > 0
    ? { day: state.day, round, title: 'Review ahead', ...poolsOf(state) }
    : undefined;
}

/**
 * A level's practice: up to PRACTICE_SIZE of its words (levelWords) from the open cards, as Review
 * ahead's round over them (aheadRoundAt), titled "<Level> practice" ("Recall practice"); undefined
 * before load, with no day, or with no word to practise. Played as practice, it saves nothing.
 */
export function levelPracticeAt(
  state: TodayState | undefined,
  level: ReviewLevel,
): RunningRound | undefined {
  if (state?.status !== 'ready' || !state.day) return undefined;
  const keys = levelWords(state.day, openCards(state), level)
    .slice(0, PRACTICE_SIZE)
    .map((card) => card.key);
  const ahead = aheadRoundAt(state, keys);
  return ahead && { ...ahead, title: `${ROUND_NAMES[level]} practice` };
}

/** A practice round over today's weak words, or undefined before load or with none. */
export function practiceAt(state: TodayState | undefined, size: number) {
  if (state?.status !== 'ready' || !state.day) return undefined;
  const cards = weakCards(openCards(state), size);
  return cards.length > 0 ? { day: state.day, cards, ...poolsOf(state) } : undefined;
}

/** Words you mix up's round: one Multiple choice stage over the pairs' words. */
export const mixUpStages = (words: StoredCard[]): Stage[] => [{ game: 'choice', cards: words }];

/**
 * What Words you mix up asks of `pairs` (mixUps) among the `open` cards: the pairs it keeps (both
 * words still open and not archived, as they are now, since pairs are held until the next read;
 * and differing in meaning and in word, so the partner's meaning is a wrong option and the
 * question can be told apart), their words once each in pair order, and
 * each word's partners' meanings in pair order (the options to deal it). Its tile and round read it.
 */
export function mixUpRound(pairs: MixUp[], open: StoredCard[]) {
  const byKey = new Map(open.map((card) => [card.key, card]));
  const kept: MixUp[] = [];
  const partners: Record<string, string[]> = {};
  for (const { words, picks } of pairs) {
    const [a, b] = words.map((word) => byKey.get(word.key));
    if (!a || !b || a.archived || b.archived) continue;
    if (sameKey(a.back) === sameKey(b.back) || sameKey(a.front) === sameKey(b.front)) continue;
    kept.push({ words: [a, b], picks });
    (partners[a.key] ??= []).push(b.back);
    (partners[b.key] ??= []).push(a.back);
  }
  const cards = [...new Set(kept.flatMap((pair) => pair.words))];
  return { pairs: kept, cards, partners };
}

/**
 * Words you mix up's round over the tile's `pairs` (mixUpRound over the open cards), with its day
 * and pools; undefined before load, with no day, or with no pair it keeps.
 */
export function mixUpsAt(state: TodayState | undefined, pairs: MixUp[]) {
  if (state?.status !== 'ready' || !state.day) return undefined;
  const { cards, partners } = mixUpRound(pairs, openCards(state));
  return cards.length > 0 ? { day: state.day, cards, partners, ...poolsOf(state) } : undefined;
}

/** An extra round to run, as roundAt gives a day's round, or undefined (see roundAt). */
export function extraRoundAt(
  state: TodayState | undefined,
  index: number,
): RunningRound | undefined {
  if (state?.status !== 'ready' || !state.day) return undefined;
  const round = keepGoingRounds(state.day, openCards(state))[index];
  return round && { day: state.day, round, ...poolsOf(state) };
}

/**
 * The round to do now, its circle ringed coral on Today: the first one part-way through, else the
 * first not done; none once every round is done.
 */
export function nowRound(rounds: TodayRound[]): number | undefined {
  const started = rounds.findIndex((round) => round.done > 0 && !round.complete);
  if (started >= 0) return started;
  const open = rounds.findIndex((round) => !round.complete);
  return open >= 0 ? open : undefined;
}

/** Seconds as the whole minutes Today shows: rounded up, so a short round never reads 0 min. */
export const estimateMinutes = (seconds: number): number => Math.ceil(seconds / 60);

/** Whole minutes a round's unanswered cards might take, rounded up: its row's "2 min". */
export const roundMinutes = (round: TodayRound): number => estimateMinutes(round.estimate);

/** `game`'s own pace, when it's a game OwnPace measures (a stored review game). */
const paceFor = (pace: OwnPace, game: Game): number | undefined =>
  (REVIEW_GAMES as readonly Game[]).includes(game) ? pace[game as ReviewGame] : undefined;

/**
 * Seconds `stages` might take (practice's, Words you mix up's): every card at the user's `pace` for
 * its stage's game when measured, else the stage's guess. Re-asks aren't counted.
 */
export const stageSeconds = (stages: Stage[], pace: OwnPace): number =>
  stages.reduce(
    (sum, stage) => sum + stage.cards.length * (paceFor(pace, stage.game) ?? secondsFor(stage)),
    0,
  );

/** The cards left in `rounds`: the Today line's "N cards left". */
export const cardsLeft = (rounds: TodayRound[]): number =>
  rounds.reduce((sum, round) => sum + round.total - round.done, 0);

/** The app icon's number for a day: its cards left, as the Today line counts them; 0 (no number)
 * with no day. The one rule Today's load and each answer's refresh both read. */
export const badgeCount = (day: DayRecord | undefined, open: StoredCard[]): number =>
  day ? cardsLeft(levelRounds(day, open)) : 0;

/** The day's minutes left: its rounds' seconds summed, then rounded up once, so three short rows
 * don't add a minute each (the line can't read 16 min under "Fits your 15-min goal"). */
export const minutesLeft = (rounds: TodayRound[]): number =>
  estimateMinutes(rounds.reduce((sum, round) => sum + round.estimate, 0));
