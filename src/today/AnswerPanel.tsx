import type { ComponentChildren } from 'preact';
import { Icon } from '../design/Icon';

const ICONS = { right: 'check-circle', wrong: 'x-circle' } as const;

interface AnswerPanelProps {
  /** How the answer went; none yet means the question is still open. */
  tone?: 'right' | 'wrong';
  /** The result in words, e.g. "Correct!" or "Not quite — the answer is cat". */
  status: string;
  onNext: () => void;
  /** What else to show with the result: the example, notes, what was typed. */
  children?: ComponentChildren;
}

/**
 * The result of an answer, tinted right or wrong and pinned to the bottom of the round, with
 * Next. Always rendered, so iOS announces the status line when it fills in.
 */
export function AnswerPanel({ tone, status, onNext, children }: AnswerPanelProps) {
  return (
    // The shared enter animation, so Reduce Motion turns it off too.
    <div class={tone ? `answer-panel answer-panel--${tone} screen-enter` : 'answer-panel'}>
      <p id="answer-status" class="answer-panel__status" role="status">
        {tone && (
          <>
            <Icon name={ICONS[tone]} />
            {status}
          </>
        )}
      </p>
      {tone && (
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
