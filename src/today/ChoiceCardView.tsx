import type { StoredCard } from '../storage/db';

interface ChoiceCardViewProps {
  card: StoredCard;
  options: string[];
  /** Index of the right option. */
  answer: number;
  /** Index of the option picked, once there is one. */
  picked?: number;
  onPick: (index: number) => void;
  onNext: () => void;
}

/** A multiple-choice card: the front and its options, then feedback on the pick and Next. */
export function ChoiceCardView({
  card,
  options,
  answer,
  picked,
  onPick,
  onNext,
}: ChoiceCardViewProps) {
  const done = picked !== undefined;
  return (
    <div class="card flip-card">
      <p class="flip-card__front" data-focus="question" tabIndex={-1}>
        {card.front}
      </p>
      <div class="choice" role="group" aria-label={card.front}>
        {options.map((option, i) => (
          <button
            key={option}
            type="button"
            class={`choice__option${done ? optionMark(i, answer, picked) : ''}`}
            disabled={done}
            onClick={() => onPick(i)}
          >
            {option}
            {done && i === answer && <Mark icon="✓" text="correct answer" />}
            {done && i === picked && i !== answer && <Mark icon="✗" text="your answer" />}
          </button>
        ))}
      </div>
      {/* Always present, so iOS announces the line when it fills in. */}
      <p id="answer-status" role="status">
        {done && (picked === answer ? 'Correct!' : `Not quite — the answer is ${card.back}`)}
      </p>
      {done && (
        // The shared enter animation, so Reduce Motion turns it off too.
        <div class="flip-card__back screen-enter">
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

function optionMark(i: number, answer: number, picked: number) {
  if (i === answer) return ' choice__option--right motion-pop';
  return i === picked ? ' choice__option--wrong motion-shake' : '';
}

/** A symbol for sighted users and words for VoiceOver, so colour never carries the meaning alone. */
function Mark({ icon, text }: { icon: string; text: string }) {
  return (
    <>
      {' '}
      <span aria-hidden="true">{icon}</span>
      <span class="visually-hidden"> ({text})</span>
    </>
  );
}
