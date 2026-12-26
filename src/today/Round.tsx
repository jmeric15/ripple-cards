import { backSide, baseKeyOf, isReverseKey, reverseOf, wordOf } from '../cards/reverse';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useFocusOnChange } from '../design/focus';
import { motion } from '../design/tokens';
import { Icon } from '../design/Icon';
import { Pip } from '../design/Pip';
import { LevelChip } from '../progress/LevelChip';
import { stepCount, stopAt, stopReached, type Stop } from '../progress/journey';
import type { Outcome } from '../schedule/scheduler';
import { bestRun } from '../progress/history';
import { levelRise, STUCK_LAPSES, type LevelRise } from '../schedule/stage';
import { DEFAULT_SETTINGS } from '../settings/settings';
import { appAudio, playCue, type Cue } from '../sound/sound';
import type { DayRecord, StoredCard, WrongPick } from '../storage/db';
import { CardFormScreen } from '../cards/CardForm';
import { useStoredPictures } from '../cards/CardPicture';
import {
  askedCard,
  choiceOutcome,
  editedFronts,
  editedPool,
  gameFor,
  optionPool,
  pickWordFor,
  pickWordPool,
  questionFor,
  seededRandom,
  type FrontGroups,
} from './choice';
import { advanceDelay, scheduleAdvance } from './AnswerPanel';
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
import { isTileGame, isTypedGame, playedGame, STAGE_LINES, stageName, type Game } from './rounds';
import { TypeCardView } from './TypeCardView';
import { checkBuilt, placeTile, puzzleOf, removeAt, type Puzzle } from './unscramble';
import { UnscrambleView } from './UnscrambleView';
import { checkTyped, firstAnswer, hintable, type TypedAnswer } from './typing';
import {
  answer,
  pendingReasks,
  practiceStages,
  stagedSession,
  withEditedWord,
  type RunnerAnswer,
  type Session,
  type Stage,
} from './session';
import { recordAnswer, undoAnswer, type Rise, type UndoToken } from './todayActions';
import {
  answerSwipe,
  applySwipeResult,
  currentSwipe,
  startSwipes,
  withEditedSwipe,
  type SwipeQuestion,
  type SwipeResult,
  type SwipeRun,
  type SwipeState,
} from './swipe';
import { useSwipe, type Swipe } from './SwipeCard';
import { SwipeStageView, type SwipeAnswered } from './SwipeStageView';
import { expectedAnswer, gapOf } from './gap';

/** The answer a hint line shows for `back`, or none when it has no letter to hint. */
const hintFor = (back: string) => {
  const answer = firstAnswer(back);
  return hintable(answer) ? answer : undefined;
};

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
  picked?: WrongPick,
): Promise<{ session: Session; error?: string; rise?: Rise; recorded?: true; undo?: UndoToken }> {
  const next = answer(session, outcome, key);
  if (!key || !next.record) return { session: next.session };
  const saved = await save(dayKey, key, outcome, now, picked);
  if (!saved.ok) return { session, error: saved.message };
  return { session: next.session, rise: saved.rise, recorded: true, undo: saved.undo };
}

/** The last saved answer, for Undo: its token, the session it was given in, and whether it
 * raised a level (so Round done's list drops that rise only). */
interface LastSaved {
  token: UndoToken;
  sessionBefore: Session;
  rose: boolean;
}

/** The round's rises with `rise` added, if there is one (the same list when there isn't). */
export const addRise = (rises: Rise[], rise: Rise | undefined): Rise[] =>
  rise ? [...rises, rise] : rises;

/** Wraps `fn` so a call made while one is still running is ignored: a double tap answers once. */
export function oneAtATime<A extends unknown[], R>(fn: (...args: A) => Promise<R>) {
  let running = false;
  const guarded = async (...args: A): Promise<R | undefined> => {
    if (running) return undefined;
    running = true;
    try {
      return await fn(...args);
    } finally {
      running = false;
    }
  };
  return Object.assign(guarded, { busy: () => running });
}

/** What has happened on the current question; reset when the round moves on. */
export interface Step {
  revealed: boolean;
  /** The option picked and whether it was the answer, kept so Round can time the move on. */
  pick?: { index: number; right: boolean };
  /** A wrong pick's option, for the answer log. */
  picked?: WrongPick;
  typed?: TypedAnswer;
  /** A tile puzzle's tiles placed (indices, in slot order), how many it deals, and once checked, its result. */
  built?: { placed: number[]; tileCount: number; result?: 'right' | 'wrong' };
  /** When a flip card was turned over, so a grade can wait for the turn to end. */
  revealedAt?: number;
  /**
   * When the pick or typed answer was given: the answer panel's level chip and the save both use
   * it, since the scheduler counts days on UTC dates and Next may come after midnight.
   */
  answeredAt?: number;
  /** The answer panel was tapped, or Edit word opened: this answer waits for Next. */
  held?: true;
}

const FLIP_MS = parseInt(motion.flip, 10);
const ENTER_MS = parseInt(motion.base, 10);

/**
 * Whether a new word has been on screen long enough to move on from. Every intro card puts Got it
 * in the same place, so a double tap would otherwise skip the word sliding in underneath it.
 */
export const introReady = (shownAt: number, now: number) => now - shownAt >= ENTER_MS;

/**
 * Whether a tap may leave the round: always mid-round, but on Round done only once it has been
 * up a moment, since its Back sits where Next was and a right answer can move on just as Next is tapped.
 */
export const exitReady = (session: Session, doneAt: number, now: number) =>
  session.pending.length > 0 || introReady(doneAt, now);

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

/** The card being edited from the answer panel, the outcome Next would have recorded, and whether the card has saved. */
export interface Editing {
  card: StoredCard;
  outcome: Outcome;
  /** When the answer was given, so the edited answer saves at that time, as Next would. */
  at: number;
  /** The wrong option picked, saved with the answer as Next would. */
  picked?: WrongPick;
  saved?: true;
}

/**
 * The step after Cancel in the card form. Once the card has saved, the panel's pick or typed answer
 * belongs to the old question (its options may have reshuffled), so the edited card is asked again.
 */
export const afterEditCancel = (editing: Editing, step: Step): { step: Step } => ({
  step: editing.saved ? freshStep() : step,
});

const STILL_SAVING = 'Still saving your last answer. Try again.';

const target = (name: string) => `[data-focus="${name}"]`;

