import { cardKey } from '../cards/cardKey';
import type { ParsedCard } from '../cards/parseCards';
import type { StoredCard } from './db';

/** What an import will write, and what it found. */
export interface ImportPlan {
  put: StoredCard[];
  /** Keys of cards re-keyed under a new key (an id column added or removed). */
  delete: string[];
  added: number;
  updated: number;
  unchanged: number;
  /** Active cards that the file no longer has; kept, and offered for archiving. */
  missing: StoredCard[];
}

const COMPARED_FIELDS = ['front', 'back', 'example', 'notes', 'id'] as const;
const frontKey = (card: { front: string }) => cardKey({ front: card.front });

/**
 * Merges a parsed file into the stored cards without touching their progress: a row updates the
 * card with its key, or failing that a card with the same front where only one of the two has an
 * id (an id column added or removed later), which is then re-keyed. Other rows become new cards.
 */
export function mergeImport(existing: StoredCard[], parsed: ParsedCard[], now: number): ImportPlan {
  const matches = matchRows(existing, parsed);
  const plan: ImportPlan = { put: [], delete: [], added: 0, updated: 0, unchanged: 0, missing: [] };

  for (const row of parsed) {
    const key = cardKey(row);
    const { front, back, example, notes, tags, id } = row;
    const fileValues = { key, front, back, example, notes, tags, id, archived: false };
    const stored = matches.get(row);
    if (!stored) {
      // Counting up keeps file order: new cards are introduced oldest createdAt first. (A second
      // import within n ms of an n-row one may interleave; accepted.)
      plan.put.push(withoutUndefined({ ...fileValues, createdAt: now + plan.added }));
      plan.added++;
      continue;
    }
    if (stored.key !== key) plan.delete.push(stored.key);
    else if (!stored.archived && sameContent(stored, row)) {
      plan.unchanged++;
      continue;
    }
    plan.put.push(withoutUndefined({ ...stored, ...fileValues }));
    plan.updated++;
  }

  const claimed = new Set([...matches.values()]);
  plan.missing = existing.filter((card) => !card.archived && !claimed.has(card));
  return plan;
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

  const byFront = new Map<string, StoredCard[]>();
  for (const card of existing) {
    if (claimed.has(card)) continue;
    const group = byFront.get(frontKey(card));
    if (group) group.push(card);
    else byFront.set(frontKey(card), [card]);
  }
  for (const row of parsed) {
    if (matches.has(row)) continue;
    const candidates = byFront.get(frontKey(row)) ?? [];
    const available = candidates.filter((c) => !claimed.has(c) && !c.id !== !row.id);
    // The card being studied wins over an archived one with the same front.
    const card = available.find((c) => !c.archived) ?? available[0];
    if (card) claim(row, card);
  }
  return matches;
}

function sameContent(stored: StoredCard, row: ParsedCard): boolean {
  const sameText = COMPARED_FIELDS.every((field) => stored[field] === row[field]);
  const sameTags =
    stored.tags.length === row.tags.length && stored.tags.every((tag, i) => tag === row.tags[i]);
  return sameText && sameTags;
}

// IndexedDB keeps `undefined` properties; dropping them keeps stored cards tidy and comparable.
const withoutUndefined = <T extends object>(card: T): T =>
  Object.fromEntries(Object.entries(card).filter(([, value]) => value !== undefined)) as T;
