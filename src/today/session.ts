import { reverseKey, reverseOf } from '../cards/reverse';
import { countsRight, type Outcome } from '../schedule/scheduler';
import type { DayRecord, StoredCard, WrongPick } from '../storage/db';
import type { Game } from './rounds';

/** An answer a runner (a matching board or a swipe stage) hands Round to save. */
export interface RunnerAnswer {
  key: string;
  outcome: Outcome;
  picked?: WrongPick;
}

/**
 * The cards for `keys`, in that order. Skips a key with no card (re-keyed while this round was
 * open, e.g. by an import in another tab) and an archived card.
 */
export function liveCards(keys: string[], cards: StoredCard[]): StoredCard[] {
  const byKey = new Map(cards.map((card) => [card.key, card]));
  return keys
    .map((key) => byKey.get(key))
    .filter((card): card is StoredCard => card !== undefined && !card.archived);
}

/**
 * How far through today's live cards the user is, and how many were right first time. An empty
 * queue counts as complete.
 */
export function todayProgress(day: DayRecord, live: StoredCard[]) {
  const total = live.length;
  const done = live.filter((card) => card.key in day.answered).length;
  const right = live.filter((card) => countsRight(day.answered[card.key])).length;
  return { done, total, right, complete: done === total };
}

/** One game of a round, over its cards; `intro`: new words, each shown with its answer first. */
export interface Stage {
  game: Game;
  cards: StoredCard[];
  intro?: boolean;
}

/** The cards still to ask in a session; `reask` marks a missed card asked again at the end. */
export interface Session {
  /** `game` overrides the round's game for that question, and `stage` is its index among the
   * round's stages; both are absent in a one-stage round. */
  pending: { card: StoredCard; reask: boolean; game?: Game; stage?: number }[];
  /** Cards answered wrong the first time this session, for the round's summary. */
  missed: number;
}

/**
 * A session over the live cards not yet answered today, so a half-done day resumes; then the
 * answered ones named in `reasks` (misses whose re-ask was still pending when the round was left),
 * asked again at the end as re-asks, so they aren't recorded twice.
 */
export function startSession(
  live: StoredCard[],
  answered: DayRecord['answered'],
  reasks: string[] = [],
): Session {
  return {
    pending: [
      ...live.filter((c) => !(c.key in answered)).map((card) => ({ card, reask: false })),
      ...live
        .filter((c) => c.key in answered && reasks.includes(c.key))
        .map((card) => ({ card, reask: true })),
    ],
    missed: 0,
  };
}

/** The session with every pending item under `from` holding the edited `card`. */
export const withEditedCard = (session: Session, from: string, card: StoredCard): Session => ({
  ...session,
  pending: session.pending.map((item) => (item.card.key === from ? { ...item, card } : item)),
});

/** The session after the word under `from` was edited to `word`: both directions' items. */
export const withEditedWord = (session: Session, from: string, word: StoredCard): Session =>
  withEditedCard(withEditedCard(session, from, word), reverseKey(from), reverseOf(word));

/** The keys of the misses still waiting to be asked again. */
export const pendingReasks = (session: Session): string[] =>
  session.pending.filter((item) => item.reask).map((item) => item.card.key);

/** Re-asks kept for the rest of a day (in memory), by card key. */
export interface KeptReasks {
  day: string;
  keys: string[];
}

/** The kept re-asks with `from` renamed `to` in place, after an edit moved a card's key. */
export function rekeyKept(kept: KeptReasks, from: string, to: string): KeptReasks {
  if (!kept.keys.includes(from)) return kept;
  return { ...kept, keys: kept.keys.map((key) => (key === from ? to : key)) };
}

/**
 * The kept re-asks after leaving a round on `dayKey` over `roundKeys` with `reasks` pending: that
 * round's keys are replaced by what it left; other rounds' stay. Another day starts empty.
 */
export function keepReasks(
  kept: KeptReasks,
  dayKey: string,
  roundKeys: string[],
  reasks: string[],
): KeptReasks {
  const others = kept.day === dayKey ? kept.keys.filter((key) => !roundKeys.includes(key)) : [];
  return { day: dayKey, keys: [...others, ...reasks] };
}

/**
 * A session over a round's stages in order, each as startSession gives it (its kept re-asks at its
 * own end), every item tagged with its stage's game and index. One stage is startSession as it is.
 */
export function stagedSession(
  stages: Stage[],
  answered: DayRecord['answered'],
  reasks: string[] = [],
): Session {
  if (stages.length === 1) return startSession(stages[0].cards, answered, reasks);
  return {
    pending: stages.flatMap(({ game, cards }, stage) =>
      startSession(cards, answered, reasks).pending.map((item) => ({ ...item, game, stage })),
    ),
    missed: 0,
  };
}

/**
 * A practice round: every card as multiple choice, then every card typed. Today's answers don't
 * matter, since practice saves nothing.
 */
export const practiceSession = (live: StoredCard[]): Session =>
  stagedSession(practiceStages(live), {});

/** A practice round's stages: every word as multiple choice, then every word typed. */
export const practiceStages = (live: StoredCard[]): Stage[] => [
  { game: 'choice', cards: live },
  { game: 'typing', cards: live },
];

/**
 * Answers a pending card: the current one unless `key` names another (matching answers cards in
 * the order they're tapped). `record` says whether the answer feeds the scheduler: a re-ask
 * doesn't, so a card is rated once a day. A first-pass miss is asked once more at the end of its
 * stage.
 */
export function answer(
  session: Session,
  outcome: Outcome,
  key = session.pending[0]?.card.key,
): { session: Session; record: boolean } {
  const at = session.pending.findIndex((item) => item.card.key === key);
  if (at < 0) return { session, record: false };
  const item = session.pending[at];
  const rest = session.pending.filter((_, i) => i !== at);
  const firstMiss = !item.reask && outcome === 'wrong';
  const again = firstMiss ? [{ ...item, reask: true }] : [];
  // Asked again at the end of its own stage, so the stages stay in one piece.
  const later = rest.findIndex((other) => (other.stage ?? 0) > (item.stage ?? 0));
  const end = later < 0 ? rest.length : later;
  return {
    session: {
      ...session,
      pending: [...rest.slice(0, end), ...again, ...rest.slice(end)],
      missed: session.missed + (firstMiss ? 1 : 0),
    },
    record: !item.reask,
  };
}
