import { addDays, localDayKey, localKeyStart, nextLocalMidnight } from '../schedule/day';
import { dayKeys, type DayRecord, type StoredCard } from '../storage/db';
import { normaliseTyped } from '../today/typing';

/** Days ahead that read as "In N days"; further out shows a date. */
const NEAR_DAYS = 6;

// Case, accents, punctuation and spacing folded, so "x ray" finds "x-ray" and "cafe" finds "café".
const fold = (text: string) => normaliseTyped(text).replace(/ /g, '');

/** The cards matching `query` in their front or back, sorted by front and split by archived. */
export function searchWords(cards: StoredCard[], query: string) {
  const wanted = fold(query);
  const found = cards
    .filter((card) => fold(card.front).includes(wanted) || fold(card.back).includes(wanted))
    .sort((a, b) => a.front.localeCompare(b.front, undefined, { sensitivity: 'base' }));
  return {
    active: found.filter((card) => !card.archived),
    archived: found.filter((card) => card.archived),
  };
}

/**
 * When `card` is next asked: "Today" (in today's queue or a Keep going round, not yet answered),
 * "New", else "Tomorrow", "In N days" or a date. A card due today but not in today's queue (fixed
 * at the day's first open) only joins tomorrow's; one overdue before the day began, and not in
 * it, waits for a later day's catch-up share: "Catching up". With no record yet (every card was
 * archived), Today's next open stores one with every due card, so a card due by tonight says
 * Today.
 */
export function nextReview(card: StoredCard, day: DayRecord | undefined, now: number): string {
  if (day && dayKeys(day).includes(card.key) && !(card.key in day.answered)) return 'Today';
  if (!card.schedule) return 'New';
  if (!day && card.schedule.due < nextLocalMidnight(now)) return 'Today';
  if (day && card.schedule.due < localKeyStart(day.day)) return 'Catching up';
  const at = Math.max(card.schedule.due, nextLocalMidnight(now));
  const today = localDayKey(now);
  const key = localDayKey(at);
  for (let n = 1; n <= NEAR_DAYS; n++) {
    if (addDays(today, n) === key) return n === 1 ? 'Tomorrow' : `In ${n} days`;
  }
  const sameYear = key.slice(0, 4) === today.slice(0, 4);
  return new Date(at).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

/** The list's copy of the cards after a save, which may have moved the card from key `from`. */
export const withSaved = (cards: StoredCard[], card: StoredCard, from = card.key): StoredCard[] => [
  ...cards.filter((other) => other.key !== from && other.key !== card.key),
  card,
];

/** The list's copy of the cards after archiving or bringing back `key`. */
export const withArchived = (cards: StoredCard[], key: string, archived: boolean): StoredCard[] =>
  cards.map((card) => (card.key === key ? { ...card, archived } : card));

/** What the list shows that focus follows: the open form, the toast, the word to return to. */
export interface ListView {
  editing?: string;
  focusWord?: string;
  toast?: { kind: 'archived' | 'restored'; key: string };
}

// Escaped by hand: the key sits in a quoted attribute value, and tests run without CSS.escape.
const rowSelector = (key: string) =>
  `[data-focus="word"][data-key="${key.replace(/["\\]/g, '\\$&')}"]`;

/** Where focus goes on the Word list, and the key that moves it there when it changes. */
export function listFocus({ editing, focusWord, toast }: ListView): {
  key: string;
  selector: string;
} {
  if (editing) return { key: `edit|${editing}`, selector: '[data-focus="screen"]' };
  if (toast?.kind === 'archived')
    return { key: `undo|${toast.key}`, selector: '[data-focus="undo"]' };
  if (focusWord) return { key: `word|${focusWord}`, selector: rowSelector(focusWord) };
  return { key: 'list', selector: '[data-focus="screen"]' };
}
