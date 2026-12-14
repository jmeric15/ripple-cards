import type { Outcome } from '../schedule/scheduler';
import type { StoredCard } from '../storage/db';

interface FlipCardViewProps {
  card: StoredCard;
  revealed: boolean;
  onReveal: () => void;
  onAnswer: (outcome: Outcome) => void;
}

/** The face turned away: out of reach for taps, focus and VoiceOver. */
const away = (turned: boolean) => ({
  inert: turned,
  'aria-hidden': turned ? ('true' as const) : undefined,
});

/**
 * A flip card that turns over to show its back, then the user's own verdict on whether they knew
 * it, pinned to the bottom of the round where the other games put Next.
 */
export function FlipCardView({ card, revealed, onReveal, onAnswer }: FlipCardViewProps) {
  return (
    <>
      <div class="flip">
        <div class={revealed ? 'flip__inner flip__inner--revealed' : 'flip__inner'}>
          <div class="card flip-card flip__face flip__face--front" {...away(revealed)}>
            <p class="flip-card__front" data-focus="question" tabIndex={-1}>
              {card.front}
            </p>
          </div>
          <div class="card flip-card flip__face flip__face--back" {...away(!revealed)}>
            {/* The front is turned away now, so what was asked stays in sight here. */}
            <p class="flip-card__asked muted">{card.front}</p>
            <p
              class="flip-card__answer"
              data-focus={revealed ? 'answer' : undefined}
              tabIndex={revealed ? -1 : undefined}
            >
              {card.back}
            </p>
            {card.example && <p>{card.example}</p>}
            {card.notes && <p class="muted">{card.notes}</p>}
          </div>
        </div>
      </div>
      <div class="round-actions">
        {revealed ? (
          <>
            <button type="button" class="btn btn--secondary" onClick={() => onAnswer('wrong')}>
              Didn't know
            </button>
            <button type="button" class="btn" onClick={() => onAnswer('right')}>
              Knew it
            </button>
          </>
        ) : (
          <button type="button" class="btn btn--block" onClick={onReveal}>
            Show answer
          </button>
        )}
      </div>
    </>
  );
}
