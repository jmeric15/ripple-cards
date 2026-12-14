import { useMemo, useRef, useState } from 'preact/hooks';
import { useFocusOnChange } from '../design/focus';
import { motion } from '../design/tokens';
import { Icon } from '../design/Icon';
import { Pip } from '../design/Pip';
import type { Outcome } from '../schedule/scheduler';
import { appAudio, playCue, type Cue } from '../sound/sound';
import type { DayRecord, StoredCard } from '../storage/db';
import { choiceOutcome, questionFor } from './choice';
import { ChoiceCardView } from './ChoiceCardView';
import { FlipCardView } from './FlipCardView';
import { IntroCardView } from './IntroCardView';
import {
  applyTapResult,
  backOrder,
  boardDone,
  hasNextBoard,
  nextBoard,
  tapCue,
  tapTile,
  type MatchStep,
  type RunnerState,
  type Tile,
} from './matching';
import { MatchBoardView } from './MatchBoardView';
import type { Game } from './rounds';
import { TypeCardView } from './TypeCardView';
import { checkTyped, type TypedAnswer } from './typing';
import { answer, pendingReasks, practiceSession, startSession, type Session } from './session';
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
  pick?: { index: number };
  typed?: TypedAnswer;
  /** When a flip card was turned over, so a grade can wait for the turn to end. */
  revealedAt?: number;
}

const FLIP_MS = parseInt(motion.flip, 10);
const ENTER_MS = parseInt(motion.base, 10);

/**
 * Whether a new word has been on screen long enough to move on from. Every intro card puts Got it
 * in the same place, so a double tap would otherwise skip the word sliding in underneath it.
 */
export const introReady = (shownAt: number, now: number) => now - shownAt >= ENTER_MS;

/**
 * Whether a flip card has finished turning, so it can be graded. A second tap on Show answer lands
 * where the grades appear: until the turn ends it would grade a card whose answer wasn't read.
 */
export function gradeReady(step: Step, now: number): boolean {
  return step.revealedAt !== undefined && now - step.revealedAt >= FLIP_MS;
}

/** The tone for an answer: Hard answers (a pick, a typo) show as right, so they sound right too. */
export const answerCue = (outcome: Outcome): Cue => (outcome === 'wrong' ? 'wrong' : 'right');

const freshStep = (): Step => ({ revealed: false });

const target = (name: string) => `[data-focus="${name}"]`;

/**
 * What's on stage: the new word being introduced, else the head question (a re-ask is its own) or
 * the matching board in play. A pair matched mid-board keeps the key. Undefined once the round is
 * done.
 */
export function questionKey(
  session: Session,
  match?: { step: MatchStep },
  intro?: StoredCard,
): string | undefined {
  if (intro) return `intro|${intro.key}`;
  const head = session.pending[0];
  if (!head) return undefined;
  if (match && match.step.board.length > 0) return `board|${match.step.board.join(' ')}`;
  // A practice round asks each card twice, so its game is part of which question this is.
  return head.game
    ? `q|${head.card.key}|${head.game}|${head.reask}`
    : `q|${head.card.key}|${head.reask}`;
}

/**
 * Where focus goes in a round, and the key that moves it there when it changes: each new word's
 * front during the intro, each new question's front, its answer once shown, Next once answered, a
 * new board, a finished board's button, and Round done.
 */
