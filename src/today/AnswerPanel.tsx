import type { ComponentChildren } from 'preact';
import { Icon } from '../design/Icon';
import { Pip } from '../design/Pip';

const ICONS = { right: 'check-circle', wrong: 'x-circle' } as const;
// Pip's reaction to each tone: a proud nod, or an encouraging tilt.
const POSES = { right: 'proud', wrong: 'encouraging' } as const;
const PIP_SIZE = 64;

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
      <div class="answer-panel__head">
        {result && (
          // The status line says the result, so VoiceOver skips Pip.
          <span class="answer-panel__pip" aria-hidden="true">
            <Pip pose={POSES[result.tone]} size={PIP_SIZE} animate />
          </span>
        )}
        <p id="answer-status" class="answer-panel__status" role="status">
          {result && (
            <>
              <Icon name={ICONS[result.tone]} />
              {result.status}
            </>
          )}
        </p>
      </div>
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
