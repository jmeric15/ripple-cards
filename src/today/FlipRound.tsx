import { useMemo, useState } from 'preact/hooks';
import { Pip } from '../design/Pip';
import type { Outcome } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { FlipCardView } from './FlipCardView';
import { answer, startSession, type Session } from './session';
import { recordAnswer } from './todayActions';

/**
 * Answers the current card, saving it when it counts (not a re-ask). If the save fails, the
 * session is returned unchanged with the message, so the same card can be answered again.
 */
export async function submitAnswer(
  session: Session,
  outcome: Outcome,
  dayKey: string,
  now: number,
  save = recordAnswer,
): Promise<{ session: Session; error?: string }> {
  const head = session.pending[0];
  const next = answer(session, outcome);
  if (head && next.record) {
    const saved = await save(dayKey, head.card.key, outcome, now);
    if (!saved.ok) return { session, error: saved.message };
  }
  return { session: next.session };
}

/** Wraps `fn` so a call made while one is still running is ignored: a double tap answers once. */
export function oneAtATime<A extends unknown[], R>(fn: (...args: A) => Promise<R>) {
  let running = false;
  return async (...args: A): Promise<R | undefined> => {
    if (running) return undefined;
    running = true;
    try {
      return await fn(...args);
    } finally {
      running = false;
    }
  };
}

interface FlipRoundViewProps {
  session: Session;
  revealed: boolean;
  error?: string;
  onReveal: () => void;
  onAnswer: (outcome: Outcome) => void;
  onExit: () => void;
}

/** A round of flip cards for a given session; `FlipRound` supplies the state and actions. */
export function FlipRoundView({
  session,
  revealed,
  error,
  onReveal,
  onAnswer,
  onExit,
}: FlipRoundViewProps) {
  const head = session.pending[0];
  if (!head) {
    return (
      <section class="round">
        <Pip pose="cheering" size={96} />
        <h2>Round done</h2>
        <button type="button" class="btn" onClick={onExit}>
          Back to today
        </button>
      </section>
    );
  }
  return (
    <section class="round">
      <p class="muted">{session.pending.length} left</p>
      {error && (
        <div class="card" role="alert">
          <p>{error}</p>
        </div>
      )}
      <FlipCardView card={head.card} revealed={revealed} onReveal={onReveal} onAnswer={onAnswer} />
      <button type="button" class="btn btn--ghost" onClick={onExit}>
        Stop
      </button>
    </section>
  );
}

/** Today's flip-card round over the cards not yet answered today; answers are saved as they go. */
export function FlipRound({
  day,
  live,
  onExit,
}: {
  day: DayRecord;
  live: StoredCard[];
  onExit: () => void;
}) {
  const [session, setSession] = useState(() => startSession(live, day.answered));
  const [revealed, setRevealed] = useState(false);
  const [error, setError] = useState<string>();
  // Made once per day, so its in-flight flag outlives re-renders.
  const answerOnce = useMemo(
    () =>
      oneAtATime(async (current: Session, outcome: Outcome) => {
        const result = await submitAnswer(current, outcome, day.day, Date.now());
        setSession(result.session);
        setError(result.error);
        if (!result.error) setRevealed(false);
      }),
    [day.day],
  );
  return (
    <FlipRoundView
      session={session}
      revealed={revealed}
      error={error}
      onReveal={() => setRevealed(true)}
      onAnswer={(outcome) => void answerOnce(session, outcome)}
      onExit={onExit}
    />
  );
}