export function roundFocus(
  session: Session,
  step: Step,
  match: { step: MatchStep } | undefined,
  intro?: StoredCard,
): { key: string; selector: string } {
  const key = questionKey(session, match, intro);
  if (!key) return { key: 'done', selector: target('done') };
  if (intro) return { key, selector: target('question') };
  if (match && match.step.board.length > 0) {
    if (boardDone(match.step)) return { key: `${key}|done`, selector: target('next') };
    return { key, selector: target('board') };
  }
  if (step.typed || step.pick) return { key: `${key}|answered`, selector: target('next') };
  if (step.revealed) return { key: `${key}|revealed`, selector: target('answer') };
  return { key, selector: target('question') };
}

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
  /** How many cards the round started with, for the progress bar. */
  total: number;
  /** When this session began and how many cards it had to answer, for Round done's summary. */
  started: { at: number; cards: number };
  session: Session;
  dayKey: string;
  /** The deck's distinct backs (backPool): decides the game and supplies the options. */
  pool: string[];
  /** The round's game; multiple choice still falls back to a flip card for a small deck. */
  game: Game;
  /** A practice round: says that nothing is saved, and Round done counts answers, not cards. */
  practice?: boolean;
  step: Step;
  error?: string;
  onReveal: () => void;
  /** A choice picked, and whether it's the answer (only the view knows the question). */
  onPick: (index: number, right: boolean) => void;
  onSubmit: (text: string) => void;
  onAnswer: (outcome: Outcome) => void;
  /** A flip card graded; its tone plays with the answer, once per grade. */
  onGrade: (outcome: Outcome) => void;
  onExit: () => void;
  /** The new word being introduced, with the action that moves on; the game waits until none. */
  intro?: { card: StoredCard; onNext: () => void };
  /** The board in play in a matching round; without one, what's left plays as flip cards. */
  matching?: {
    step: MatchStep;
    cards: StoredCard[];
    onTap: (tile: Tile) => void;
    onNext: () => void;
    nextLabel: string;
  };
}

/** "45 s" or "2 min 5 s": whole seconds, never below zero. */
export function formatElapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  return minutes === 0 ? `${seconds} s` : `${minutes} min ${seconds % 60} s`;
}

/** The end of a round: Pip cheers in, then how it went, then the way back. */
export function RoundDone({
  cards,
  missed,
  startedAt,
  onExit,
  unit = ['card', 'cards'],
}: {
  /** Cards this session answered; none (a round opened already done) shows no summary. */
  cards: number;
  /** What `cards` counts, singular and plural: a practice round counts answers. */
  unit?: [string, string];
  missed: number;
  startedAt: number;
  onExit: () => void;
}) {
  // Nothing on Round done changes state, so this renders once, as the round ends.
  const elapsed = Date.now() - startedAt;
  const tiles: [string, string][] = [
    [String(cards), cards === 1 ? unit[0] : unit[1]],
    [`${Math.round(((cards - missed) / cards) * 100)}%`, 'right first time'],
    [formatElapsed(elapsed), 'to finish'],
  ];
  return (
    <section class="round">
      <Pip pose="cheering" size={96} animate />
      <h2 data-focus="done" tabIndex={-1}>
        Round done
      </h2>
      {cards > 0 && (
        <ul class="round-summary">
          {tiles.map(([value, words], i) => (
            <li key={words} style={{ '--i': i }}>
              <b>{value}</b> {words}
            </li>
          ))}
        </ul>
      )}
      <div class="round-actions">
        <button type="button" class="btn btn--block" onClick={onExit}>
          Back to today
        </button>
      </div>
    </section>
  );
}

