// Words you mix up: pairs of words the user confuses, read from the wrong options their answers
// picked (the log's `picked`, from milestone 13). Practice over them saves nothing.
import { baseKeyOf, isReverseKey } from '../cards/reverse';
import { addDays } from '../schedule/day';
import { byKey } from '../schedule/queue';
import type { ReviewEntry, StoredCard, WrongPick } from '../storage/db';
import { FRONT_GROUP_JOINER, sameKey } from './choice';

/** Picks count over today and the days before it, this many days in all. */
export const MIX_UP_DAYS = 30;
/** A pair shows once picked this often in the window, either word answered. */
export const MIX_UP_PICKS = 2;
/** At most this many pairs show. */
export const MIX_UP_PAIRS = 5;

/** Two words confused with each other: as stored now, ordered by key, and how often in the window. */
export interface MixUp {
  words: [StoredCard, StoredCard];
  picks: number;
}

/**
 * The words `picked` names: those whose `side` field is its text. A front-side text may be a group
 * of fronts (a back-to-front option), so it names each part's words too; a back is matched whole,
 * so "dog, hound" never names a word whose back is just "dog".
 */
function wordsNamed(picked: WrongPick, words: StoredCard[]): StoredCard[] {
  const texts = [
    picked.text,
    ...(picked.side === 'front' ? picked.text.split(FRONT_GROUP_JOINER) : []),
  ];
  const names = new Set(texts.map(sameKey));
  return words.filter((word) => names.has(sameKey(word[picked.side])));
}

/**
 * The pairs of words confused in the MIX_UP_DAYS up to `today`: each answer whose pick names other
 * words adds a pick to its word's pair with each of them (a back-to-front answer counts for its
 * forward word). Only `cards` that are forward and not archived count, as answered or named. Pairs
 * picked MIX_UP_PICKS times or more, most picks first, then the most recent pick, then by key; at
 * most MIX_UP_PAIRS. Never throws.
 */
export function mixUps(entries: ReviewEntry[], cards: StoredCard[], today: string): MixUp[] {
  const words = cards.filter((card) => !card.archived && !isReverseKey(card.key));
  const open = new Map(words.map((word) => [word.key, word]));
  const first = addDays(today, 1 - MIX_UP_DAYS);
  const pairs = new Map<string, MixUp & { last: number }>();
  for (const { cardKey, day, at, picked } of entries) {
    const answered = open.get(baseKeyOf(cardKey));
    if (!picked || !answered || day < first || day > today) continue;
    for (const named of wordsNamed(picked, words)) {
      if (named.key === answered.key) continue;
      const pair = [answered, named].sort(byKey) as MixUp['words'];
      const id = JSON.stringify(pair.map((word) => word.key));
      const seen = pairs.get(id);
      pairs.set(id, {
        words: pair,
        picks: (seen?.picks ?? 0) + 1,
        last: Math.max(seen?.last ?? at, at),
      });
    }
  }
  return [...pairs.values()]
    .filter((pair) => pair.picks >= MIX_UP_PICKS)
    .sort(
      (a, b) =>
        b.picks - a.picks ||
        b.last - a.last ||
        byKey(a.words[0], b.words[0]) ||
        byKey(a.words[1], b.words[1]),
    )
    .slice(0, MIX_UP_PAIRS)
    .map(({ words: pair, picks }) => ({ words: pair, picks }));
}