/**
 * What's on stage: the Next card before a stage (`nextStage`, its index), the new word being
 * introduced, else the head question (a re-ask is its own), the matching board in play or the swipe
 * stage (`swipeStage`, its index). A mid-board match keeps the key; a swipe stage keeps one, so its
 * status line stays put as each card slides in on its own. Undefined once the round is done.
 */
export function questionKey(
  session: Session,
  match?: { step: MatchStep },
  intro?: StoredCard,
  nextStage?: number,
  swipeStage?: number,
): string | undefined {
  if (nextStage !== undefined) return `stage|${nextStage}`;
  if (intro) return `intro|${intro.key}`;
  const head = session.pending[0];
  if (!head) return undefined;
  if (swipeStage !== undefined) return `swipe|${swipeStage}`;
  if (match && match.step.board.length > 0) return `board|${match.step.board.join(' ')}`;
  // A practice round asks each card twice, so its game is part of which question this is.
  return head.game
    ? `q|${head.card.key}|${head.game}|${head.reask}`
    : `q|${head.card.key}|${head.reask}`;
}

/**
 * Where focus goes on a typing card whose question has `key`: its front, then Next once answered,
 * and Next again after "I was right" (a re-mark removes the button that had focus).
 */
export function typedFocus(key: string, typed?: TypedAnswer): { key: string; selector: string } {
  if (typed?.overruled) return { key: `${key}|overruled`, selector: target('next') };
  if (typed) return { key: `${key}|answered`, selector: target('next') };
  return { key, selector: target('question') };
}

/**
 * Where focus goes in a round, and the key that moves it there when it changes: a Next card's
 * title, each new word's front during the intro, each new question's front, its answer once
 * shown, Next once answered, a new board, a finished board's button, and Round done; while a card
 * is being edited, the form's heading.
 */
export function roundFocus(
  session: Session,
  step: Step,
  match: { step: MatchStep } | undefined,
  intro?: StoredCard,
  nextStage?: number,
  editing = false,
  swipe?: { asked: number; held: boolean },
): { key: string; selector: string } {
  if (editing) return { key: 'edit', selector: target('screen') };
  // A swipe stage's statements, two a word, are counted by answers given; a held miss puts up Next.
  if (swipe?.held) return { key: `swipe|${swipe.asked}|held`, selector: target('next') };
  if (swipe) return { key: `swipe|${swipe.asked}`, selector: target('question') };
  const key = questionKey(session, match, intro, nextStage);
  if (!key) return { key: 'done', selector: target('done') };
  if (intro || nextStage !== undefined) return { key, selector: target('question') };
  if (match && match.step.board.length > 0) {
    if (boardDone(match.step)) return { key: `${key}|done`, selector: target('next') };
    return { key, selector: target('board') };
  }
  if (step.typed) return typedFocus(key, step.typed);
  if (step.pick || step.built?.result) return { key: `${key}|answered`, selector: target('next') };
  // A tile placed or sent back is disabled or gone, which drops VoiceOver's focus: move it on.
  if (step.built) {
    const full = step.built.placed.length === step.built.tileCount;
    const selector = target(full ? 'check' : 'tile');
    return { key: `${key}|built${step.built.placed.length}`, selector };
  }
  if (step.revealed) return { key: `${key}|revealed`, selector: target('answer') };
  return { key, selector: target('question') };
}

/**
 * The step once option `index` (the answer or not: `right`) is picked at `now`, keeping `picked`
 * (the option, when wrong) for the log; only the first pick counts.
 */
export function withPick(
  step: Step,
  index: number,
  now: number,
  right: boolean,
  picked?: WrongPick,
): Step {
  if (step.pick) return step;
  return { ...step, pick: { index, right }, answeredAt: now, ...(picked && { picked }) };
}

/**
 * What Next records for the head's answered question, the level chip the panel shows with it,
 * and, on a stuck word's miss, that miss's number (STUCK_LAPSES; outside practice the miss itself
 * counts towards stuck): RoundView draws them and Round times the move on from them, so the two
 * can't disagree.
 */
export function shownAnswer(
  step: Step,
  head: Session['pending'][number],
  practice: boolean,
): { answered?: Outcome; levelUp?: LevelRise; stuckMiss?: number } {
  // A typed or built answer is its outcome: a right one recalls the word (Good), as a hint or the
  // letters don't give it away; a right pick only spots it (Hard).
  const answered =
    step.typed?.result ?? step.built?.result ?? (step.pick && choiceOutcome(step.pick.right));
  // Re-asks and practice save nothing, so they raise nothing.
  const levelUp =
    answered && step.answeredAt !== undefined && !practice && !head.reask
      ? levelRise(head.card, answered, step.answeredAt)
      : undefined;
  // The miss shown is saved on Next, so it counts (practice saves nothing, so there only a word
  // already stuck shows it). A re-ask's card may or may not hold the round's earlier miss, and that
  // miss already showed the note.
  const lapses = head.card.schedule?.lapses;
  const stuck =
    answered === 'wrong' &&
    !head.reask &&
    lapses !== undefined &&
    lapses + (practice ? 0 : 1) >= STUCK_LAPSES;
  return { answered, levelUp, stuckMiss: stuck ? lapses + 1 : undefined };
}

/** The step once `text` is typed for `answer` at `now`; only the first answer to a question counts. */
export function withTyped(
  step: Step,
  text: string,
  answer: string,
  now: number,
  accentsMustMatch = false,
): Step {
  if (step.typed) return step;
  const typed = { text, result: checkTyped(text, answer, accentsMustMatch) };
  return { ...step, typed, answeredAt: now };
}