/** A round for a given session and step; `Round` supplies the state and actions. */
export function RoundView({
  session,
  total,
  started,
  dayKey,
  pool,
  game: roundGame,
  practice = false,
  step,
  error,
  onReveal,
  onPick,
  onSubmit,
  onAnswer,
  onGrade,
  onExit,
  intro,
  matching,
}: RoundViewProps) {
  const head = session.pending[0];
  if (!head) {
    return (
      <RoundDone
        cards={started.cards}
        missed={session.missed}
        startedAt={started.at}
        onExit={onExit}
        unit={practice ? ['answer', 'answers'] : undefined}
      />
    );
  }
  const game = head.game ?? roundGame;
  const question = (() => {
    if (intro) return { kind: 'intro' } as const;
    if (matching) return { kind: 'matching' } as const;
    if (game === 'typing') return { kind: 'typing' } as const;
    if (game === 'matching') return { kind: 'flip' } as const;
    // A practice item salts the seed, so its options aren't laid out as in today's own round.
    const seed = head.game
      ? `${dayKey}|${head.card.key}|${head.game}`
      : `${dayKey}|${head.card.key}`;
    return questionFor(head.card, pool, seed, head.reask);
  })();
  const cardOf = (key: string) => matching?.cards.find((card) => card.key === key);
  const { pick, typed } = step;
  return (
    <section class="round">
      <RoundHead session={session} total={total} game={game} onExit={onExit} />
      {/* Opening a screen focuses data-focus="screen": in practice, the notice, read first. */}
      {practice && (
        <p class="muted" data-focus="screen" tabIndex={-1}>
          Practice — nothing is saved
        </p>
      )}
      <p class="muted" data-focus={practice ? undefined : 'screen'} tabIndex={-1}>
        {session.pending.length} left
      </p>
      {error && (
        <div class="card" role="alert">
          <p>{error}</p>
        </div>
      )}
      {/* Keyed per question, so each one slides in; a matched pair keeps the board in place. */}
      <div key={questionKey(session, matching, intro?.card)} class="round-stage question-enter">
        {question.kind === 'intro' && intro && (
          <IntroCardView card={intro.card} onNext={intro.onNext} />
        )}
        {question.kind === 'matching' && matching && (
          <MatchBoardView
            fronts={matching.step.board.map(cardOf).filter((card) => card !== undefined)}
            backs={backOrder(matching.step.board, dayKey)
              .map(cardOf)
              .filter((card) => card !== undefined)}
            matched={matching.step.matched}
            selected={matching.step.selected}
            last={matching.step.last}
            missed={matching.step.missed}
            onTap={matching.onTap}
            onNext={matching.onNext}
            nextLabel={matching.nextLabel}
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
            onPick={(index) => onPick(index, index === question.answer)}
            onNext={() => pick && onAnswer(choiceOutcome(pick.index === question.answer))}
          />
        )}
        {question.kind === 'flip' && (
          <FlipCardView
            card={head.card}
            revealed={step.revealed}
            onReveal={onReveal}
            onAnswer={(outcome) => gradeReady(step, Date.now()) && onGrade(outcome)}
          />
        )}
      </div>
    </section>
  );
}

/** The close button and a bar of how many of the round's cards are done, in the game's colour. */
function RoundHead({
  session,
  total,
  game,
  onExit,
}: Pick<RoundViewProps, 'session' | 'total' | 'game' | 'onExit'>) {
  // A re-ask repeats its question's card and game, so a wrong answer never moves the bar back.
  const done = total - new Set(session.pending.map((item) => `${item.card.key}|${item.game}`)).size;
  return (
    <div class="round-head">
      <button type="button" class="btn--close" onClick={onExit}>
        <Icon name="x" />
        <span class="visually-hidden">Stop</span>
      </button>
      <div
        class="round-progress"
        role="progressbar"
        aria-label="Round progress"
        // Read as "1 of 6 done", not the percentage VoiceOver would make of valuenow alone.
        aria-valuetext={`${done} of ${total} done`}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
      >
        <span
          class={`round-progress__fill round-progress__fill--${game}`}
          style={{ transform: `scaleX(${done / total})` }}
        />
      </div>
    </div>
  );
}

