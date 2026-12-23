import type { LevelRise } from '../schedule/stage';
import type { StoredCard } from '../storage/db';
import type { TypedAnswer } from './typing';
import { AnswerPanel } from './AnswerPanel';

const ANSWER_FIELD = 'answer';

interface TypeCardViewProps {
  card: StoredCard;
  /** What was typed and how it compared, once the answer is checked. */
  typed?: TypedAnswer;
  onSubmit: (text: string) => void;
  /** The level-up this answer gives, shown in the answer panel. */
  levelUp?: LevelRise;
  onNext: () => void;
  /** Stops the pause before a right answer moves on by itself. */
  onHold?: () => void;
  onEdit?: () => void;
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

/** A type-the-answer card: the front and a text box, then the result panel with Next. */
export function TypeCardView({
  card,
  typed,
  onSubmit,
  levelUp,
  onNext,
  onHold,
  onEdit,
}: TypeCardViewProps) {
  return (
    <>
      <div class="card flip-card">
        <p class="flip-card__front" data-focus="question" tabIndex={-1}>
          {card.front}
        </p>
        <form class="typing" onSubmit={(event) => onSubmit(submittedText(event))}>
          <input
            name={ANSWER_FIELD}
            type="text"
            aria-label={`Answer for ${card.front}`}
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
      </div>
      <AnswerPanel
        result={
          typed && {
            // A typo is accepted, so it reads as right: "Almost — the answer is …".
            tone: typed.result === 'wrong' ? 'wrong' : 'right',
            status: STATUS[typed.result](card.back),
          }
        }
        levelUp={levelUp}
        onNext={onNext}
        onHold={onHold}
        onEdit={onEdit}
      >
        {typed && typed.result !== 'right' && <p class="muted">You typed: {typed.text}</p>}
        {card.example && <p>{card.example}</p>}
        {card.notes && <p class="muted">{card.notes}</p>}
      </AnswerPanel>
    </>
  );
}
