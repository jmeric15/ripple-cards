import type { Outcome } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';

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
  pending: { card: StoredCard; reask: boolean }[];
  /** Cards answered wrong the first time this session, for the round's summary. */
  missed: number;
}

/** A session over the live cards not yet answered today, so a half-done day resumes. */
export function startSession(live: StoredCard[], answered: DayRecord['answered']): Session {
  return {
    pending: live.filter((c) => !(c.key in answered)).map((card) => ({ card, reask: false })),
    missed: 0,
  };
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
  const again = firstMiss ? [{ card: item.card, reask: true }] : [];
  return {
    session: {
      ...session,
      pending: [...rest, ...again],
      missed: session.missed + (firstMiss ? 1 : 0),
    },
    record: !item.reask,
  };
}
