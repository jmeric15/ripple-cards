// How an import meets the stored cards: which stored card each row matches, what it adds,
// updates or leaves, and which deck a file most likely belongs to.
import { cardKey, isAppMade, newAppId } from '../cards/cardKey';
import type { ParsedCard } from '../cards/parseCards';
import {
  DEFAULT_DECK,
  compareDecks,
  deckKey,
  deckOf,
  deckSpelling,
  inDeck,
  storedDeck,
} from '../decks/deck';
import type { StoredCard } from './db';

/** What an import will write, and what it found. */
export interface ImportPlan {
  put: StoredCard[];
  /** Cards moved to a new key (an id column added or removed); their history moves with them. */
  rekeyed: { from: string; to: string }[];
  added: number;
  updated: number;
  unchanged: number;
  /** Active cards of the deck imported into that the file no longer has; kept, and offered for
   * archiving. */
  missing: StoredCard[];
  /** A file import's rows whose card is in another deck: left as they are (a front lives in one
   * deck). Additions (paste, starter decks) don't set it. */
  inOtherDecks?: number;
}

const COMPARED_FIELDS = ['front', 'back', 'example', 'notes', 'id'] as const;
export const frontKey = (card: { front: string }) => cardKey({ front: card.front });

const emptyPlan = (): ImportPlan => ({
  put: [],
  rekeyed: [],
  added: 0,
  updated: 0,
  unchanged: 0,
  missing: [],
});

/**
 * Merges a parsed file into the stored cards of `deck` without touching their progress: a row
 * updates the card with its key, or failing that a card with the same front where only one of the
 * two has an id (an id column added or removed later), which is then re-keyed. A card made in the
 * app matches by front whatever the row's id, and keeps its own key and id. Other rows become new
 * cards in `deck`. A row matching a card in another deck leaves it as it is (`inOtherDecks`), unless
 * `move`, which updates it as any match and moves it into `deck`.
 */
export function mergeImport(
  existing: StoredCard[],
  parsed: ParsedCard[],
  now: number,
  deck = DEFAULT_DECK,
  { move = false } = {},
): ImportPlan {
  const matches = matchRows(existing, parsed);
  const plan: ImportPlan & { inOtherDecks: number } = { ...emptyPlan(), inOtherDecks: 0 };
  const deckValue = storedDeck(deckSpelling(existing, deck));

  for (const row of parsed) {
    const { front, back, example, notes, tags } = row;
    const stored = matches.get(row);
    // An app-made card keeps its key and id, so the file can't re-key it away from its history.
    const { key, id } = stored && isAppMade(stored) ? stored : { key: cardKey(row), id: row.id };
    const fileValues = { key, front, back, example, notes, tags, id, archived: false };
    if (!stored) {
      // Counting up keeps file order: new cards are introduced oldest createdAt first. (A second
      // import within n ms of an n-row one may interleave; accepted.)
      const card = { ...fileValues, deck: deckValue, createdAt: now + plan.added };
      plan.put.push(withoutUndefined(card));
      plan.added++;
      continue;
    }
    const moving = !inDeck(stored, deck);
    if (moving && !move) {
      plan.inOtherDecks++;
      continue;
    }
    if (stored.key !== key) plan.rekeyed.push({ from: stored.key, to: key });
    else if (!moving && !stored.archived && sameContent(stored, fileValues)) {
      plan.unchanged++;
      continue;
    }
    const deckField = moving ? { deck: deckValue } : {};
    plan.put.push(withoutUndefined({ ...stored, ...fileValues, ...deckField }));
    plan.updated++;
  }

  const claimed = new Set([...matches.values()]);
  plan.missing = existing.filter(
    (card) => inDeck(card, deck) && !card.archived && !isAppMade(card) && !claimed.has(card),
  );
  return plan;
}

/**
 * Merges pasted rows (or a starter deck) as additions: a row updates the stored card with its
 * front (the active one first), taking its back and any example or notes, and bringing it back
 * if archived;
 * other rows become cards made in the app, with an id from `newId`. Nothing is re-keyed or missing.
 */
export const mergeAdd = (
  existing: StoredCard[],
  parsed: ParsedCard[],
  now: number,
  newId = newAppId,
  deck = DEFAULT_DECK,
): ImportPlan =>
  mergeAdditions(
    existing,
    parsed,
    now,
    newId,
    storedDeck(deckSpelling(existing, deck)),
    (stored, row) => {
      // A pasted line rarely has an example or notes: keep the stored ones unless it brings its own.
      const { back } = row;
      const example = row.example ?? stored.example;
      const notes = row.notes ?? stored.notes;
      const same = stored.back === back && stored.example === example && stored.notes === notes;
      return !stored.archived && same
        ? undefined
        : { ...stored, back, example, notes, archived: false };
    },
  );

/**
 * Merges a starter deck as additions: a row whose front the user already has only adds the deck's
 * tags to that card, never changing its wording or deck or bringing it back if archived; other
 * rows become cards made in the app in `deck`, as in `mergeAdd`. Nothing is re-keyed or missing.
 */
