import { isReverseKey } from '../cards/reverse';
import type { StoredCard } from '../storage/db';

/**
 * The word asked; a reverse card says so first, since its prompt is the meaning. A function, not a
 * component, so the question stays in the view's own element tree.
 */
export function questionFront(card: StoredCard) {
  return (
    <>
      {isReverseKey(card.key) && <p class="direction-label">Back to front</p>}
      <p class="flip-card__front" data-focus="question" tabIndex={-1}>
        {card.front}
      </p>
    </>
  );
}
