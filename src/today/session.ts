import type { Outcome } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';

/**
 * Today's cards in queue order (reviews, then new cards). Skips a key with no card (re-keyed by an
 * import since the queue was built) and an archived card.
 */
export function liveQueue(day: DayRecord, cards: StoredCard[]): StoredCard[] {
  const byKey = new Map(cards.map((card) => [card.key, card]));
  return [...day.reviews, ...day.newCards]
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
}

/** A session over the live cards not yet answered today, so a half-done day resumes. */
export function startSession(live: StoredCard[], answered: DayRecord['answered']): Session {
  return {
    pending: live.filter((c) => !(c.key in answered)).map((card) => ({ card, reask: false })),
  };
}

/**
 * Answers the current card. `record` says whether the answer feeds the scheduler: a re-ask
 * doesn't, so a card is rated once a day. A first-pass miss is asked once more at the end.
 */
export function answer(session: Session, outcome: Outcome): { session: Session; record: boolean } {
  const [head, ...rest] = session.pending;
  if (!head) return { session, record: false };
  const again = !head.reask && outcome === 'wrong' ? [{ card: head.card, reask: true }] : [];
  return { session: { pending: [...rest, ...again] }, record: !head.reask };
}
