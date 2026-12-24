import { isReverseKey } from '../cards/reverse';
import type { StoredCard } from '../storage/db';

/** The question's text, where focus lands when a question opens. */
export const questionLine = (text: string) => (
  <p class="flip-card__front" data-focus="question" tabIndex={-1}>
    {text}
  </p>
);

/**
 * The word asked; a reverse card says so first, since its prompt is the meaning. A function, not a
 * component, so the question stays in the view's own element tree.
 */
export function questionFront(card: StoredCard) {
  return (
    <>
      {isReverseKey(card.key) && <p class="direction-label">Back to front</p>}
      {questionLine(card.front)}
    </>
  );
}
