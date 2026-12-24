import { isReverseKey } from '../cards/reverse';
import type { StoredCard } from '../storage/db';

/** A new word shown before its round's game: the word, its answer and any example or notes. */
export function IntroCardView({ card, onNext }: { card: StoredCard; onNext: () => void }) {
  return (
    <>
      <div class="card intro-card">
        {/* A reverse card's word is known: it's new back to front only. */}
        <p class="intro-card__label">{isReverseKey(card.key) ? 'Back to front' : 'New word'}</p>
        <p class="intro-card__front" data-focus="question" tabIndex={-1}>
          {card.front}
        </p>
        <p class="intro-card__back">{card.back}</p>
        {card.example && <p>{card.example}</p>}
        {card.notes && <p class="muted">{card.notes}</p>}
      </div>
      <div class="round-actions">
        <button type="button" class="btn btn--block" data-focus="next" onClick={onNext}>
          Got it
        </button>
      </div>
    </>
  );
}
