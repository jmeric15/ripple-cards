import { CardPicture } from '../cards/CardPicture';
import { isReverseKey, wordOf } from '../cards/reverse';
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

/**
 * Whether a question's prompt shows the word's meaning, so its picture goes there: a back-to-front
 * card (the meaning is the prompt) or a sentence game (the meaning under the sentence). Otherwise
 * the meaning is the answer, and the picture waits for the answer panel.
 */
export const meaningInPrompt = (card: StoredCard, gap?: string[]) =>
  gap !== undefined || isReverseKey(card.key);

/**
 * Fill the gap's and Pick the word's prompt: the sentence with its word blanked, then the meaning
 * and any picture.
 */
export function gapPrompt(gap: string[], meaning: string, picture?: string) {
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
      <CardPicture url={picture} meaning={meaning} />
    </>
  );
}

/**
 * The word asked, and any picture under it (the caller passes one only where the prompt shows the
 * meaning: meaningInPrompt); a reverse card says so first, since its prompt is the meaning. A
 * function, not a component, so the question stays in the view's own element tree.
 */
export function questionFront(card: StoredCard, picture?: string) {
  return (
    <>
      {isReverseKey(card.key) && <p class="direction-label">Back to front</p>}
      {questionLine(card.front)}
      <CardPicture url={picture} meaning={wordOf(card).back} />
    </>
  );
}