interface RoundViewProps {
  /** How many cards the round started with, for the progress bar. */
  total: number;
  /**
   * When this session began, how many cards it had to answer and the steps then (none in
   * practice), for Round done's summary.
   */
  started: { at: number; cards: number; steps?: number; newWords?: number };
  /** When Round done appeared (Round's stageShownAt), for its elapsed time. */
  doneAt?: number;
  /** The round's name ("Recognise", "Review ahead"), for its line and Round done; none for Keep
   * going's new words and practice. */
  title?: string;
  /** The words this round's saved answers levelled up. */
  rises?: Rise[];
  /** The outcomes this session saved, in answer order (re-asks aren't saved). */
  outcomes?: Outcome[];
  session: Session;
  dayKey: string;
  /** The deck's distinct backs (backPool): decides the game and supplies the options. */
  pool: string[];
  /** Each deck's words by meaning (frontGroups): reverse cards' options, Pick the word's words. */
  fronts?: FrontGroups;
  /** The round's game; multiple choice still falls back to a flip card for a small deck. */
  game: Game;
  /** A practice round: says that nothing is saved, and Round done counts answers, not cards. */
  practice?: boolean;
  /** Words you mix up: each word's partners' meanings, by card key, dealt among its options. */
  partners?: Record<string, string[]>;
  step: Step;
  error?: string;
  onReveal: () => void;
  /** A choice picked, whether it's the answer and what it is (only the view knows the question). */
  onPick: (index: number, right: boolean, option: WrongPick) => void;
  onSubmit: (text: string) => void;
  /** A tile puzzle: a tile placed, a filled slot sent back, and Check, each on the question's puzzle. */
  build?: {
    onPlace: (tile: number, puzzle: Puzzle) => void;
    onRemove: (slot: number) => void;
    onCheck: (puzzle: Puzzle) => void;
  };
  onAnswer: (outcome: Outcome) => void;
  /** Edit word in the answer panel, with the outcome its Next would record. */
  onEdit?: (outcome: Outcome) => void;
  /** A tap on the answer panel: the answer waits for Next. */
  onHold?: () => void;
  /** "I was right" on a typed miss: Next then records it as known but hard. */
  onOverrule?: () => void;
  /** Takes back the last saved answer; given only while there is one to take back. */
  onUndo?: () => void;
  /** A flip card graded; its tone plays with the answer, once per grade. */
  onGrade: (outcome: Outcome) => void;
  onExit: () => void;
  /** The Next card shown before a stage; its game waits for Start. */
  nextStage?: NextStage;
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
  /** The swipe stage in play: its card's gesture, the statement (or the miss held) and Next. */
  swipeStage?: {
    swipe: Swipe;
    question: SwipeQuestion;
    last?: SwipeAnswered;
    held: boolean;
    onNext: () => void;
  };
  /** The round's pictures, object URLs by word key (useStoredPictures); a word without has none. */
  pictures?: Record<string, string>;
}

/** The keys of the words whose pictures a round shows: a back-to-front card shares its word's. */
export const pictureKeysOf = (cards: StoredCard[]): string[] => [
  ...new Set(cards.map((card) => baseKeyOf(card.key))),
];

/** A Next card: which stage comes, what it asks and how many words, and the way into it. */
interface NextStage {
  index: number;
  stage: Stage;
  words: number;
  onStart: () => void;
}

/** What a stage asks, in one line: new words are met first, then played. */
const stageLine = ({ game, intro }: Stage) =>
  intro
    ? `Meet each new word, then ${game === 'matching' ? 'match them' : 'pick its answer'}.`
    : STAGE_LINES[game];

/** The card between two stages: "Next: Typing", what it asks, how many words, and Start. */
function NextStageCard({ stage, words, onStart }: NextStage) {
  return (
    <div class="card stage-card">
      <h3 class="stage-card__title" data-focus="question" tabIndex={-1}>
        Next: {stageName(stage)}
      </h3>
      <p>{stageLine(stage)}</p>
      <p class="muted">
        {words} {words === 1 ? 'word' : 'words'}
      </p>
      <div class="round-actions">
        <button type="button" class="btn btn--block" onClick={onStart}>
          Start
        </button>
      </div>
    </div>
  );
}

/** "45 s" or "2 min 5 s": whole seconds, never below zero. */
export function formatElapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  return minutes === 0 ? `${seconds} s` : `${minutes} min ${seconds % 60} s`;
}

