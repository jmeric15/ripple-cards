import type { Outcome } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import type { Game } from './rounds';

/**
 * The cards for `keys`, in that order. Skips a key with no card (re-keyed by an import since the
 * day's queue was built) and an archived card.
 */
export function liveCards(keys: string[], cards: StoredCard[]): StoredCard[] {
  const byKey = new Map(cards.map((card) => [card.key, card]));
  return keys
    .map((key) => byKey.get(key))
    .filter((card): card is StoredCard => card !== undefined && !card.archived);
}

/** How far through today's live cards the user is. An empty queue counts as complete. */
export function todayProgress(day: DayRecord, live: StoredCard[]) {
  const total = live.length;
  const done = live.filter((card) => card.key in day.answered).length;
  return { done, total, complete: done === total };
}

/** The cards still to ask in a session; `reask` marks a missed card asked again at the end. */
export interface Session {
  /** `game` overrides the round's game for that question (a practice round's two passes). */
  pending: { card: StoredCard; reask: boolean; game?: Game }[];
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

/** The keys of the misses still waiting to be asked again. */
export const pendingReasks = (session: Session): string[] =>
  session.pending.filter((item) => item.reask).map((item) => item.card.key);

/** Re-asks kept for the rest of a day (in memory), by card key. */
export interface KeptReasks {
  day: string;
  keys: string[];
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
 * A practice round: every card as multiple choice, then every card typed. Today's answers don't
 * matter, since practice saves nothing.
 */
export function practiceSession(live: StoredCard[]): Session {
  const pass = (game: Game) => live.map((card) => ({ card, reask: false, game }));
  return { pending: [...pass('choice'), ...pass('typing')], missed: 0 };
}

/**
 * Answers a pending card: the current one unless `key` names another (matching answers cards in
 * the order they're tapped). `record` says whether the answer feeds the scheduler: a re-ask
 * doesn't, so a card is rated once a day. A first-pass miss is asked once more at the end.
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
  return {
    session: {
      ...session,
      pending: [...rest, ...again],
      missed: session.missed + (firstMiss ? 1 : 0),
    },
    record: !item.reask,
  };
}
