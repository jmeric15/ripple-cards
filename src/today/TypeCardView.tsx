import type { LevelRise } from '../schedule/stage';
import { gapPrompt, meaningInPrompt, questionFront } from './questionFront';
import type { StoredCard } from '../storage/db';
import { hintLabel, hintOf, WORD_GAP, type TypedAnswer } from './typing';
import { AnswerPanel } from './AnswerPanel';
import { wordDetails } from './wordDetails';

const ANSWER_FIELD = 'answer';

interface TypeCardViewProps {
  card: StoredCard;
  /** Typing with a hint: the answer the hint line shows (its first letter and length). */
  hint?: string;
  /** Fill the gap: the example's pieces around each blank (gapOf); the word is typed, not the meaning. */
  gap?: string[];
  /** What the answer is checked against (expectedAnswer): the status quotes it. */
  answer?: string;
  /** What was typed and how it compared, once the answer is checked. */
  typed?: TypedAnswer;
  onSubmit: (text: string) => void;
  /** The level-up this answer gives, shown in the answer panel. */
  levelUp?: LevelRise;
  /** A miss on a stuck word, counting this miss (STUCK_LAPSES): its number, for the panel's note and Fix this word. */
  stuckMiss?: number;
  onNext: () => void;
  /** Stops the pause before a right answer moves on by itself. */
  onHold?: () => void;
  onEdit?: () => void;
  /** "I was right": re-marks a typed miss as right; given only where that may happen. */
  onOverrule?: () => void;
  /** The re-marked miss's line, by how it's graded there (Round: known but hard). */
  overruledStatus?: string;
  /** Test it first's "Show me, it's new", under Check until an answer is given. */
  onShowMe?: () => void;
  /** The word's picture (an object URL): by the prompt if it shows the meaning, else the panel. */
  picture?: string;
}

/**
 * The typed answer from a submit event. Stops the browser's own submit (which would reload the
 * app and lose the round) and drops the iPhone keyboard so the feedback and Next are visible.
 */
export function submittedText(event: Event): string {
  event.preventDefault();
  const form = event.currentTarget as HTMLFormElement;
  const input = form.elements.namedItem(ANSWER_FIELD) as HTMLInputElement;
  input.blur();
  return input.value;
}

const STATUS = {
  right: () => 'Correct!',
  typo: (back: string) => `Almost — the answer is ${back}`,
  wrong: (back: string) => `Not quite — the answer is ${back}`,
};

const statusOf = (typed: TypedAnswer, answer: string, overruled: string) =>
  typed.overruled ? `${overruled} — the answer is ${answer}` : STATUS[typed.result](answer);

/** A type-the-answer card: the front and a text box, then the result panel with Next. */
export function TypeCardView({
  card,
  hint,
  gap,
  answer = card.back,
  typed,
  onSubmit,
  levelUp,
  stuckMiss,
  onNext,
  onHold,
  onEdit,
  onOverrule,
  overruledStatus = 'Marked right (known but hard)',
  onShowMe,
  picture,
}: TypeCardViewProps) {
  // A blank submit is a skip, not an answer that could have been right.
  const canOverrule = onOverrule && typed?.result === 'wrong' && typed.text.trim() !== '';
  const inPrompt = meaningInPrompt(card, gap);
  return (
    <>
      <div class="card flip-card">
        {gap
          ? gapPrompt(gap, card.back, picture)
          : questionFront(card, inPrompt ? picture : undefined)}
        {hint && (
          // role="img": VoiceOver reads a paragraph's text, not its label, and the dashes mean
          // nothing spoken. Each word is one unbreakable span, so a long word keeps its length.
          <p class="muted type-hint" role="img" aria-label={hintLabel(hint)}>
            {hintOf(hint)
              .split(WORD_GAP)
              .flatMap((word, i) => [
                i > 0 && WORD_GAP,
                <span key={i} class="type-hint__word">
                  {word}
                </span>,
              ])}
          </p>
        )}
        <form class="typing" onSubmit={(event) => onSubmit(submittedText(event))}>
          <input
            name={ANSWER_FIELD}
            type="text"
            aria-label={gap ? 'Missing word' : `Answer for ${card.front}`}
            autocomplete="off"
            autocapitalize="off"
            autocorrect="off"
            spellcheck={false}
            enterkeyhint="done"
            readOnly={typed !== undefined}
            // A wrong answer shakes the box, as a wrong option does; a typo is accepted.
            class={typed?.result === 'wrong' ? 'motion-shake' : undefined}
          />
          {!typed && (
            <button type="submit" class="btn">
              Check
            </button>
          )}
        </form>
        {!typed && onShowMe && (
          <button type="button" class="btn btn--ghost btn--block" onClick={onShowMe}>
            Show me, it's new
          </button>
        )}
      </div>
      <AnswerPanel
        result={
          typed && {
            // A typo is accepted, so it reads as right: "Almost — the answer is …".
            tone: typed.result === 'wrong' ? 'wrong' : 'right',
            status: statusOf(typed, answer, overruledStatus),
          }
        }
        levelUp={levelUp}
        stuckMiss={stuckMiss}
        onNext={onNext}
        onHold={onHold}
        onEdit={onEdit}
      >
        {typed && typed.result !== 'right' && <p class="muted">You typed: {typed.text}</p>}
        {canOverrule && (
          <button type="button" class="btn btn--ghost btn--block" onClick={onOverrule}>
            I was right
          </button>
        )}
        {wordDetails(card, inPrompt ? undefined : picture)}
      </AnswerPanel>
    </>
  );
}
