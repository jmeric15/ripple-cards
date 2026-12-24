import { isReverseKey, openCardsOf } from '../cards/reverse';
import { localKeyStart } from '../schedule/day';
import { backlogged, byKey, heldBack, newInImportOrder } from '../schedule/queue';
import { dayGames, learntGap, type ReviewGame } from '../schedule/stage';
import { dayKeys, queueKeys, type DayRecord, type StoredCard } from '../storage/db';
import {
  backPool,
  frontGroups,
  gameFor,
  seededRandom,
  suitsPickWord,
  type FrontGroups,
} from './choice';
import { MATCH_MIN } from './matching';
import { gapOf } from './gap';
import { suitsSentence, suitsUnscramble } from './unscramble';
import { hasFalseMeaning } from './swipe';
import { liveCards, todayProgress, type Stage } from './session';
import { dayComplete } from './streak';
import type { TodayState } from './todayActions';

/** Words in a Keep going round: Learn new words, and Practise weak words. */
export const KEEP_GOING_SIZE = 10;
/** Today is shared over at most this many rounds, ... */
const MAX_ROUNDS = 3;
/** ... each of about this many cards or more. */
const ROUND_MIN = 10;
/** A cheap guess at a card's seconds, by stage: rows show it only from ESTIMATE_MIN_SECONDS. */
const SECONDS = {
  review: 8,
  unscramble: 12,
  sentence: 15,
  hint: 12,
  gap: 15,
  typing: 15,
  new: 20,
} as const;
export const ESTIMATE_MIN_SECONDS = 300;

/** Splits `items` into `count` rounds, sizes within one, larger first. */
function splitInto<T>(items: T[], count: number): T[][] {
  const base = Math.floor(items.length / count);
  const larger = items.length % count;
  const rounds: T[][] = [];
  let start = 0;
  for (let i = 0; i < count; i++) {
    const length = base + (i < larger ? 1 : 0);
    rounds.push(items.slice(start, start + length));
    start += length;
  }
  return rounds;
}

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

/** Each game's short name, as round rows list them: "Choice · Typing · New". */
export const GAME_SHORT_NAMES: Record<Game, string> = {
  choice: 'Choice',
  pick: 'Pick',
  swipe: 'Swipe',
  flip: 'Flip',
  unscramble: 'Spell',
  sentence: 'Sentence',
  hint: 'Hint',
  gap: 'Gap',
  typing: 'Typing',
  matching: 'Matching',
};

/** A stage's short name on a round row: its game's, or New for new words shown before their game. */
export const stageShortName = (stage: Stage): string =>
  stage.intro ? 'New' : GAME_SHORT_NAMES[stage.game];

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

/** A round of the day's name, on its row, the Start button and its result: "Round 2". */
export const roundName = (n: number) => `Round ${n}`;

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

