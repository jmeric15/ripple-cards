import type { ComponentChildren } from 'preact';
import { Icon } from '../design/Icon';

const ICONS = { right: 'check-circle', wrong: 'x-circle' } as const;

/** How an answer went: its tone, and the result in words, e.g. "Not quite — the answer is cat". */
export interface AnswerResult {
  tone: 'right' | 'wrong';
  status: string;
}

interface AnswerPanelProps {
  /** None yet means the question is still open. */
  result?: AnswerResult;
  onNext: () => void;
  /** What else to show with the result: the example, notes, what was typed. */
  children?: ComponentChildren;
}

/**
 * The result of an answer, tinted right or wrong and pinned to the bottom of the round, with
 * Next. Always rendered, so iOS announces the status line when it fills in.
 */
export function AnswerPanel({ result, onNext, children }: AnswerPanelProps) {
  const tone = result?.tone;
  return (
    // The shared enter animation, so Reduce Motion turns it off too.
    <div class={tone ? `answer-panel answer-panel--${tone} screen-enter` : 'answer-panel'}>
      <p id="answer-status" class="answer-panel__status" role="status">
        {result && (
          <>
            <Icon name={ICONS[result.tone]} />
            {result.status}
          </>
        )}
      </p>
      {result && (
        <div class="answer-panel__body">
          {children}
          <button
            type="button"
            class="btn btn--block"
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
