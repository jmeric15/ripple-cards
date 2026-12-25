// Words you mix up: pairs of words the user confuses, read from the wrong options their answers
// picked (the log's `picked`, from milestone 13). Practice over them saves nothing.
import { baseKeyOf, isReverseKey } from '../cards/reverse';
import { addDays } from '../schedule/day';
import { byKey } from '../schedule/queue';
import type { CardSide, ReviewEntry, StoredCard, WrongPick } from '../storage/db';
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

/** The first day of the window that ends on `today`: the one place readers and mixUps take it from. */
export const mixUpsFrom = (today: string) => addDays(today, 1 - MIX_UP_DAYS);

/** The words by one side's text (sameKey), so each pick's text is one lookup. */
function bySide(words: StoredCard[], side: CardSide): Map<string, StoredCard[]> {
  const index = new Map<string, StoredCard[]>();
  for (const word of words) {
    const key = sameKey(word[side]);
    const same = index.get(key);
    if (same) same.push(word);
    else index.set(key, [word]);
  }
  return index;
}

/**
 * The texts `picked` may name words by. A back is matched whole, so "dog, hound" never names a word
 * whose back is just "dog". A front-side text may be a group of fronts (a back-to-front option), so
 * each run of up to `longest` of its parts may be one front: "a / b / c" names a front "b / c" as
 * well as "a". `longest` is the most parts any front has, so a long group costs runs of that length
 * only (usually 1), not every run of it.
 */
function namesOf({ side, text }: WrongPick, longest: number): string[] {
  if (side === 'back') return [text];
  const parts = text.split(FRONT_GROUP_JOINER);
  const runs: string[] = [];
  for (let start = 0; start < parts.length; start++) {
    const last = Math.min(parts.length, start + longest);
    for (let end = start + 1; end <= last; end++) {
      runs.push(parts.slice(start, end).join(FRONT_GROUP_JOINER));
    }
  }
  return runs;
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
  const index = { front: bySide(words, 'front'), back: bySide(words, 'back') };
  const longest = words.reduce(
    (most, word) => Math.max(most, word.front.split(FRONT_GROUP_JOINER).length),
    1,
  );
  const first = mixUpsFrom(today);
  const pairs = new Map<string, MixUp & { last: number }>();
  for (const { cardKey, day, at, picked } of entries) {
    const answered = open.get(baseKeyOf(cardKey));
    if (!picked || !answered || day < first || day > today) continue;
    const named = new Set(
      namesOf(picked, longest).flatMap((name) => index[picked.side].get(sameKey(name)) ?? []),
    );
    for (const word of named) {
      if (word.key === answered.key) continue;
      const pair = [answered, word].sort(byKey) as MixUp['words'];
      // A key may hold any character, so no joiner keeps two pairs' ids apart; JSON does.
      const id = JSON.stringify(pair.map((each) => each.key));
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
