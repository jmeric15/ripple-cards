import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useStoredPictures } from '../cards/CardPicture';
import { useFocusOnChange } from '../design/focus';
import { levelRise } from '../schedule/stage';
import { DEFAULT_SETTINGS } from '../settings/settings';
import { appAudio, playCue } from '../sound/sound';
import type { DayRecord } from '../storage/db';
import { advanceDelay, scheduleAdvance } from './AnswerPanel';
import {
  answerCue,
  introReady,
  oneAtATime,
  pictureKeysOf,
  RoundError,
  StopButton,
  typedFocus,
} from './Round';
import type { TodayRound } from './rounds';
import { markShown, readShown, testFirstOutcome, testWords } from './testFirst';
import { recordAnswer } from './todayActions';
import { TypeCardView } from './TypeCardView';
import { checkTyped, type TypedAnswer } from './typing';

/** The word up now: when it appeared, and once checked, the word itself and how it was answered. */
interface Asking {
  upAt: number;
  /** Fixed at Check: the word stays while its panel shows, though it's no longer one to test. */
  key?: string;
  typed?: TypedAnswer;
  answeredAt?: number;
  /** Tapped or re-marked: the panel waits for Next whatever auto-advance says. */
  held?: boolean;
}

interface TestFirstProps {
  /** The round the test comes before (New words, or a Keep going round), from the latest day. */
  round: TodayRound;
  day: DayRecord;
  accentsMustMatch?: boolean;
  sound?: boolean;
  autoAdvance?: boolean;
  /** A save's day, with any word that took a known word's place. */
  onDay: (day: DayRecord) => void;
  /** Stop (`false`), or no word left to ask (`true`): Today opens the round or goes back. */
  onExit: (finished: boolean) => void;
}

/**
 * Test it first: each new word before `round`, typed (its meaning) or "Show me, it's new". Right
 * first try saves it known, a slip saves it right, a miss or Show me saves nothing and keeps it as
 * shown today. Saved on Next, as Round does: a failed save keeps the panel and Next retries it.
 */
export function TestFirst({
  round,
  day,
  accentsMustMatch = false,
  sound = false,
  autoAdvance = DEFAULT_SETTINGS.autoAdvance,
  onDay,
  onExit,
}: TestFirstProps) {
  const root = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<Asking>(() => ({ upAt: Date.now() }));
  // Every word asked this visit: none comes back, even when storage refused to keep it as shown.
  const [asked, setAsked] = useState<string[]>([]);
  const [error, setError] = useState<string>();
  const saveOnce = useMemo(() => oneAtATime(recordAnswer), []);
  // Shown in the answer panel once a word is answered (its meaning is what's typed).
  const pictures = useStoredPictures(pictureKeysOf(round.cards));
  const next = testWords(round, day, readShown(day.day) ?? []).find(
    (card) => !asked.includes(card.key),
  );
  const card = step.key ? round.cards.find((c) => c.key === step.key) : next;
  const outcome = step.typed && testFirstOutcome(step.typed.result);
  const levelUp =
    card && outcome && step.answeredAt !== undefined
      ? levelRise(card, outcome, step.answeredAt)
      : undefined;
  // The screen stays up while it slides out: once left, a move-on or a save landing then does
  // nothing more, so Stop saves nothing and Today hears of the exit once.
  const left = useRef(false);
  const leave = (finished: boolean) => {
    if (left.current) return;
    left.current = true;
    onExit(finished);
  };
  const done = card === undefined;
  useEffect(() => {
    if (done) leave(true);
  }, [done]);
  const focus = typedFocus(card?.key ?? 'done', step.typed);
  useFocusOnChange(root, focus.key, focus.selector);
  const moveOn = (key: string) => {
    setAsked((keys) => [...keys, key]);
    setError(undefined);
    setStep({ upAt: Date.now() });
  };
  // A double tap mustn't check, or show, the word that just slid in under it.
  const ready = () => introReady(step.upAt, Date.now());
  const saveNext = async () => {
    if (!card || !step.typed || saveOnce.busy() || left.current) return;
    if (!outcome) return moveOn(card.key); // a miss: nothing to save
    const result = await saveOnce(day.day, card.key, outcome, step.answeredAt ?? Date.now());
    if (!result || left.current) return;
    if (!result.ok) return setError(result.message);
    onDay(result.day);
    moveOn(card.key);
  };
  const delay =
    outcome && advanceDelay({ tone: 'right', levelUp, on: autoAdvance, held: step.held === true });
  const advance = useRef(() => {});
  advance.current = () => void saveNext();
  useEffect(
    () => (delay ? scheduleAdvance(delay, () => advance.current()) : undefined),
    [delay, step.answeredAt],
  );
  return (
    <div ref={root} class="round-root">
      <section class="round">
        <div class="round-head">
          <StopButton onExit={() => leave(false)} />
        </div>
        <h2 data-focus="screen" tabIndex={-1}>
          Test it first
        </h2>
        <p class="muted">Know it? Type its meaning.</p>
        <RoundError error={error} />
        {card && (
          // Keyed per word, so each one slides in.
          <div key={card.key} class="round-stage question-enter">
            <TypeCardView
              card={card}
              typed={step.typed}
              levelUp={levelUp}
              overruledStatus="Marked right"
              onSubmit={(text) => {
                if (step.typed || !ready()) return;
                const typed = { text, result: checkTyped(text, card.back, accentsMustMatch) };
                // The meaning is on screen now: a reload mustn't test this word again.
                if (typed.result === 'wrong') markShown(day.day, card.key);
                if (sound) playCue(answerCue(typed.result), appAudio());
                setStep({ ...step, key: card.key, typed, answeredAt: Date.now() });
              }}
              onShowMe={() => {
                if (step.typed || !ready()) return;
                markShown(day.day, card.key);
                moveOn(card.key);
              }}
              onOverrule={() => {
                if (step.typed?.result !== 'wrong' || saveOnce.busy()) return;
                const typed = { ...step.typed, result: 'typo' as const, overruled: true as const };
                setStep({ ...step, typed, held: true });
              }}
              onHold={() => step.typed && !step.held && setStep({ ...step, held: true })}
              onNext={() => void saveNext()}
              picture={pictures[card.key]}
            />
          </div>
        )}
      </section>
    </div>
  );
}