/** Today's round over its cards not yet answered today; answers are saved as they go. */
export function Round({
  day,
  live,
  pool,
  game,
  onExit,
  intro = false,
  accentsMustMatch = false,
  sound = false,
  practice = false,
  reasks = [],
}: {
  day: DayRecord;
  live: StoredCard[];
  pool: string[];
  game: Game;
  /** Leaving: Stop or Round done's Back, with the keys of the misses still to be asked again. */
  onExit: (reasks: string[]) => void;
  /** A New words round: each unanswered card is shown, word and answer, before the game. */
  intro?: boolean;
  /** The setting: a typed answer's accents must match the card's. */
  accentsMustMatch?: boolean;
  /** The setting: play a tone with each result. */
  sound?: boolean;
  /** Keep going's practice: each card as multiple choice then typed, and nothing is saved. */
  practice?: boolean;
  /** Misses kept from an earlier visit today, asked again at the end (keys outside the round are ignored). */
  reasks?: string[];
}) {
  const [session, setSession] = useState(() =>
    practice ? practiceSession(live) : startSession(live, day.answered, reasks),
  );
  // Kept re-asks aren't new answers: Round done counts, and the intro shows, only first answers.
  const [firstPass] = useState(() => session.pending.filter((item) => !item.reask));
  const [started] = useState(() => ({ at: Date.now(), cards: firstPass.length }));
  const [step, setStep] = useState(freshStep);
  // Fixed at the start, so the intro shows the cards the session will ask, nothing answered.
  const [introLeft, setIntroLeft] = useState(() => ({
    cards: intro ? firstPass.map((item) => item.card) : [],
    shownAt: Date.now(),
  }));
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
  // Practice leaves the day, the schedule and the log as they are.
  const save: typeof recordAnswer = practice ? async () => ({ ok: true, day }) : recordAnswer;
  // Played inside the tap's own handler, before any save, so iOS lets the audio start.
  const play = (cue: Cue | undefined) => {
    if (sound && cue) playCue(cue, appAudio());
  };
  // One handler for every tap, so a tap made while a save is in flight is dropped, not applied
  // on top of the step that save will set.
  const tapOnce = useMemo(
    () =>
      oneAtATime(async (state: RunnerState, tile: Tile, cards: StoredCard[]) => {
        const result = tapTile(state.step, state.session, cards, tile);
        play(tapCue(state.step, result.step));
        setError(undefined);
        let saved: boolean | undefined;
        if ('answer' in result) {
          const { key, outcome } = result.answer;
          const submitted = await submitAnswer(
            state.session,
            outcome,
            day.day,
            Date.now(),
            save,
            key,
          );
          saved = !submitted.error;
          setError(submitted.error);
        }
        const next = applyTapResult(state, result, saved);
        if (next.session.pending.length === 0) play('done');
        setSession(next.session);
        setMatch({ step: next.step, deferred: next.deferred });
      }),
    [day.day, sound],
  );
  // Made once per day, so its in-flight flag outlives re-renders.
  const answerOnce = useMemo(
    () =>
      // A flip grade brings its tone, played inside this guard so a double tap plays one.
      oneAtATime(async (current: Session, outcome: Outcome, cue?: Cue) => {
        play(cue);
        const result = await submitAnswer(current, outcome, day.day, Date.now(), save);
        if (!result.error && result.session.pending.length === 0) play('done');
        setSession(result.session);
        setError(result.error);
        if (!result.error) setStep(freshStep());
      }),
    [day.day, sound],
  );
  const root = useRef<HTMLDivElement>(null);
  const introCard = introLeft.cards[0];
  const focus = roundFocus(session, step, match, introCard);
  useFocusOnChange(root, focus.key, focus.selector);
  const view = (
    <RoundView
      session={session}
      total={practice ? started.cards : live.length}
      started={started}
      dayKey={day.day}
      pool={pool}
      game={game}
      practice={practice}
      step={step}
      error={error}
      onReveal={() => setStep({ ...step, revealed: true, revealedAt: Date.now() })}
      onPick={(index, right) => {
        if (step.pick) return; // only the first pick counts
        play(answerCue(choiceOutcome(right)));
        setStep({ ...step, pick: { index } });
      }}
      onSubmit={(text) => {
        const head = session.pending[0];
        if (!head || step.typed) return; // only the first answer counts
        const next = withTyped(step, text, head.card, accentsMustMatch);
        play(next.typed && answerCue(next.typed.result));
        setStep(next);
      }}
      onAnswer={(outcome) => void answerOnce(session, outcome)}
      onGrade={(outcome) => void answerOnce(session, outcome, answerCue(outcome))}
      onExit={() => onExit(pendingReasks(session))}
      intro={
        introCard && {
          card: introCard,
          onNext: () => {
            const now = Date.now();
            if (!introReady(introLeft.shownAt, now)) return;
            setIntroLeft({ cards: introLeft.cards.slice(1), shownAt: now });
          },
        }
      }
      matching={
        match && match.step.board.length > 0
          ? {
              step: match.step,
              cards: live,
              onTap: (tile) => void tapOnce({ session, ...match }, tile, live),
              nextLabel: hasNextBoard(session, live, match.deferred) ? 'Next board' : 'Continue',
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
  return (
    <div ref={root} class="round-root">
      {view}
    </div>
  );
}
