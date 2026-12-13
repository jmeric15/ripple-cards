import { useMemo, useState } from 'preact/hooks';
import { Pip } from '../design/Pip';
import type { Outcome } from '../schedule/scheduler';
import type { DayRecord, StoredCard } from '../storage/db';
import { choiceOutcome, questionFor } from './choice';
import { ChoiceCardView } from './ChoiceCardView';
import { FlipCardView } from './FlipCardView';
import {
  applyTapResult,
  backOrder,
  nextBoard,
  tapTile,
  type MatchStep,
  type RunnerState,
  type Tile,
} from './matching';
import { MatchBoardView } from './MatchBoardView';
import type { Game } from './rounds';
import { TypeCardView } from './TypeCardView';
import { checkTyped, type TypedAnswer } from './typing';
import { answer, startSession, type Session } from './session';
import { recordAnswer } from './todayActions';

/**
 * Answers the current card (or the one `key` names), saving it when it counts (not a re-ask). If the save fails, the
 * session is returned unchanged with the message, so the same card can be answered again.
 */
export async function submitAnswer(
  session: Session,
  outcome: Outcome,
  dayKey: string,
  now: number,
  save = recordAnswer,
  key = session.pending[0]?.card.key,
): Promise<{ session: Session; error?: string }> {
  const next = answer(session, outcome, key);
  if (key && next.record) {
    const saved = await save(dayKey, key, outcome, now);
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
  typed?: TypedAnswer;
}

const freshStep = (): Step => ({ revealed: false, shownAt: Date.now() });

/** The step once `text` is typed for `card`; only the first answer to a question counts. */
export function withTyped(
  step: Step,
  text: string,
  card: StoredCard,
  accentsMustMatch = false,
): Step {
  if (step.typed) return step;
  return { ...step, typed: { text, result: checkTyped(text, card.back, accentsMustMatch) } };
}

interface RoundViewProps {
  session: Session;
  dayKey: string;
  /** The deck's distinct backs (backPool): decides the game and supplies the options. */
  pool: string[];
  /** The round's game; multiple choice still falls back to a flip card for a small deck. */
  game: Game;
  step: Step;
  error?: string;
  onReveal: () => void;
  onPick: (index: number) => void;
  onSubmit: (text: string) => void;
  onAnswer: (outcome: Outcome) => void;
  onExit: () => void;
  /** The board in play in a matching round; without one, what's left plays as flip cards. */
  matching?: {
    step: MatchStep;
    cards: StoredCard[];
    onTap: (tile: Tile) => void;
    onNext: () => void;
  };
}

/** A round for a given session and step; `Round` supplies the state and actions. */
export function RoundView({
  session,
  dayKey,
  pool,
  game,
  step,
  error,
  onReveal,
  onPick,
  onSubmit,
  onAnswer,
  onExit,
  matching,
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
  const question = (() => {
    if (matching) return { kind: 'matching' } as const;
    if (game === 'typing') return { kind: 'typing' } as const;
    if (game === 'matching') return { kind: 'flip' } as const;
    return questionFor(head.card, pool, `${dayKey}|${head.card.key}`, head.reask);
  })();
  const cardOf = (key: string) => matching?.cards.find((card) => card.key === key);
  const { pick, typed } = step;
  return (
    <section class="round">
      <p class="muted" data-focus="screen" tabIndex={-1}>
        {session.pending.length} left
      </p>
      {error && (
        <div class="card" role="alert">
          <p>{error}</p>
        </div>
      )}
      {matching && (
        <MatchBoardView
          fronts={matching.step.board.map(cardOf).filter((card) => card !== undefined)}
          backs={backOrder(matching.step.board, dayKey)
            .map(cardOf)
            .filter((card) => card !== undefined)}
          matched={matching.step.matched}
          selected={matching.step.selected}
          last={matching.step.last}
          onTap={matching.onTap}
          onNext={matching.onNext}
        />
      )}
      {question.kind === 'typing' && (
        // Keyed per question so each one, a re-ask too, starts with an empty box.
        <TypeCardView
          key={`${head.card.key}|${head.reask}`}
          card={head.card}
          typed={typed}
          onSubmit={onSubmit}
          onNext={() => typed && onAnswer(typed.result)}
        />
      )}
      {question.kind === 'choice' && (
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
      )}
      {question.kind === 'flip' && (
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
  game,
  onExit,
  accentsMustMatch = false,
}: {
  day: DayRecord;
  live: StoredCard[];
  pool: string[];
  game: Game;
  onExit: () => void;
  /** The setting: a typed answer's accents must match the card's. */
  accentsMustMatch?: boolean;
}) {
  const [session, setSession] = useState(() => startSession(live, day.answered));
  const [step, setStep] = useState(freshStep);
  const [error, setError] = useState<string>();
  // A matching round's board and the cards it put off to the flip-card end.
  const [match, setMatch] = useState(() =>
    game === 'matching'
      ? {
          step: { board: nextBoard(session, live, []), matched: [] } as MatchStep,
          deferred: [] as string[],
        }
      : undefined,
  );
  // One handler for every tap, so a tap made while a save is in flight is dropped, not applied
  // on top of the step that save will set.
  const tapOnce = useMemo(
    () =>
      oneAtATime(async (state: RunnerState, tile: Tile, cards: StoredCard[]) => {
        const result = tapTile(state.step, state.session, cards, tile);
        setError(undefined);
        let saved: boolean | undefined;
        if ('answer' in result) {
          const { key, outcome } = result.answer;
          const submitted = await submitAnswer(
            state.session,
            outcome,
            day.day,
            Date.now(),
            recordAnswer,
            key,
          );
          saved = !submitted.error;
          setError(submitted.error);
        }
        const next = applyTapResult(state, result, saved);
        setSession(next.session);
        setMatch({ step: next.step, deferred: next.deferred });
      }),
    [day.day],
  );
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
      game={game}
      step={step}
      error={error}
      onReveal={() => setStep({ ...step, revealed: true })}
      onPick={(index) => setStep({ ...step, pick: step.pick ?? { index, at: Date.now() } })}
      onSubmit={(text) => {
        const head = session.pending[0];
        if (head) setStep(withTyped(step, text, head.card, accentsMustMatch));
      }}
      onAnswer={(outcome) => void answerOnce(session, outcome)}
      onExit={onExit}
      matching={
        match && match.step.board.length > 0
          ? {
              step: match.step,
              cards: live,
              onTap: (tile) => void tapOnce({ session, ...match }, tile, live),
              onNext: () =>
                setMatch({
                  ...match,
                  step: { board: nextBoard(session, live, match.deferred), matched: [] },
                }),
            }
          : undefined
      }
    />
  );
}
