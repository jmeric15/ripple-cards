// Decks: each card names its deck, or leaves it out for the default. One place for the name rules,
// which backups of version 5 freeze.
import type { StoredCard } from '../storage/db';

/** The deck of every card that names none: all cards from before decks existed. */
export const DEFAULT_DECK = 'My words';
/** The longest deck name, in characters. */
export const DECK_NAME_MAX = 40;

// File names and share sheets mangle these, and control characters can't be seen.
const BANNED = /[/\\:\p{Cc}]/u;
const BANNED_ALL = new RegExp(BANNED.source, 'gu');
// Invisible characters pasted from the web or right-to-left text (soft hyphen, zero-width space,
// direction marks, embeddings and isolates), which would make "Spanish" and a look-alike two decks.
// Joiners stay: emoji and some scripts need them.
const INVISIBLE = /[\u00AD\u180E\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069]/gu;

/**
 * A deck name as stored and shown: invisible characters dropped (first, so NFC then composes across
 * them), NFC, trimmed, and each run of whitespace one space.
 */
export const normaliseDeckName = (raw: string): string =>
  raw.replace(INVISIBLE, '').normalize('NFC').trim().replace(/\s+/gu, ' ');

/** How deck names compare: "Spanish" and " spanish " are one deck (toLowerCase, so "straße" and
 * "STRASSE" stay two). */
export const deckKey = (name: string): string =>
  normaliseDeckName(name).toLowerCase().normalize('NFC'); // lowercasing can undo NFC (Greek iota)

/** Whether `raw` makes a deck name: 1 to DECK_NAME_MAX characters once normalised, none banned. */
export function isDeckName(raw: string): boolean {
  const name = normaliseDeckName(raw);
  const length = [...name].length;
  return length >= 1 && length <= DECK_NAME_MAX && !BANNED.test(name);
}

/** A card's deck. Stored names are already normalised (storedDeck), so this is a plain read. */
export const deckOf = (card: Pick<StoredCard, 'deck'>): string => card.deck ?? DEFAULT_DECK;

/** Whether `card` is in the deck `name` names. */
export const inDeck = (card: StoredCard, name: string): boolean =>
  deckKey(deckOf(card)) === deckKey(name);

/**
 * What to store for deck `name`: nothing for the default deck, else the normalised name. Throws
 * for a name that isn't a deck name, since a stored one would make every later backup unrestorable.
 */
export function storedDeck(name: string): string | undefined {
  if (!isDeckName(name)) throw new RangeError(`Not a deck name: ${JSON.stringify(name)}`);
  return deckKey(name) === deckKey(DEFAULT_DECK) ? undefined : normaliseDeckName(name);
}

/** The stored spelling of the deck `name` names, from any card in it; else `name` normalised. */
export function deckSpelling(cards: StoredCard[], name: string): string {
  const key = deckKey(name);
  return cards.map(deckOf).find((deck) => deckKey(deck) === key) ?? normaliseDeckName(name);
}

/**
 * `text` as a deck name: characters a deck name can't hold turned to spaces, cut to DECK_NAME_MAX;
 * the default deck when nothing usable is left.
 */
export function deckNameFrom(text: string): string {
  const cut = [...normaliseDeckName(text.replace(BANNED_ALL, ' '))].slice(0, DECK_NAME_MAX);
  const name = normaliseDeckName(cut.join(''));
  return isDeckName(name) ? name : DEFAULT_DECK;
}

/** The deck a file suggests by its name: deckNameFrom the name without its extension. */
export const fileDeckName = (fileName: string): string =>
  deckNameFrom(fileName.replace(/\.[^.]*$/u, ''));

const ANKI_LEVEL = '::';
const LEVEL_MARK = ' · ';

/** An Anki deck's name as a deck name: `::` shown as " · " (a deck name can't hold `:`), and a
 * cut that ends on " ·" dropping it. */
export const ankiDeckName = (deck: string): string =>
  deckNameFrom(deck.replaceAll(ANKI_LEVEL, LEVEL_MARK)).replace(/ ·$/u, '');

/** The cards whose deck isn't paused: the open day's cards. Stale names match nothing. */
export function studiable(cards: StoredCard[], paused: string[]): StoredCard[] {
  const keys = new Set(paused.map(deckKey));
  return keys.size === 0 ? cards : cards.filter((card) => !keys.has(deckKey(deckOf(card))));
}

/** The order decks are listed in: My words first, then by name ignoring case. */
export const compareDecks = (a: string, b: string) => {
  const rank = (name: string) => (deckKey(name) === deckKey(DEFAULT_DECK) ? '' : deckKey(name));
  return rank(a).localeCompare(rank(b));
};

/** Each deck once, in its first card's spelling, in `compareDecks` order. Archived cards count:
 * their deck still exists. */
export function deckNames(cards: StoredCard[]): string[] {
  const names = new Map(
    cards.map((card): [string, string] => [deckKey(deckOf(card)), deckOf(card)]).reverse(),
  );
  return [...names.values()].sort(compareDecks);
}

/** Why a deck name isn't allowed, as Import and the Decks screen say it. */
export const DECK_RULE = `A deck name has 1 to ${DECK_NAME_MAX} characters, and no / \\ or :`;

/**
 * Why `from` can't be renamed `to`: the name isn't allowed, or another deck (archived cards
 * count) already has it. A change of case or spacing alone is allowed.
 */
export function renameRefusal(cards: StoredCard[], from: string, to: string): string | undefined {
  if (!isDeckName(to)) return DECK_RULE;
  if (deckKey(to) === deckKey(from)) return undefined;
  const clash = deckNames(cards).find((name) => deckKey(name) === deckKey(to));
  return clash && `A deck called ${clash} already exists`;
}

/** The cards in `from`, archived included, moved to `to` (My words drops the field); only those. */
export function renamedDeck(cards: StoredCard[], from: string, to: string): StoredCard[] {
  const deck = storedDeck(to);
  return cards
    .filter((card) => inDeck(card, from))
    .map((card) => {
      const moved = { ...card, deck };
      if (deck === undefined) delete moved.deck;
      return moved;
    });
}

/** Whether deck `name` is in a list of deck names, such as the paused decks (by deckKey). */
export const isListedDeck = (list: string[], name: string): boolean =>
  list.some((listed) => deckKey(listed) === deckKey(name));

/** A change to the paused decks, from the Decks screen. */
export type PauseAction =
  { kind: 'toggle'; deck: string } | { kind: 'only'; deck: string } | { kind: 'all' };

/**
 * A list of decks (the paused ones, or those asked back to front) after `action`, as names from
 * `decks` (the decks there are), so a stale name is dropped and a later deck with that name isn't
 * born on the list.
 */
export function deckListAfter(list: string[], decks: string[], action: PauseAction): string[] {
  const isListed = (name: string) => isListedDeck(list, name);
  if (action.kind === 'all') return [];
  const target = deckKey(action.deck);
  if (action.kind === 'only') return decks.filter((name) => deckKey(name) !== target);
  return decks.filter((name) => (deckKey(name) === target ? !isListed(name) : isListed(name)));
}
