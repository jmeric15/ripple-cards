import { isReverseKey } from '../cards/reverse';
import type { StoredCard } from '../storage/db';

/** The question's text, where focus lands when a question opens. */
export const questionLine = (text: string) => (
  <p class="flip-card__front" data-focus="question" tabIndex={-1}>
    {text}
  </p>
);

/** How a blank looks, and what VoiceOver says for it. */
const BLANK = '_____';
const BLANK_SPOKEN = 'blank';

/** Fill the gap's and Pick the word's prompt: the sentence with its word blanked, then the meaning. */
export function gapPrompt(gap: string[], meaning: string) {
  return (
    <>
      {/* role="img": VoiceOver reads the label ("… blank …"), not a run of underscores. */}
      <p
        class="flip-card__front gap-sentence"
        role="img"
        aria-label={gap.join(BLANK_SPOKEN)}
        data-focus="question"
        tabIndex={-1}
      >
        {gap.join(BLANK)}
      </p>
      <p class="muted">{meaning}</p>
    </>
  );
}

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
