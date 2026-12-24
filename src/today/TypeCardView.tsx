import type { LevelRise } from '../schedule/stage';
import type { StoredCard } from '../storage/db';
import { hintLabel, hintOf, WORD_GAP, type TypedAnswer } from './typing';
import { AnswerPanel } from './AnswerPanel';

const ANSWER_FIELD = 'answer';

interface TypeCardViewProps {
  card: StoredCard;
  /** Typing with a hint: the answer the hint line shows (its first letter and length). */
  hint?: string;
  /** Fill the gap: the example's pieces around each blank (gapOf); the word is typed, not the meaning. */
  gap?: string[];
  /** What the answer is checked against (expectedAnswer): the status quotes it. */
  answer?: string;
  /** What was typed and how it compared, once the answer is checked. */
  typed?: TypedAnswer;
  onSubmit: (text: string) => void;
  /** The level-up this answer gives, shown in the answer panel. */
  levelUp?: LevelRise;
  /** This miss brings the word to LEECH_LAPSES: the panel suggests rewriting it. */
  leech?: boolean;
  onNext: () => void;
  /** Stops the pause before a right answer moves on by itself. */
  onHold?: () => void;
  onEdit?: () => void;
  /** "I was right": re-marks a typed miss as known but hard; given only where that may happen. */
  onOverrule?: () => void;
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

const statusOf = (typed: TypedAnswer, answer: string) =>
  typed.overruled
    ? `Marked right (known but hard) — the answer is ${answer}`
    : STATUS[typed.result](answer);

/** How a blank looks, and what VoiceOver says for it. */
const BLANK = '_____';
const BLANK_SPOKEN = 'blank';

/** Fill the gap's prompt: the sentence with its word blanked, then the meaning as the cue. */
function GapPrompt({ gap, meaning }: { gap: string[]; meaning: string }) {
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

/** A type-the-answer card: the front and a text box, then the result panel with Next. */
export function TypeCardView({
  card,
  hint,
  gap,
  answer = card.back,
  typed,
  onSubmit,
  levelUp,
  leech,
  onNext,
  onHold,
  onEdit,
  onOverrule,
}: TypeCardViewProps) {
  // A blank submit is a skip, not an answer that could have been right.
  const canOverrule = onOverrule && typed?.result === 'wrong' && typed.text.trim() !== '';
  return (
    <>
      <div class="card flip-card">
        {gap ? (
          <GapPrompt gap={gap} meaning={card.back} />
        ) : (
          <p class="flip-card__front" data-focus="question" tabIndex={-1}>
            {card.front}
          </p>
        )}
        {hint && (
          // role="img": VoiceOver reads a paragraph's text, not its label, and the dashes mean
          // nothing spoken. Each word is one unbreakable span, so a long word keeps its length.
          <p class="muted type-hint" role="img" aria-label={hintLabel(hint)}>
            {hintOf(hint)
              .split(WORD_GAP)
              .flatMap((word, i) => [
                i > 0 && WORD_GAP,
                <span key={i} class="type-hint__word">
                  {word}
                </span>,
              ])}
          </p>
        )}
        <form class="typing" onSubmit={(event) => onSubmit(submittedText(event))}>
          <input
            name={ANSWER_FIELD}
            type="text"
            aria-label={gap ? 'Missing word' : `Answer for ${card.front}`}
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
            status: statusOf(typed, answer),
          }
        }
        levelUp={levelUp}
        leech={leech}
        onNext={onNext}
        onHold={onHold}
        onEdit={onEdit}
      >
        {typed && typed.result !== 'right' && <p class="muted">You typed: {typed.text}</p>}
        {canOverrule && (
          <button type="button" class="btn btn--ghost btn--block" onClick={onOverrule}>
            I was right
          </button>
        )}
        {card.example && <p>{card.example}</p>}
        {card.notes && <p class="muted">{card.notes}</p>}
      </AnswerPanel>
    </>
  );
}
