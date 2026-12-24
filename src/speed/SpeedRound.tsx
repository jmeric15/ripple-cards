import { useEffect, useRef, useState } from 'preact/hooks';
import { useFocusOnChange } from '../design/focus';
import { Icon } from '../design/Icon';
import { appAudio, playCue } from '../sound/sound';
import type { StoredCard } from '../storage/db';
import { SwipeCard, useSwipe } from '../today/SwipeCard';
import {
  dealSpeed,
  FEEDBACK_MS,
  SPEED_MS,
  speedAnswer,
  timeLeft,
  timeNote,
  type SpeedCard,
  type SpeedScore,
} from './speed';

/** How often the countdown redraws; the clock itself is read from `now`. */
const TICK_MS = 250;

export interface SpeedRoundProps {
  /** Known words (speedWords), at least canSpeed's worth. */
  words: StoredCard[];
  now: () => number;
  random: () => number;
  /** The Sound setting. */
  sound: boolean;
  onExit: () => void;
}

interface Play {
  startedAt: number;
  card: SpeedCard;
  score: SpeedScore;
  lastTapAt?: number;
  /** Whether the last answer was right. */
  last?: { right: boolean };
}

const begin = ({ words, now, random }: SpeedRoundProps): Play => ({
  startedAt: now(),
  card: dealSpeed(words, random),
  score: { right: 0, answered: 0 },
});

/**
 * The Speed round: "word means meaning", True or False, for 60 seconds. Saves nothing. The clock
 * (`now`) decides everything, so a tap after time is up, or one within FEEDBACK_MS of the last,
 * is ignored even before the countdown redraws, as after the app comes back from the background.
 */
export function SpeedRound(props: SpeedRoundProps) {
  const { words, now, random, sound, onExit } = props;
  const [play, setPlay] = useState(() => begin(props));
  const [, redraw] = useState(0);
  const root = useRef<HTMLElement>(null);
  // The leaving screen stays mounted a moment (ScreenTransition): no time-up cue once left.
  const exited = useRef(false);
  const leave = () => {
    exited.current = true;
    onExit();
  };
  const left = timeLeft(play.startedAt, now());
  const over = left === 0;
  useEffect(() => {
    if (over) {
      if (sound && !exited.current) playCue('done', appAudio());
      return undefined;
    }
    const id = setInterval(() => redraw((n) => n + 1), TICK_MS);
    return () => clearInterval(id);
  }, [over, play.startedAt]);
  // At time up the score is read; on Play again, the first card.
  useFocusOnChange(
    root,
    `${play.startedAt}|${over}`,
    over ? '[data-focus="score"]' : '[data-focus="speed-card"]',
  );

  const answer = (said: boolean) => {
    const at = now();
    if (timeLeft(play.startedAt, at) === 0) return redraw((n) => n + 1);
    if (play.lastTapAt !== undefined && at - play.lastTapAt < FEEDBACK_MS) return;
    const { right, score } = speedAnswer(play.score, play.card, said);
    if (sound) playCue(right ? 'right' : 'wrong', appAudio());
    const card = dealSpeed(words, random, play.card.key);
    setPlay({ ...play, card, score, lastTapAt: at, last: { right } });
  };
  const { card, score, last } = play;
  // A new card, or Play again, is a new turn: a finger still on the old card answers nothing.
  const swipe = useSwipe(`${play.startedAt}|${score.answered}`, answer);
  return (
    <section class="speed" ref={root}>
      <div class="round-head">
        <button type="button" class="btn--close" onClick={leave}>
          <Icon name="x" />
          <span class="visually-hidden">Stop</span>
        </button>
        <h2 class="speed__title" data-focus="screen" tabIndex={-1}>
          Speed round
        </h2>
        {!over && (
          <p class="speed__time">
            {Math.ceil(left / 1000)}
            <span class="visually-hidden"> seconds left</span>
          </p>
        )}
      </div>
      {/* The time as a bar; the number beside the title is the one read aloud. */}
      {!over && (
        <div class="round-progress" aria-hidden="true">
          <span
            class="round-progress__fill round-progress__fill--speed"
            style={{ transform: `scaleX(${left / SPEED_MS})` }}
          />
        </div>
      )}
      <p class="visually-hidden" role="status">
        {timeNote(left)}
      </p>
      {over ? (
        <div class="card speed__over">
          <p class="muted">Time's up. Nothing is saved.</p>
          <h3 class="stage-card__title" data-focus="score" tabIndex={-1}>
            {score.answered === 0 ? 'No answers' : `${score.right} right of ${score.answered}`}
          </h3>
          <button type="button" class="btn btn--block" onClick={() => setPlay(begin(props))}>
            Play again
          </button>
          <button type="button" class="btn btn--ghost btn--block" onClick={leave}>
            Back
          </button>
        </div>
      ) : (
        <>
          <p class="muted">True or false? Nothing is saved.</p>
          {/* The result and the next card in one message, so VoiceOver hears both. */}
          <p
            class={`speed__result${last ? ` speed__result--${last.right ? 'right' : 'wrong'}` : ''}`}
            role="status"
          >
            {last && (last.right ? '✓ Right.' : '✗ Wrong.')}
            {last && <span class="visually-hidden">{` ${card.front} means ${card.meaning}?`}</span>}
          </p>
          <SwipeCard swipe={swipe}>
            <h3 class="stage-card__title" data-focus="speed-card" tabIndex={-1}>
              <span class="swipe-card__word">{card.front}</span>{' '}
              <span class="swipe-card__means">means</span>{' '}
              <span class="swipe-card__meaning">{card.meaning}</span>
            </h3>
          </SwipeCard>
        </>
      )}
    </section>
  );
}
