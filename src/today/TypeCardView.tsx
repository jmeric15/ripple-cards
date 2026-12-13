import type { StoredCard } from '../storage/db';
import type { TypedAnswer } from './typing';

const ANSWER_FIELD = 'answer';

interface TypeCardViewProps {
  card: StoredCard;
  /** What was typed and how it compared, once the answer is checked. */
  typed?: TypedAnswer;
  onSubmit: (text: string) => void;
  onNext: () => void;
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

/** A type-the-answer card: the front and a text box, then feedback on the answer and Next. */
export function TypeCardView({ card, typed, onSubmit, onNext }: TypeCardViewProps) {
  return (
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
        />
        {!typed && (
          <button type="submit" class="btn">
            Check
          </button>
        )}
      </form>
      {/* Always present, so iOS announces the line when it fills in. */}
      <p id="answer-status" role="status">
        {typed && STATUS[typed.result](card.back)}
      </p>
      {typed && (
        // The shared enter animation, so Reduce Motion turns it off too.
        <div class="flip-card__back screen-enter">
          {typed.result !== 'right' && <p class="muted">You typed: {typed.text}</p>}
          {card.example && <p>{card.example}</p>}
          {card.notes && <p class="muted">{card.notes}</p>}
          <button
            type="button"
            class="btn"
            data-focus="next"
            aria-describedby="answer-status"
            onClick={onNext}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