/** The end of a round: Pip cheers in, then its result, then the way back. */
export function RoundDone({
  cards,
  missed,
  startedAt,
  onExit,
  unit,
  rises = [],
  stepsAtStart,
  title,
  newWords = 0,
  outcomes = [],
  doneAt,
  error,
  onUndo,
}: {
  /** Cards this session answered; none (a round opened already done) shows no result. */
  cards: number;
  missed: number;
  startedAt: number;
  onExit: () => void;
  /** What a practice round's score counts, singular and plural ("answers"); a round counts cards. */
  unit?: [string, string];
  /** The words this round's saved answers levelled up, in answer order. */
  rises?: Rise[];
  /** Steps when the round began: with the rises, they say which stop the round reached; none, no moment. */
  stepsAtStart?: number;
  /** The round's name ("Recognise", "Review ahead"); none says "Round done". */
  title?: string;
  /** New words the round met. */
  newWords?: number;
  /** The session's saved outcomes in answer order: its best run. */
  outcomes?: Outcome[];
  /** When Round done appeared, so a later re-render (a refused undo) keeps the time; none, now. */
  doneAt?: number;
  /** Why the last action failed (a refused undo). */
  error?: string;
  /** Takes back the last saved answer; given only while there is one. */
  onUndo?: () => void;
}) {
  const elapsed = (doneAt ?? Date.now()) - startedAt;
  const gained = rises.reduce((sum, rise) => sum + rise.to - rise.from, 0);
  const stop =
    stepsAtStart === undefined ? undefined : stopReached(stepsAtStart, stepsAtStart + gained);
  const run = bestRun(outcomes);
  // Each shows only when it happened; coloured by role: coral run, teal new words, purple levels.
  const wins: [number, string, string][] = [
    [run, 'right in a row', 'run'],
    [newWords, newWords === 1 ? 'new word met' : 'new words met', 'met'],
    [rises.length, rises.length === 1 ? 'word levelled up' : 'words levelled up', 'levels'],
  ];
  const won = wins.filter(([value]) => value > 0);
  return (
    <section class="round">
      {stop ? <StopReached stop={stop} /> : <Pip pose="cheering" size={96} animate />}
      <h2
        class="round-result__title"
        data-focus={stop ? undefined : 'done'}
        tabIndex={stop ? undefined : -1}
      >
        {title ? `${title} done` : 'Round done'}
      </h2>
      {cards > 0 && (
        <div class="round-result">
          {/* One paragraph, so VoiceOver reads "5 / 6 right first time" as one phrase. */}
          <p>
            <span class="round-result__score motion-pop">
              {cards - missed} / {cards}
            </span>{' '}
            {unit ? `${cards === 1 ? unit[0] : unit[1]} right first time` : 'right first time'}
          </p>
          <p class="muted">in {formatElapsed(elapsed)}</p>
          {won.length > 0 && (
            <ul class="round-wins">
              {won.map(([value, words, role]) => (
                <li key={role} class={`round-wins__tile round-wins__tile--${role} motion-pop`}>
                  <b>{value}</b> {words}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {rises.length > 0 && (
        <div class="round-levels">
          <p>
            <b>+{stepCount(gained)}</b>
          </p>
          <ul>
            {rises.map((rise, i) => (
              <li key={i}>
                <LevelChip level={rise.to} word={rise.word} />
              </li>
            ))}
          </ul>
        </div>
      )}
      <RoundError error={error} />
      <div class="round-actions">
        <button type="button" class="btn btn--block" onClick={onExit}>
          Back to today
        </button>
        {onUndo && (
          <button type="button" class="btn btn--ghost btn--block" onClick={onUndo}>
            Undo last answer
          </button>
        )}
      </div>
    </section>
  );
}

/** A stop the round's answers reached: Pip cheering in a gold glow, the stop and the next one. */
function StopReached({ stop }: { stop: Stop }) {
  const next = stopAt(stop.number + 1);
  return (
    <div class="stop-reached">
      <div class="stop-reached__badge">
        <span class="stop-reached__glow" aria-hidden="true" />
        <Pip pose="cheering" size={96} animate />
      </div>
      <p>
        Stop {stop.number}
        <span aria-hidden="true"> · </span>
        <span class="visually-hidden">, </span>
        {stepCount(stop.steps)}
      </p>
      <h2 data-focus="done" tabIndex={-1}>
        You reached {stop.name}
      </h2>
      <p>
        Next stop: {next.name}, at {stepCount(next.steps)}.
      </p>
    </div>
  );
}

/** A round for a given session and step; `Round` supplies the state and actions. */
export function RoundView({
  session,
  total,
  started,
  doneAt,
  title,
  rises,
  outcomes,
  dayKey,
  pool,
  fronts = {},
  game: roundGame,
  practice = false,
  partners,
  step,
  error,
  onReveal,
  onPick,
  onSubmit,
  build,
  onAnswer,
  onEdit,
  onHold,
  onOverrule,
  onUndo,
  onGrade,
  onExit,
  nextStage,
  intro,
  matching,
  swipeStage,
  pictures = {},
}: RoundViewProps) {
  const head = session.pending[0];
  const pictureOf = (card: StoredCard) => pictures[baseKeyOf(card.key)];
  if (!head) {
    return (
      <RoundDone
        cards={started.cards}
        missed={session.missed}
        startedAt={started.at}
        onExit={onExit}
        unit={practice ? ['answer', 'answers'] : undefined}
        rises={rises}
        stepsAtStart={started.steps}
        title={title}
        newWords={started.newWords}
        outcomes={outcomes}
        doneAt={doneAt}
        error={error}
        onUndo={onUndo}
      />
    );
  }
  const game = playedGame(head.game ?? roundGame, head.card, dayKey, fronts);
  const asked = askedCard(head.card, fronts);
  const question = (() => {
    if (nextStage) return { kind: 'stage' } as const;
    if (intro) return { kind: 'intro' } as const;
    if (matching) return { kind: 'matching' } as const;
    // Before the flip check: a swipe stage needs only a false meaning, not 4 backs.
    if (swipeStage) return { kind: 'swipe' } as const;
    if (isTypedGame(game)) return { kind: 'typing' } as const;
    if (isTileGame(game)) {
      // A re-ask deals afresh, as a choice re-ask reorders its options.
      const seed = `${dayKey}|${head.card.key}|${head.reask}`;
      return { kind: 'unscramble', puzzle: puzzleOf(head.card, game, seed) } as const;
    }
    if (game === 'matching') return { kind: 'flip' } as const;
    // Practice salts the seed, so its options aren't laid out as in today's own round.
    const seed = practice
      ? `${dayKey}|${head.card.key}|${head.game}`
      : `${dayKey}|${head.card.key}`;
    // Before the flip check: a deck under 4 backs may still have the words Pick the word needs.
    const pickWord =
      game === 'pick' && pickWordFor(head.card, pickWordPool(head.card, fronts), seed, head.reask);
    if (pickWord) return { kind: 'choice', ...pickWord } as const;
    // Choice or flip by the words' backs, for both directions, as the round's game was picked.
    if (gameFor(pool) === 'flip') return { kind: 'flip' } as const;
    const include = partners?.[head.card.key];
    return questionFor(asked, optionPool(head.card, pool, fronts), seed, head.reask, include);
  })();
  const cardOf = (key: string) => matching?.cards.find((card) => card.key === key);
  const { pick, typed } = step;
  // What Next records for an answered typing or choice question; Edit word fixes that same outcome.
  const { answered, levelUp, stuckMiss } = shownAnswer(step, head, practice);
  const onAnswered = (then: (outcome: Outcome) => void) => () => answered && then(answered);
  return (
    <section class="round">
      <RoundHead session={session} total={total} game={game} onExit={onExit} onUndo={onUndo} />
      {/* Opening a screen focuses data-focus="screen": in practice, the notice, read first. */}
      {practice && (
        <p class="muted" data-focus="screen" tabIndex={-1}>
          Practice — nothing is saved
        </p>
      )}
      <p class="muted" data-focus={practice ? undefined : 'screen'} tabIndex={-1}>
        {title ? `${title} · ${session.pending.length} left` : `${session.pending.length} left`}
      </p>
      <RoundError error={error} />
      {/* Keyed per question, so each one slides in; a matched pair keeps the board in place. */}
      <div
        key={questionKey(
          session,
          matching,
          intro?.card,
          nextStage?.index,
          swipeStage && (head.stage ?? 0),
        )}
        class="round-stage question-enter"
      >
        {question.kind === 'stage' && nextStage && <NextStageCard {...nextStage} />}
        {question.kind === 'intro' && intro && (
          <IntroCardView card={intro.card} onNext={intro.onNext} picture={pictureOf(intro.card)} />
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
        {question.kind === 'swipe' && swipeStage && (
          <SwipeStageView {...swipeStage} picture={pictureOf(swipeStage.question.card)} />
        )}
        {question.kind === 'typing' && (
          // Keyed per question so each one, a re-ask too, starts with an empty box.
          <TypeCardView
            key={`${head.card.key}|${head.reask}`}
            card={head.card}
            hint={game === 'hint' ? hintFor(head.card.back) : undefined}
            gap={game === 'gap' ? gapOf(head.card) : undefined}
            answer={expectedAnswer(asked, game)}
            typed={typed}
            onSubmit={onSubmit}
            levelUp={levelUp}
            stuckMiss={stuckMiss}
            onNext={onAnswered(onAnswer)}
            onEdit={onEdit && onAnswered(onEdit)}
            onHold={onHold}
            // A re-ask saves nothing and never comes back, so there's nothing to re-mark.
            onOverrule={head.reask ? undefined : onOverrule}
            picture={pictureOf(head.card)}
          />
        )}
        {question.kind === 'unscramble' && build && (
          <UnscrambleView
            card={head.card}
            puzzle={question.puzzle}
            placed={step.built?.placed ?? []}
            result={step.built?.result}
            onPlace={(tile) => build.onPlace(tile, question.puzzle)}
            onRemove={build.onRemove}
            onCheck={() => build.onCheck(question.puzzle)}
            levelUp={levelUp}
            stuckMiss={stuckMiss}
            onNext={onAnswered(onAnswer)}
            onEdit={onEdit && onAnswered(onEdit)}
            onHold={onHold}
            picture={pictureOf(head.card)}
          />
        )}
        {question.kind === 'choice' && (
          <ChoiceCardView
            card={asked}
            gap={'gap' in question ? question.gap : undefined}
            options={question.options}
            answer={question.answer}
            picked={pick?.index}
            onPick={(index) =>
              onPick(index, index === question.answer, {
                // Pick the word offers words (fronts); Multiple choice the other side.
                side: 'gap' in question ? 'front' : backSide(head.card.key),
                text: question.options[index],
              })
            }
            levelUp={levelUp}
            stuckMiss={stuckMiss}
            onNext={onAnswered(onAnswer)}
            onEdit={onEdit && onAnswered(onEdit)}
            onHold={onHold}
            picture={pictureOf(head.card)}
          />
        )}
        {question.kind === 'flip' && (
          <FlipCardView
            card={head.card}
            revealed={step.revealed}
            onReveal={onReveal}
            onAnswer={(outcome) => gradeReady(step, Date.now()) && onGrade(outcome)}
            picture={pictureOf(head.card)}
          />
        )}
      </div>
    </section>
  );
}

/** A failed answer save, above the question or the card form. */
export function RoundError({ error }: { error?: string }) {
  return error ? (
    <div class="card" role="alert">
      <p>{error}</p>
    </div>
  ) : null;
}

/** The round's close button: leaves without saving anything more. */
export function StopButton({ onExit }: { onExit: () => void }) {
  return (
    <button type="button" class="btn--close" onClick={onExit}>
      <Icon name="x" />
      <span class="visually-hidden">Stop</span>
    </button>
  );
}

/** The close button and a bar of the round's cards done, in its game's level colour. */
function RoundHead({
  session,
  total,
  game,
  onExit,
  onUndo,
}: Pick<RoundViewProps, 'session' | 'total' | 'game' | 'onExit' | 'onUndo'>) {
  // A re-ask repeats its question's card and game, so a wrong answer never moves the bar back.
  const done = total - new Set(session.pending.map((item) => `${item.card.key}|${item.game}`)).size;
  return (
    <div class="round-head">
      <StopButton onExit={onExit} />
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
      {onUndo && (
        <button type="button" class="btn--undo" aria-label="Undo last answer" onClick={onUndo}>
          Undo
        </button>
      )}
    </div>
  );
}

/** A missed swipe waiting for Next, which applies it: its result, whether it saved, and when it was
 * given (a retry keeps that time). */
interface HeldSwipe {
  result: SwipeResult;
  saved: boolean;
  at: number;
}

/** A swipe stage in play: its run, when its statement or held miss appeared (taps wait ENTER_MS),
 * the last answer and a held miss. */
interface Swiping {
  run: SwipeRun;
  shownAt: number;
  last?: SwipeAnswered;
  held?: HeldSwipe;
}

/** A round's games: its stages, or one game over `live` (practice's words, a one-game round). */
type RoundGames = { stages: Stage[] } | { live: StoredCard[]; game: Game; intro?: boolean };

/** Today's round over its cards not yet answered today; answers are saved as they go. */
export function Round(
  props: RoundGames & {
    day: DayRecord;
    pool: string[];
    /** Each deck's words by meaning (frontGroups): reverse cards' options, Pick the word's words. */
    fronts?: FrontGroups;
    /** The words a swipe stage's false meanings come from (openWords). */
    words?: StoredCard[];
    /** Leaving: Stop or Round done's Back, with the keys of the misses still to be asked again. */
    onExit: (reasks: string[]) => void;
    /** A card edited in the round moved from key `from` to `to`. */
    onEdited?: (from: string, to: string) => void;
    /** The setting: a typed answer's accents must match the card's. */
    accentsMustMatch?: boolean;
    /** The setting: play a tone with each result. */
    sound?: boolean;
    /** The setting: a right answer moves on by itself after a pause. */
    autoAdvance?: boolean;
    /** Keep going's practice: each card as multiple choice then typed, and nothing is saved. */
    practice?: boolean;
    /** Words you mix up: each word's partners' meanings, by card key, dealt among its options. */
    partners?: Record<string, string[]>;
    /** How the round's answers are saved: recordAnswer, or Review ahead's recordAheadAnswer. */
    save?: typeof recordAnswer;
    /** Misses kept from an earlier visit today, asked again at the end (keys outside the round are ignored). */
    reasks?: string[];
    /** The deck's steps as the round opens; kept from the first render. */
    steps?: number;
    /** The round's name ("Recognise", "Review ahead"), for its line and result; none for Keep
     * going's new words and practice. */
    title?: string;
    /** The decks there are, for Edit word's Deck field. */
    decks?: string[];
  },
) {
  const {
    day,
    onExit,
    accentsMustMatch = false,
    sound = false,
    autoAdvance = DEFAULT_SETTINGS.autoAdvance,
  } = props;
  // The backs for choice options; an edited back replaces the old one.
  const [pool, setPool] = useState(props.pool);
  const [fronts, setFronts] = useState(props.fronts ?? {});
  const [editing, setEditing] = useState<Editing>();
  const { practice = false, reasks = [] } = props;
  // Practice asks every word as multiple choice, then typed; `intro`: new words, shown first.
  let stages: Stage[];
  if ('stages' in props) stages = props.stages;
  else if (practice) stages = practiceStages(props.live);
  else stages = [{ game: props.game, cards: props.live, intro: props.intro ?? false }];
  const game = stages[0].game;
  const cardCount = stages.reduce((sum, stage) => sum + stage.cards.length, 0);
  const stageOf = (item: Session['pending'][number]) => stages[item.stage ?? 0];
  const [session, setSession] = useState(() =>
    stagedSession(stages, practice ? {} : day.answered, practice ? [] : reasks),
  );
  // Kept re-asks aren't new answers: Round done counts, and the intro shows, only first answers.
  const [firstPass] = useState(() => session.pending.filter((item) => !item.reask));
  const [started] = useState(() => ({
    at: Date.now(),
    cards: firstPass.length,
    steps: props.steps,
    // Every first-pass card is answered once Round done shows, so these were all met; a reverse
    // card's word was met before.
    newWords: firstPass.filter((item) => stageOf(item).intro && !isReverseKey(item.card.key))
      .length,
  }));
  const [rises, setRises] = useState<Rise[]>([]);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  // Every word the round may ask, read once; an edit moves its word's key and reads them again.
  const [pictureKeys, setPictureKeys] = useState(() =>
    pictureKeysOf(session.pending.map((item) => item.card)),
  );
  const [pictureReloads, setPictureReloads] = useState(0);
  const pictures = useStoredPictures(pictureKeys, pictureReloads);
  const [step, setStep] = useState(freshStep);
  // Fixed at the start, so the intro shows the cards the session will ask, nothing answered.
  const [introLeft, setIntroLeft] = useState(() => ({
    cards: firstPass.filter((item) => stageOf(item).intro).map((item) => item.card),
    shownAt: Date.now(),
  }));
  // The stage last begun, and when the head last moved to another one: a Next card shows until
  // its Start, which waits out a double tap on the Next that brought it.
  const [stageSeen, setStageSeen] = useState(() => session.pending[0]?.stage ?? 0);
  const [stageShownAt, setStageShownAt] = useState(0);
  const [error, setError] = useState<string>();
  // The matching stage's cards: its board's pairs and fillers, never an earlier stage's words.
  const matchCards = stages.find((stage) => stage.game === 'matching')?.cards ?? [];
  // A matching round's board and the cards it put off to the flip-card end.
  const [match, setMatch] = useState(() =>
    matchCards.length > 0
      ? {
          step: { board: nextBoard(session, matchCards, []), matched: [] } as MatchStep,
          deferred: [] as string[],
        }
      : undefined,
  );
  // Seeded once a visit: the swipe stage's deal and its re-asks' order hold until the round is left.
  const [swipeRandom] = useState(() => seededRandom(`${day.day}|swipe`));
  // Dealt once from every pending swipe item, a resumed day's kept re-asks too; never re-dealt.
  const [swiping, setSwiping] = useState<Swiping | undefined>(() => {
    const items = session.pending.filter((item) => (item.game ?? game) === 'swipe');
    if (items.length === 0) return undefined;
    return { run: startSwipes(items, props.words ?? [], swipeRandom), shownAt: Date.now() };
  });
  /** The session after an answer; a head in another stage (or Round done) shows from now. */
  const moveOn = (before: Session, next: Session) => {
    // Round done counts as a new stage too: its Back waits out a tap meant for Next.
    const head = next.pending[0];
    if (!head || head.stage !== before.pending[0]?.stage) {
      setStageShownAt(Date.now());
    }
    setSession(next);
  };
  const [lastSaved, setLastSaved] = useState<LastSaved>();
  // Bumped by a refused undo: its button goes, so focus moves on instead of falling to the page.
  const [refusals, setRefusals] = useState(0);
  // Takes back the last saved answer. Every answer handler ignores taps while it runs, so
  // nothing is saved under a session it is about to rewind.
  const undoOnce = useMemo(
    () =>
      oneAtATime(async (saved: LastSaved) => {
        const result = await undoAnswer(saved.token);
        setLastSaved(undefined);
        if (!result.ok) {
          setError(result.message);
          setRefusals((n) => n + 1);
          return;
        }
        setError(undefined);
        setSession(saved.sessionBefore);
        // An answer is only given within a stage, so this is the stage it was given in.
        setStageSeen(saved.sessionBefore.pending[0]?.stage ?? 0);
        setStep(freshStep());
        setOutcomes((prev) => prev.slice(0, -1));
        if (saved.rose) setRises((prev) => prev.slice(0, -1));
      }),
    [day.day],
  );
  // Practice leaves the day, the schedule and the log as they are.
  const save: typeof recordAnswer = practice
    ? async () => ({ ok: true, day })
    : (props.save ?? recordAnswer);
  // Played inside the tap's own handler, before any save, so iOS lets the audio start.
  const play = (cue: Cue | undefined) => {
    if (sound && cue) playCue(cue, appAudio());
  };
  // A match's or a swipe's save: whether it went through (nothing to save counts as through).
  const saveAnswer = async (current: Session, answer: RunnerAnswer | undefined, at: number) => {
    if (!answer) return true;
    const { key, outcome, picked } = answer;
    const submitted = await submitAnswer(current, outcome, day.day, at, save, key, picked);
    setError(submitted.error);
    // Functional: tapOnce and swipeOnce are made once, so `rises` here would be the first render's.
    setRises((prev) => addRise(prev, submitted.rise));
    if (submitted.recorded) setOutcomes((prev) => [...prev, outcome]);
    return !submitted.error;
  };
  // One handler for every tap, so a tap made while a save is in flight is dropped, not applied
  // on top of the step that save will set.
  const tapOnce = useMemo(
    () =>
      oneAtATime(async (state: RunnerState, tile: Tile, cards: StoredCard[]) => {
        if (undoOnce.busy()) return;
        // A match can't be undone, so no answer before it can be either.
        setLastSaved(undefined);
        const result = tapTile(state.step, state.session, cards, tile);
        play(tapCue(state.step, result.step));
        setError(undefined);
        // Nothing to save counts as saved, as for a swipe, and moves on at once (no await).
        const saved =
          !('answer' in result) || (await saveAnswer(state.session, result.answer, Date.now()));
        const next = applyTapResult(state, result, saved);
        if (next.session.pending.length === 0) play('done');
        moveOn(state.session, next.session);
        setMatch({ step: next.step, deferred: next.deferred });
      }),
    [day.day, sound],
  );
  // Made once per day, so its in-flight flag outlives re-renders.
  const answerOnce = useMemo(
    () =>
      // A flip grade brings its tone, played inside this guard so a double tap plays one.
      oneAtATime(
        // `at`: when the answer was given, which the answer panel's level chip also used.
        async (
          current: Session,
          outcome: Outcome,
          at: number,
          cue?: Cue,
          key?: string,
          picked?: WrongPick,
        ) => {
          if (undoOnce.busy()) return undefined;
          play(cue);
          const result = await submitAnswer(current, outcome, day.day, at, save, key, picked);
          // A failed save saved nothing, so the answer before it can still be undone.
          if (!result.error) {
            setLastSaved(
              result.undo && { token: result.undo, sessionBefore: current, rose: !!result.rise },
            );
          }
          setRises((prev) => addRise(prev, result.rise));
          if (result.recorded) setOutcomes((prev) => [...prev, outcome]);
          if (!result.error && result.session.pending.length === 0) play('done');
          moveOn(current, result.session);
          setError(result.error);
          if (!result.error) setStep(freshStep());
          return result;
        },
      ),
    [day.day, sound],
  );
  // A swipe: saved at once; a right one moves on, a miss waits for Next, saved or not.
  const swipeOnce = useMemo(
    () =>
      oneAtATime(async (state: SwipeState, said: boolean) => {
        const question = currentSwipe(state.run);
        if (undoOnce.busy() || !question) return;
        // Undo rewinds the session, never the run, so no answer before a swipe can be undone.
        setLastSaved(undefined);
        setError(undefined);
        const result = answerSwipe(state.run, said, swipeRandom);
        play(answerCue(choiceOutcome(result.right)));
        const at = Date.now();
        const saved = await saveAnswer(state.session, result.answer, at);
        const last = { question, right: result.right };
        if (!result.right) {
          setSwiping({ run: state.run, shownAt: Date.now(), last, held: { result, saved, at } });
          return;
        }
        // A right answer that didn't save stays, with the error, to be given again.
        if (!saved) return;
        const next = applySwipeResult(state, result, true);
        if (next.session.pending.length === 0) play('done');
        moveOn(state.session, next.session);
        setSwiping({ run: next.run, shownAt: Date.now(), last });
      }),
    [day.day, sound],
  );
  // Next on a held miss: a failed save retried, then applied, so even the last miss waits here.
  const heldNext = useMemo(
    () =>
      oneAtATime(async (state: SwipeState, miss: HeldSwipe) => {
        if (undoOnce.busy()) return;
        if (!miss.saved && !(await saveAnswer(state.session, miss.result.answer, miss.at))) return;
        const next = applySwipeResult(state, miss.result, true);
        if (next.session.pending.length === 0) play('done');
        moveOn(state.session, next.session);
        // The status line empties, so a re-ask missed the same way is read out again.
        setSwiping({ run: next.run, shownAt: Date.now() });
      }),
    [day.day, sound],
  );
  const root = useRef<HTMLDivElement>(null);
  const head = session.pending[0];
  const headStage = head?.stage ?? 0;
  const nextStage = head && headStage !== stageSeen ? headStage : undefined;
  const inStage = head && nextStage === undefined;
  const introCard = inStage && stageOf(head).intro ? introLeft.cards[0] : undefined;
  const onBoard = inStage && !introCard && (head.game ?? game) === 'matching';
  const board = onBoard && match && match.step.board.length > 0 ? match : undefined;
  const inSwipe = inStage && !introCard && (head.game ?? game) === 'swipe';
  const held = swiping?.held;
  // Not answered while a miss is held, nor before the statement has been up ENTER_MS (Start too).
  const swipeReady = () =>
    swiping !== undefined && introReady(Math.max(swiping.shownAt, introLeft.shownAt), Date.now());
  const swipe = useSwipe(`swipe|${swiping?.run.asked ?? 0}`, (said) => {
    if (swiping && !held && swipeReady()) void swipeOnce({ session, run: swiping.run }, said);
  });
  // A word the run doesn't hold (never expected) plays as the head's own question, so it can't stick.
  const swipeQuestion = swiping && currentSwipe(swiping.run); // while held, the one missed
  const swipeStage =
    inSwipe && swiping && swipeQuestion
      ? {
          swipe,
          question: swipeQuestion,
          last: swiping.last,
          held: held !== undefined,
          onNext: () => {
            if (held && swipeReady()) void heldNext({ session, run: swiping.run }, held);
          },
        }
      : undefined;
  const focus = roundFocus(
    session,
    step,
    board,
    introCard,
    nextStage,
    editing !== undefined,
    swipeStage && swiping && { asked: swiping.run.asked, held: held !== undefined },
  );
  useFocusOnChange(root, refusals ? `${focus.key}|refused${refusals}` : focus.key, focus.selector);
  // A right answer moves on by itself: the same save as Next, at most once per answer (keyed on
  // primitives, so a failed save waits for Next rather than retrying itself).
  const { answered, levelUp } = head && !editing ? shownAnswer(step, head, practice) : {};
  const delay =
    answered &&
    advanceDelay({
      tone: answered === 'wrong' ? 'wrong' : 'right',
      levelUp,
      on: autoAdvance,
      held: step.held === true,
    });
  // Next's save, which auto-advance shares: at the answer's time, with its wrong pick.
  const answerNext = (outcome: Outcome) =>
    void answerOnce(
      session,
      outcome,
      step.answeredAt ?? Date.now(),
      undefined,
      undefined,
      step.picked,
    );
  const advance = useRef(() => {});
  advance.current = () => answered && answerNext(answered);
  useEffect(
    () => (delay ? scheduleAdvance(delay, () => advance.current()) : undefined),
    [delay, step.answeredAt],
  );
  const view = (
    <RoundView
      session={session}
      total={practice ? started.cards : cardCount}
      started={started}
      // 0 for a round opened already done: harmless, as Round done then shows no result.
      doneAt={stageShownAt}
      title={props.title}
      rises={rises}
      outcomes={outcomes}
      dayKey={day.day}
      pool={pool}
      fronts={fronts}
      game={game}
      practice={practice}
      partners={props.partners}
      step={step}
      error={error}
      onReveal={() => setStep({ ...step, revealed: true, revealedAt: Date.now() })}
      onPick={(index, right, option) => {
        if (step.pick || undoOnce.busy() || !head) return; // only the first pick counts
        play(answerCue(choiceOutcome(right)));
        setStep(withPick(step, index, Date.now(), right, right ? undefined : option));
      }}
      onSubmit={(text) => {
        const head = session.pending[0];
        if (!head || step.typed || undoOnce.busy()) return; // only the first answer counts
        const asked = askedCard(head.card, fronts);
        const answer = expectedAnswer(
          asked,
          playedGame(head.game ?? game, head.card, day.day, fronts),
        );
        const next = withTyped(step, text, answer, Date.now(), accentsMustMatch);
        play(next.typed && answerCue(next.typed.result));
        setStep(next);
      }}
      build={{
        onPlace: (tile, puzzle) => {
          if (step.built?.result || undoOnce.busy()) return;
          const placed = placeTile(step.built?.placed ?? [], tile);
          setStep({ ...step, built: { placed, tileCount: puzzle.letters.length } });
        },
        onRemove: (slot) => {
          if (!step.built || step.built.result || undoOnce.busy()) return;
          setStep({ ...step, built: { ...step.built, placed: removeAt(step.built.placed, slot) } });
        },
        onCheck: (puzzle) => {
          if (!step.built || step.built.result || undoOnce.busy()) return; // one check
          const result = checkBuilt(puzzle, step.built.placed);
          play(answerCue(result));
          setStep({ ...step, built: { ...step.built, result }, answeredAt: Date.now() });
        },
      }}
      onAnswer={answerNext}
      onEdit={(outcome) => {
        // An answer still saving would move the head on under the form.
        if (answerOnce.busy() || undoOnce.busy() || !head) return;
        setError(undefined); // an earlier answer's error isn't about the edit
        setStep({ ...step, held: true }); // so Cancel returns to an answer that waits for Next
        setEditing({
          card: head.card,
          outcome,
          at: step.answeredAt ?? Date.now(),
          picked: step.picked,
        });
      }}
      onHold={() => step.answeredAt !== undefined && !step.held && setStep({ ...step, held: true })}
      onOverrule={() => {
        // A Next already saving wins: its save would otherwise drop the re-mark unseen.
        if (step.typed?.result !== 'wrong' || answerOnce.busy() || undoOnce.busy()) return;
        // Held, so the panel waits for Next whatever auto-advance says.
        setStep({ ...step, typed: { ...step.typed, result: 'typo', overruled: true }, held: true });
      }}
      onGrade={(outcome) => void answerOnce(session, outcome, Date.now(), answerCue(outcome))}
      onUndo={
        // Not on a board in play: its matches are saved on the tap and can't be undone.
        lastSaved && !board
          ? () =>
              // On Round done, Undo sits where Next was: a double tap on Next mustn't undo it.
              exitReady(session, stageShownAt, Date.now()) &&
              !answerOnce.busy() &&
              !tapOnce.busy() &&
              !swipeOnce.busy() &&
              void undoOnce(lastSaved)
          : undefined
      }
      onExit={() =>
        exitReady(session, stageShownAt, Date.now()) &&
        // A held miss has saved: its word is asked again, as once Next applies it.
        onExit(
          pendingReasks(
            swiping && held?.saved
              ? applySwipeResult({ session, run: swiping.run }, held.result, true).session
              : session,
          ),
        )
      }
      nextStage={
        nextStage !== undefined
          ? {
              index: nextStage,
              stage: stages[nextStage],
              words: firstPass.filter((item) => (item.stage ?? 0) === nextStage).length,
              onStart: () => {
                const now = Date.now();
                if (!introReady(stageShownAt, now) || undoOnce.busy()) return;
                setStageSeen(nextStage);
                setIntroLeft((left) => ({ ...left, shownAt: now }));
              },
            }
          : undefined
      }
      intro={
        introCard && {
          card: introCard,
          onNext: () => {
            const now = Date.now();
            if (!introReady(introLeft.shownAt, now) || undoOnce.busy()) return;
            setIntroLeft({ cards: introLeft.cards.slice(1), shownAt: now });
          },
        }
      }
      matching={
        board && {
          step: board.step,
          cards: matchCards,
          onTap: (tile) => void tapOnce({ session, ...board }, tile, matchCards),
          nextLabel: hasNextBoard(session, matchCards, board.deferred) ? 'Next board' : 'Continue',
          onNext: () =>
            setMatch({
              ...board,
              step: { board: nextBoard(session, matchCards, board.deferred), matched: [] },
            }),
        }
      }
      swipeStage={swipeStage}
      pictures={pictures}
    />
  );
  /**
   * The word saved: answer as Next would have, with the edited word in the session (both
   * directions). `edit.card` is the round card, so a reverse card stays one, Save again included.
   */
  const saveEdit = async (edit: Editing, word: StoredCard, from?: string) => {
    const key = from ?? baseKeyOf(edit.card.key);
    const before = wordOf(edit.card);
    const card = isReverseKey(edit.card.key) ? reverseOf(word) : word;
    const next = withEditedWord(session, key, word);
    setPool((backs) => editedPool(backs, before.back, word.back));
    setFronts((groups) => editedFronts(groups, before, word));
    setSwiping(
      (current) =>
        current && { ...current, run: withEditedSwipe(current.run, key, word, props.words ?? []) },
    );
    if (key !== word.key) props.onEdited?.(key, word.key);
    // The form may have changed the word's picture as well as its key.
    setPictureKeys((keys) => keys.map((k) => (k === key ? word.key : k)));
    setPictureReloads((n) => n + 1);
    setSession(next); // first, so even a dropped answer leaves the session on the new key
    // Undo would rewind to a session from before the edit, which asks the card's old key.
    setLastSaved(undefined);
    const result = await answerOnce(next, edit.outcome, edit.at, undefined, card.key, edit.picked);
    if (result && !result.error) {
      setEditing(undefined);
      return;
    }
    // Save again re-saves the word under its current key, then retries this outcome.
    setEditing({ ...edit, card, saved: true });
    if (!result) setError(STILL_SAVING);
  };
  return (
    <div ref={root} class="round-root">
      {editing ? (
        <>
          <RoundError error={error} />
          <CardFormScreen
            card={wordOf(editing.card)}
            decks={props.decks ?? []}
            onSaved={(card, from) => saveEdit(editing, card, from)}
            onCancel={() => {
              setStep(afterEditCancel(editing, step).step);
              setEditing(undefined);
            }}
          />
        </>
      ) : (
        view
      )}
    </div>
  );
}
