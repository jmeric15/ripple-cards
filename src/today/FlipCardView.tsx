import type { Outcome } from '../schedule/scheduler';
import type { StoredCard } from '../storage/db';

interface FlipCardViewProps {
  card: StoredCard;
  revealed: boolean;
  onReveal: () => void;
  onAnswer: (outcome: Outcome) => void;
}

/** A plain flip card: the front, then the back with the user's own verdict on whether they knew it. */
export function FlipCardView({ card, revealed, onReveal, onAnswer }: FlipCardViewProps) {
  return (
    <div class="card flip-card">
      <p class="flip-card__front" data-focus="question" tabIndex={-1}>
        {card.front}
      </p>
      {revealed ? (
        // The shared enter animation, so Reduce Motion turns the reveal off too.
        <div class="flip-card__back screen-enter">
          <p class="flip-card__answer" data-focus="answer" tabIndex={-1}>
            {card.back}
          </p>
          {card.example && <p>{card.example}</p>}
          {card.notes && <p class="muted">{card.notes}</p>}
          <div class="flip-card__actions">
            <button type="button" class="btn btn--secondary" onClick={() => onAnswer('wrong')}>
              Didn't know
            </button>
            <button type="button" class="btn" onClick={() => onAnswer('right')}>
              Knew it
            </button>
          </div>
        </div>
      ) : (
        <button type="button" class="btn" onClick={onReveal}>
          Show answer
        </button>
      )}
    </div>
  );
}
