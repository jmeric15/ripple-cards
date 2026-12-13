import { useMemo, useState } from 'preact/hooks';
import { Pip } from '../design/Pip';
import type { Outcome } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { choiceOutcome, questionFor } from './choice';
import { ChoiceCardView } from './ChoiceCardView';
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

/** What has happened on the current question; reset when the round moves on. */
export interface Step {
  revealed: boolean;
  /** When the question appeared, for the slow-answer rule. */
  shownAt: number;
  pick?: { index: number; at: number };
}

const freshStep = (): Step => ({ revealed: false, shownAt: Date.now() });

interface RoundViewProps {
  session: Session;
  dayKey: string;
  /** The deck's distinct backs (backPool): decides the game and supplies the options. */
  pool: string[];
  step: Step;
  error?: string;
  onReveal: () => void;
  onPick: (index: number) => void;
  onAnswer: (outcome: Outcome) => void;
  onExit: () => void;
}

/** A round for a given session and step; `Round` supplies the state and actions. */
export function RoundView({
  session,
  dayKey,
  pool,
  step,
  error,
  onReveal,
  onPick,
  onAnswer,
  onExit,
}: RoundViewProps) {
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
  const question = questionFor(head.card, pool, `${dayKey}|${head.card.key}`, head.reask);
  const { pick } = step;
  return (
    <section class="round">
      <p class="muted">{session.pending.length} left</p>
      {error && (
        <div class="card" role="alert">
          <p>{error}</p>
        </div>
      )}
      {question.kind === 'choice' ? (
        <ChoiceCardView
          card={head.card}
          options={question.options}
          answer={question.answer}
          picked={pick?.index}
          onPick={onPick}
          onNext={() =>
            pick && onAnswer(choiceOutcome(pick.index === question.answer, pick.at - step.shownAt))
          }
        />
      ) : (
        <FlipCardView
          card={head.card}
          revealed={step.revealed}
          onReveal={onReveal}
          onAnswer={onAnswer}
        />
      )}
      <button type="button" class="btn btn--ghost" onClick={onExit}>
        Stop
      </button>
    </section>
  );
}

/** Today's round over its cards not yet answered today; answers are saved as they go. */
export function Round({
  day,
  live,
  pool,
  onExit,
}: {
  day: DayRecord;
  live: StoredCard[];
  pool: string[];
  onExit: () => void;
}) {
  const [session, setSession] = useState(() => startSession(live, day.answered));
  const [step, setStep] = useState(freshStep);
  const [error, setError] = useState<string>();
  // Made once per day, so its in-flight flag outlives re-renders.
  const answerOnce = useMemo(
    () =>
      oneAtATime(async (current: Session, outcome: Outcome) => {
        const result = await submitAnswer(current, outcome, day.day, Date.now());
        setSession(result.session);
        setError(result.error);
        if (!result.error) setStep(freshStep());
      }),
    [day.day],
  );
  return (
    <RoundView
      session={session}
      dayKey={day.day}
      pool={pool}
      step={step}
      error={error}
      onReveal={() => setStep({ ...step, revealed: true })}
      onPick={(index) => setStep({ ...step, pick: step.pick ?? { index, at: Date.now() } })}
      onAnswer={(outcome) => void answerOnce(session, outcome)}
      onExit={onExit}
    />
  );
}
