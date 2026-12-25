// The words behind Add words: when the open decks run low or out, what Today and Add words say,
// and what Back to front can offer. Not named moreWords.ts: on a case-insensitive disk that clashes
// with MoreWords.tsx.
import { isReverseKey } from '../cards/reverse';
import { DEFAULT_DECK, deckKey, deckOf, isListedDeck, studiable } from '../decks/deck';
import { progressDecks } from '../decks/DeckChips';
import { plural } from '../import/ImportScreen';
import { GOAL_NEW_WORDS_A_DAY, type Goal } from '../schedule/goal';
import type { DayRecord, StoredCard } from '../storage/db';
import { waitingNew } from './rounds';

/** The open decks run low once the new cards to come last this many typical days or fewer. */
const LOW_DAYS = 3;

/** The open decks running low: the new cards to come, the days they last, the decks they're in. */
export interface DeckLow {
  left: number;
  days: number;
  decks: string[];
}

/**
 * The new cards still to come beyond the day's lists: `waitingNew` (either direction), then each
 * unmet word in a `reverseDecks` deck again, for the back-to-front card it brings once it's met.
 */
function cardsToCome(day: DayRecord, open: StoredCard[], reverseDecks: string[]): StoredCard[] {
  const reversesToCome = open.filter(
    (card) =>
      !card.archived &&
      !card.schedule &&
      !isReverseKey(card.key) &&
      isListedDeck(reverseDecks, deckOf(card)),
  );
  return [...waitingNew(day, open), ...reversesToCome];
}

/**
 * Whether the open decks have no new words left: the open cards (`open`, reverses included) hold an
 * active word and no new card is still to come (cardsToCome). Today's own new words, still
 * unanswered, don't count: once they're met nothing is left. No day, no notice.
 */
export function newWordsOut(
  day: DayRecord | undefined,
  open: StoredCard[],
  reverseDecks: string[],
): boolean {
  if (!day) return false;
  const hasWord = open.some((card) => !card.archived && !isReverseKey(card.key));
  return hasWord && cardsToCome(day, open, reverseDecks).length === 0;
}

/**
 * The open decks running low: the new cards still to come last LOW_DAYS or fewer of `goal`'s typical
 * days (GOAL_NEW_WORDS_A_DAY), and at least one is left. Undefined otherwise, and with no day.
 */
export function deckLow(
  day: DayRecord | undefined,
  open: StoredCard[],
  reverseDecks: string[],
  goal: Goal,
): DeckLow | undefined {
  if (!day) return undefined;
  const toCome = cardsToCome(day, open, reverseDecks);
  const perDay = GOAL_NEW_WORDS_A_DAY[goal.minutes];
  if (toCome.length === 0 || toCome.length > LOW_DAYS * perDay) return undefined;
  const days = Math.ceil(toCome.length / perDay);
  return { left: toCome.length, days, decks: progressDecks(toCome) };
}

/** The one deck a line names: a single deck other than My words; undefined for My words or several. */
const namedDeck = (decks: string[]): string | undefined =>
  decks.length === 1 && deckKey(decks[0]) !== deckKey(DEFAULT_DECK) ? decks[0] : undefined;

/**
 * Today's notice while the decks run low, as plain text, with the deck it names (to bold) apart:
 * "Spanish basics runs out of new words in 2 days.", "You run out …" (My words) or "Your decks run
 * out …" (several).
 */
export function lowLine({ decks, days }: DeckLow): { text: string; deck?: string } {
  const deck = namedDeck(decks);
  const when = `out of new words in ${plural(days, 'day')}.`;
  if (deck) return { text: `${deck} runs ${when}`, deck };
  return { text: decks.length > 1 ? `Your decks run ${when}` : `You run ${when}` };
}

/** The New words row's line while the decks run low: "8 left in Spanish basics", "8 new words left". */
export function leftLine({ decks, left }: DeckLow): string {
  const deck = namedDeck(decks);
  if (deck) return `${left} left in ${deck}`;
  return decks.length > 1 ? `${left} left in your decks` : `${plural(left, 'new word')} left`;
}

/** The open decks with words, in Decks order: the decks the notice and Add words name. */
export const openDecks = (cards: StoredCard[], paused: string[]): string[] =>
  progressDecks(studiable(cards, paused));

/**
 * Add words' line for the open `decks` with words: My words alone (or none) "You have no new words
 * left.", another deck alone names it, several "Your decks have no new words left."
 */
export function outLine(decks: string[]): string {
  if (decks.length > 1) return 'Your decks have no new words left.';
  const [deck = DEFAULT_DECK] = decks;
  return deckKey(deck) === deckKey(DEFAULT_DECK)
    ? 'You have no new words left.'
    : `${deck} has no new words left.`;
}

/**
 * The words Back to front would add a card for: met (scheduled), active words in open decks whose
 * Back to front is off. Only a met word gets a back-to-front card (withReverses).
 */
export const backToFrontWords = (
  cards: StoredCard[],
  paused: string[],
  reverseDecks: string[],
): number =>
  studiable(cards, paused).filter(
    (card) => !card.archived && card.schedule && !isListedDeck(reverseDecks, deckOf(card)),
  ).length;