/** A round of these stages over live cards, empty stages dropped, with its progress and estimate. */
function liveRound(day: DayRecord, lists: Stage[]): TodayRound {
  const stages = lists.filter((stage) => stage.cards.length > 0);
  const live = stages.flatMap((stage) => stage.cards);
  const estimate = stages.reduce(
    (sum, stage) =>
      sum + secondsFor(stage) * stage.cards.filter((card) => !(card.key in day.answered)).length,
    0,
  );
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

/** A review's stored game; a day without one for it plays multiple choice. */
const storedGame = (games: Record<string, ReviewGame>, key: string): ReviewGame =>
  games[key] ?? 'choice';

/** The stored games rounds deal reviews by, in order; 'choice' becomes flip cards for a small deck. */
const REVIEW_STAGES = ['choice', 'unscramble', 'hint', 'typing'] as const satisfies ReviewGame[];

/**
 * The stages a round plays, in order, each with the stored games whose cards may play it: a
 * Recognise review plays multiple choice, Pick the word or Swipe (last: the design's Sort
 * comes after Recognise);
 * a Build review Spell the word or (no
 * puzzle) multiple choice; a Recall review Sentence builder, Fill the gap or the hint game
 * (Sentence builder first, as the easiest). Pick the word takes stored `choice` because roundOf
 * asks it as `pick` (`asked`), and Swipe because roundOf draws it (`swipeKeys`): edit both.
 */
const PLAYED_STAGES: [Game, ReviewGame[]][] = [
  ['choice', ['choice', 'unscramble']],
  ['pick', ['choice']],
  ['swipe', ['choice']],
  ['unscramble', ['unscramble']],
  ['sentence', ['hint']],
  ['hint', ['hint']],
  ['gap', ['hint']],
  ['typing', ['typing']],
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
 * Today's rounds: the stored queue shared over up to MAX_ROUNDS rounds of about ROUND_MIN cards or
 * more. New words go in blocks of at least MATCH_MIN (a matching board) to the last rounds, then
 * reviews, in stored stage order (multiple choice, unscramble, hint, typing), go one at a time to the round with the fewest cards so
 * far (ties: the earliest). Each round plays multiple choice (flip cards under 4 distinct backs),
 * Pick the word, Swipe, unscramble, Sentence builder, hint, Fill the gap, typing, then its new words, introduced first. Cut from the stored queue, not the live
 * cards, so a round keeps its cards all day: a card archived since leaves only its own stage (a
 * re-keyed one keeps its place under its new key), and an empty round is dropped. Raising New cards per day changes the queue, so the rows
 * can regroup; answers and kept misses are by card, so nothing is lost.
 */
export function todayRounds(day: DayRecord, cards: StoredCard[]): TodayRound[] {
  const games = dayGames(day);
  const count = Math.min(
    MAX_ROUNDS,
    Math.max(1, Math.floor((day.reviews.length + day.newCards.length) / ROUND_MIN)),
  );
  const n = day.newCards.length;
  const blocks = n === 0 ? 0 : n < 2 * MATCH_MIN ? 1 : Math.min(count, Math.floor(n / MATCH_MIN));
  const rounds = Array.from({ length: count }, () => ({
    reviews: Object.fromEntries(REVIEW_STAGES.map((stage) => [stage, [] as string[]])) as Record<
      ReviewGame,
      string[]
    >,
    fresh: [] as string[],
  }));
  splitInto(day.newCards, blocks).forEach((keys, i) => (rounds[count - blocks + i].fresh = keys));
  const size = (r: (typeof rounds)[number]) =>
    Object.values(r.reviews).flat().length + r.fresh.length;
  // Dealt by the stored game, so an edit between rounds can't move a card to another round; each
  // round then stages its cards by the game they play.
  const stored = (key: string) => storedGame(games, key);
  const reviews = REVIEW_STAGES.flatMap((stage) =>
    day.reviews.filter((key) => stored(key) === stage),
  );
  for (const key of reviews) {
    const smallest = rounds.reduce((min, r) => (size(r) < size(min) ? r : min));
    smallest.reviews[stored(key)].push(key);
  }
  // Built once for every round: Today stages on each render, and a big deck makes it costly.
  const fronts = frontGroups(cards);
  return rounds
    .map((r) => roundOf(day, cards, fronts, r.reviews, r.fresh))
    .filter((round) => round.cards.length > 0);
}

/**
 * One round over `reviews` (keys by stored game) and `fresh` new words, with `fronts` the deck's
 * words (frontGroups of `cards`): each review in the stage of
 * the game it plays now (PLAYED_STAGES order), then the new words, introduced first. The one rule
 * for a round's stages, today's and the 5-minute one alike.
 */
function roundOf(
  day: DayRecord,
  cards: StoredCard[],
  fronts: FrontGroups,
  reviews: Partial<Record<ReviewGame, string[]>>,
  fresh: string[],
): TodayRound {
  const choice = gameFor(backPool(cards));
  const games = dayGames(day);
  const live = new Map(cards.map((card) => [card.key, card]));
  // A Recognise review is asked as Pick the word, which playedGame turns into choice when it can't.
  const asked = (game: ReviewGame): Game => (game === 'choice' ? 'pick' : game);
  const swiping = swipeKeys(day.day, liveCards(reviews.choice ?? [], cards), cards);
  // Once per review: a stored game feeds more than one stage, and suitsPickWord may scan the deck.
  const played = new Map<string, Game>(
    Object.values(reviews)
      .flatMap((keys) => keys ?? [])
      .map((key) => [
        key,
        swiping.has(key)
          ? 'swipe'
          : playedGame(asked(storedGame(games, key)), live.get(key), day.day, fronts),
      ]),
  );
  const newWords = liveCards(fresh, cards);
  return liveRound(day, [
    ...PLAYED_STAGES.map(([stage, from]) => ({
      game: stage === 'choice' ? choice : stage,
      cards: liveCards(
        from.flatMap((game) => reviews[game] ?? []),
        cards,
      ).filter((card) => played.get(card.key) === stage),
    })),
    { game: newWordsGame(choice, newWords.length), cards: newWords, intro: true },
  ]);
}

/** "I have 5 minutes": its round takes cards while their estimates fit this many seconds. */
export const QUICK_SECONDS = 300;

/**
 * "I have 5 minutes": the most valuable cards left today that fit QUICK_SECONDS by their stages'
 * estimates. Reviews first, most overdue first (ties: key), then new words in queue order; both
 * directions, as they're the day's work. The caller keeps the pick, so the round doesn't change
 * under the user as answers land.
 */
export function quickKeys(day: DayRecord, cards: StoredCard[]): string[] {
  const left = todayRounds(day, cards).flatMap((round) =>
    round.stages.flatMap((stage) =>
      stage.cards
        .filter((card) => !(card.key in day.answered))
        .map((card) => ({ card, seconds: secondsFor(stage), fresh: stage.intro === true })),
    ),
  );
  const due = (card: StoredCard) => card.schedule?.due ?? Infinity;
  const queued = new Map(day.newCards.map((key, i) => [key, i]));
  const reviews = left
    .filter((item) => !item.fresh)
    .sort((a, b) => due(a.card) - due(b.card) || byKey(a.card, b.card));
  const fresh = left
    .filter((item) => item.fresh)
    .sort((a, b) => queued.get(a.card.key)! - queued.get(b.card.key)!);
  const keys: string[] = [];
  let seconds = 0;
  for (const item of [...reviews, ...fresh]) {
    if (seconds + item.seconds > QUICK_SECONDS) break;
    seconds += item.seconds;
    keys.push(item.card.key);
  }
  return keys;
}

/** The 5-minute round over `keys` (quickKeys), staged as a day's round is (roundOf). */
export function quickRound(day: DayRecord, cards: StoredCard[], keys: string[]): TodayRound {
  const picked = new Set(keys);
  const games = dayGames(day);
  const reviews = Object.fromEntries(
    REVIEW_STAGES.map((game) => [
      game,
      day.reviews.filter((key) => picked.has(key) && storedGame(games, key) === game),
    ]),
  );
  return roundOf(
    day,
    cards,
    frontGroups(cards),
    reviews,
    day.newCards.filter((key) => picked.has(key)),
  );
}

/** The 5-minute round to run, as roundAt gives a day's round, or undefined with none of it live. */
export function quickRoundAt(state: TodayState | undefined, keys: string[]) {
  if (state?.status !== 'ready' || !state.day) return undefined;
  const round = quickRound(state.day, openCards(state), keys);
  return round.cards.length > 0 ? { day: state.day, round, ...poolsOf(state) } : undefined;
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
 * Overdue cards waiting for a later day's catch-up (heldBack): due before `day` began and not in
 * it. 0 for a day built before the catch-up cap, which took every overdue card.
 */
export const catchUpLeft = (day: DayRecord, cards: StoredCard[]): number =>
  heldBack(cards, localKeyStart(day.day), new Set(dayKeys(day)));

/**
 * Keep going's next words: the first `size` new cards in import order that today hasn't taken
 * (not in the queue or an extra round); none while overdue cards wait (catchUpLeft). Never a
 * reverse card: one joins only a day's queue, from the day after its word is met. The one rule
 * for the button's count, the round added and raising New per day.
 */
export function nextExtraKeys(day: DayRecord, cards: StoredCard[], size: number): string[] {
  if (catchUpLeft(day, cards) > 0) return [];
  const taken = new Set(dayKeys(day));
  return newInImportOrder(cards)
    .filter((card) => !taken.has(card.key) && !isReverseKey(card.key))
    .slice(0, size)
    .map((card) => card.key);
}

/**
 * Today after New cards per day is raised to `newPerDay`: the next new words in import order, up
 * to the cap counting Keep going's, join today's new words, or come as one more extra round on a
 * finished day, so the day stays ticked (a day with nothing in its queue isn't finished: it
 * takes them as its New words). Lowering, a backlogged day (by its stored reviews, as
 * when it was built), overdue cards still waiting or no word left returns `day` itself.
 */
export function withNewCap(day: DayRecord, cards: StoredCard[], newPerDay: number): DayRecord {
  const taken = day.newCards.length + (day.extraRounds ?? []).flat().length;
  if (newPerDay <= taken || backlogged(day.reviews.length, newPerDay)) return day;
  const keys = nextExtraKeys(day, cards, newPerDay - taken);
  if (keys.length === 0) return day;
  // Today shows rows, and so extra rows, only when its queue has a live card.
  if (dayComplete(day, cards) && liveCards(queueKeys(day), cards).length > 0) {
    return { ...day, extraRounds: [...(day.extraRounds ?? []), keys] };
  }
  const open = { ...day, newCards: [...day.newCards, ...keys] };
  // A day ticked with nothing answered was ticked for having nothing to do: these words are its
  // to do. One the user finished (its cards since archived) keeps the tick it earned.
  if (Object.keys(day.answered).length === 0) delete open.complete;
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
  new Set(
    [...day.newCards, ...(day.extraRounds ?? []).flat()].filter(
      (key) => key in day.answered && !isReverseKey(key),
    ),
  ).size;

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

/**
 * The round to run, its day and the deck's distinct backs (the whole active deck, not the round,
 * so a short round still has distractors), or undefined when the state isn't ready, has no day, or `index`
 * is out of range (a reload landing just after Start can leave fewer rounds).
 */
export function roundAt(state: TodayState | undefined, index: number) {
  if (state?.status !== 'ready' || !state.day) return undefined;
  const round = todayRounds(state.day, openCards(state))[index];
  return round && { day: state.day, round, ...poolsOf(state) };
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

/** A practice round over today's weak words, or undefined before load or with none. */
export function practiceAt(state: TodayState | undefined, size: number) {
  if (state?.status !== 'ready' || !state.day) return undefined;
  const cards = weakCards(openCards(state), size);
  return cards.length > 0 ? { day: state.day, cards, ...poolsOf(state) } : undefined;
}

/** An extra round to run, as roundAt gives a day's round, or undefined (see roundAt). */
export function extraRoundAt(state: TodayState | undefined, index: number) {
  if (state?.status !== 'ready' || !state.day) return undefined;
  const round = keepGoingRounds(state.day, openCards(state))[index];
  return round && { day: state.day, round, ...poolsOf(state) };
}

/**
 * The round Today's big button opens: the first one part-way through, else the first not done;
 * none once every round is done.
 */
export function heroRound(
  rounds: TodayRound[],
): { index: number; action: 'Start' | 'Continue' } | undefined {
  const started = rounds.findIndex((round) => round.done > 0 && !round.complete);
  if (started >= 0) return { index: started, action: 'Continue' };
  const open = rounds.findIndex((round) => !round.complete);
  return open >= 0 ? { index: open, action: 'Start' } : undefined;
}

/** Whole minutes the day's unanswered cards might take, rounded up. */
export const minutesLeft = (rounds: TodayRound[]): number =>
  Math.ceil(rounds.reduce((sum, round) => sum + round.estimate, 0) / 60);
