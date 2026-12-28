import type { SaveResult } from '../backup/shareFile';
import { deckOf, isListedDeck, type PauseAction } from '../decks/deck';
import { addDays, localDayKey, localKeyStart, nextLocalMidnight } from '../schedule/day';
import { buildDailyQueue } from '../schedule/queue';
import { queueKeys, type DayRecord, type StoredCard } from '../storage/db';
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
 * The day the word list reads: today's stored record, or with none yet (every card was archived)
 * the queue Today's next open will store, so its catch-up cap applies too.
 */
export const listDay = (day: DayRecord | undefined, cards: StoredCard[], now: number): DayRecord =>
  day ?? { day: localDayKey(now), ...buildDailyQueue(cards, now, 0), answered: {} };

/**
 * When `card` is next asked: "Today" (in `day`'s queue, not yet answered; an old extra round's
 * words show nowhere on Today, so they read as any other word),
 * "New", else "Catching up" (overdue before the day began and not in it: it waits for a later
 * day's catch-up share), "Tomorrow", "In N days" or a date. A card due today but not in the day
 * (fixed at its first open) only joins tomorrow's.
 */
export function nextReview(
  card: StoredCard,
  day: DayRecord,
  now: number,
  paused: string[] = [],
): string {
  if (isListedDeck(paused, deckOf(card))) return 'Paused';
  if (queueKeys(day).includes(card.key) && !(card.key in day.answered)) return 'Today';
  if (!card.schedule) return 'New';
  if (card.schedule.due < localKeyStart(day.day)) return 'Catching up';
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
  /** Back from the Decks screen: focus returns to the Decks button. */
  fromDecks?: true;
  /** The Decks screen, open over the list: the rename being typed, the last rename. */
  decks?: {
    editing?: string;
    draft: string;
    refusal?: string;
    renamed?: { from: string; to: string };
    /** The last pause change, for the status line. */
    lastPause?: PauseAction;
    /** The deck whose Back to front switch changed last, for the status line. */
    lastReverse?: string;
    /** The deck whose Rename button takes focus, after a Save or Cancel. */
    focusDeck?: string;
    /** The last deck shared as a CSV, for the status line. */
    shared?: SharedDeck;
    /** The deck whose Share as CSV was tapped last: its button keeps focus. */
    shareFrom?: string;
  };
}

export interface SharedDeck {
  deck: string;
  how: 'shared' | 'downloaded';
}

/**
 * The Decks screen once sharing `deck` answers: a save is the status line's only news; a closed
 * share sheet or an error leaves it empty (no older line comes back). Focus stays on the button.
 */
export function deckShared(current: ListView, deck: string, outcome: SaveResult): ListView {
  if (!current.decks) return current;
  const shared = outcome.status === 'saved' ? { deck, how: outcome.how } : undefined;
  const { editing, draft, refusal } = current.decks; // an open rename stays open
  return { decks: { editing, draft, refusal, shared, shareFrom: deck } };
}

// Escaped by hand: the value sits in a quoted attribute, and tests run without CSS.escape.
const quoted = (value: string) => `"${value.replace(/["\\]/g, '\\$&')}"`;
const rowSelector = (key: string) => `[data-focus="word"][data-key=${quoted(key)}]`;

/** Where focus goes on the Word list, and the key that moves it there when it changes. */
export function listFocus({ editing, focusWord, toast, decks, fromDecks }: ListView): {
  key: string;
  selector: string;
} {
  if (decks) return decksFocus(decks);
  if (fromDecks) return { key: 'from-decks', selector: '[data-focus="decks"]' };
  if (editing) return { key: `edit|${editing}`, selector: '[data-focus="screen"]' };
  if (toast?.kind === 'archived')
    return { key: `undo|${toast.key}`, selector: '[data-focus="undo"]' };
  if (focusWord) return { key: `word|${focusWord}`, selector: rowSelector(focusWord) };
  return { key: 'list', selector: '[data-focus="screen"]' };
}

/**
 * On the Decks screen: the name field while renaming, then that deck's Rename button; after a
 * pause or Back to front change, the control pressed, or the heading once Study all decks has gone; after a share,
 * its button.
 */
function decksFocus(decks: NonNullable<ListView['decks']>) {
  const { editing, focusDeck, lastPause, lastReverse, shareFrom } = decks;
  if (editing) return { key: `rename|${editing}`, selector: '.deck-rename input' };
  if (shareFrom) {
    const selector = `[data-focus="share"][data-deck=${quoted(shareFrom)}]`;
    return { key: `share|${shareFrom}`, selector };
  }
  if (focusDeck) {
    const selector = `[data-focus="rename"][data-deck=${quoted(focusDeck)}]`;
    return { key: `deck|${focusDeck}`, selector };
  }
  if (lastReverse) {
    const selector = `[data-focus="reverse"][data-deck=${quoted(lastReverse)}]`;
    return { key: `reverse|${lastReverse}`, selector };
  }
  if (lastPause?.kind === 'all') return { key: 'all-decks', selector: '[data-focus="screen"]' };
  if (lastPause) {
    const control = lastPause.kind === 'toggle' ? 'pause' : 'only';
    const selector = `[data-focus="${control}"][data-deck=${quoted(lastPause.deck)}]`;
    return { key: `${control}|${lastPause.deck}`, selector };
  }
  return { key: 'decks', selector: '[data-focus="screen"]' };
}

type RenameOutcome = { refusal: string } | { from: string; to: string };

/**
 * The Decks screen after a Pause or Back to front change: that change alone is the status line's
 * news (it clears the other's, a rename's and a share's) and its control keeps focus.
 */
export function switchedDeck(
  current: ListView,
  change: { lastPause: PauseAction } | { lastReverse: string },
): ListView {
  if (!current.decks) return current;
  const { editing, draft, refusal } = current.decks; // a rename being typed stays open
  return { decks: { editing, draft, refusal, ...change } };
}

/**
 * The view once a rename of `from` answers. Only while that rename is still open, so a second tap
 * on Save can't undo the first; a refusal keeps what was typed meanwhile.
 */
export function renameLanded(current: ListView, from: string, outcome: RenameOutcome): ListView {
  if (!current.decks || current.decks.editing !== from) return current;
  if ('refusal' in outcome) return { decks: { ...current.decks, refusal: outcome.refusal } };
  return { decks: { draft: '', renamed: outcome, focusDeck: outcome.to } };
}

/** Cancel on a rename: the form closes and focus returns to that deck's Rename button. */
export const renameCancelled = (decks: NonNullable<ListView['decks']>): ListView => ({
  decks: { draft: '', focusDeck: decks.editing },
});