export const mergeDeck = (
  existing: StoredCard[],
  parsed: ParsedCard[],
  now: number,
  newId = newAppId,
  deck = DEFAULT_DECK,
): ImportPlan =>
  mergeAdditions(
    existing,
    parsed,
    now,
    newId,
    storedDeck(deckSpelling(existing, deck)),
    (stored, row) => {
      const tags = [...stored.tags, ...row.tags.filter((tag) => !stored.tags.includes(tag))];
      return tags.length === stored.tags.length ? undefined : { ...stored, tags };
    },
  );

/**
 * Rows matched by normalised front (the active card first) go through `update`, which returns the
 * changed card or undefined when nothing changes; other rows become cards made in the app.
 */
function mergeAdditions(
  existing: StoredCard[],
  parsed: ParsedCard[],
  now: number,
  newId: () => string,
  /** The stored deck value for new cards. */
  deck: string | undefined,
  update: (stored: StoredCard, row: ParsedCard) => StoredCard | undefined,
): ImportPlan {
  const byFront = groupByFront(existing);
  const plan = emptyPlan();
  for (const row of parsed) {
    const candidates = byFront.get(frontKey(row)) ?? [];
    const stored = candidates.find((card) => !card.archived) ?? candidates[0];
    if (!stored) {
      const id = newId();
      const { front, back, example, notes, tags } = row;
      const card = { key: cardKey({ id, front }), front, back, example, notes, tags, id, deck };
      plan.put.push(withoutUndefined({ ...card, archived: false, createdAt: now + plan.added }));
      plan.added++;
      continue;
    }
    const changed = update(stored, row);
    if (!changed) {
      plan.unchanged++;
      continue;
    }
    plan.put.push(withoutUndefined(changed));
    plan.updated++;
  }
  return plan;
}

/** The cards grouped by normalised front, in store order. */
function groupByFront(cards: StoredCard[]): Map<string, StoredCard[]> {
  const byFront = new Map<string, StoredCard[]>();
  for (const card of cards) {
    const group = byFront.get(frontKey(card));
    if (group) group.push(card);
    else byFront.set(frontKey(card), [card]);
  }
  return byFront;
}

/**
 * The deck an imported file most likely belongs to: the one holding the most of its rows' cards
 * when that is at least half the file (so a few shared words never pull a new language into an
 * old deck; ties go to the default deck, then by name), else `fallback` (a ready deck name: the
 * file's own, or an Anki deck's).
 */
export function suggestDeck(
  existing: StoredCard[],
  parsed: ParsedCard[],
  fallback: string,
): string {
  const counts = new Map<string, { deck: string; rows: number }>();
  for (const card of matchRows(existing, parsed).values()) {
    const deck = deckOf(card);
    const entry = counts.get(deckKey(deck)) ?? { deck, rows: 0 };
    counts.set(deckKey(deck), { ...entry, rows: entry.rows + 1 });
  }
  const [best] = [...counts.values()].sort(
    (a, b) => b.rows - a.rows || compareDecks(a.deck, b.deck),
  );
  return best && best.rows * 2 >= parsed.length ? best.deck : fallback;
}

/** Each row's stored card: exact key matches first, then the front-key fallback, in file order. */
function matchRows(existing: StoredCard[], parsed: ParsedCard[]): Map<ParsedCard, StoredCard> {
  const byKey = new Map(existing.map((card) => [card.key, card]));
  const matches = new Map<ParsedCard, StoredCard>();
  const claimed = new Set<StoredCard>();
  const claim = (row: ParsedCard, card: StoredCard) => {
    matches.set(row, card);
    claimed.add(card);
  };

  for (const row of parsed) {
    const card = byKey.get(cardKey(row));
    if (card) claim(row, card);
  }

  const byFront = groupByFront(existing.filter((card) => !claimed.has(card)));
  for (const row of parsed) {
    if (matches.has(row)) continue;
    const candidates = byFront.get(frontKey(row)) ?? [];
    const available = candidates.filter(
      (c) => !claimed.has(c) && (!c.id !== !row.id || isAppMade(c)),
    );
    // The card being studied wins over an archived one with the same front.
    const card = available.find((c) => !c.archived) ?? available[0];
    if (card) claim(row, card);
  }
  return matches;
}

function sameContent(stored: StoredCard, row: Omit<StoredCard, 'createdAt'>): boolean {
  const sameText = COMPARED_FIELDS.every((field) => stored[field] === row[field]);
  const sameTags =
    stored.tags.length === row.tags.length && stored.tags.every((tag, i) => tag === row.tags[i]);
  return sameText && sameTags;
}

// IndexedDB keeps `undefined` properties; dropping them keeps stored cards tidy and comparable.
export const withoutUndefined = <T extends object>(card: T): T =>
  Object.fromEntries(Object.entries(card).filter(([, value]) => value !== undefined)) as T;
