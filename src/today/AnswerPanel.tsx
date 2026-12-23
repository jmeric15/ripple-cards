import type { ComponentChildren } from 'preact';
import { Icon } from '../design/Icon';
import { Pip } from '../design/Pip';
import { LevelChip } from '../progress/LevelChip';
import type { LevelRise } from '../schedule/stage';

const ICONS = { right: 'check-circle', wrong: 'x-circle' } as const;
// Pip's reaction to each tone: a proud nod, or an encouraging tilt.
const POSES = { right: 'proud', wrong: 'encouraging' } as const;
const PIP_SIZE = 64;
// No count, so it stays true however many times the word has been missed.
const LEECH_NUDGE = 'You keep missing this word. A rewrite or a hint often helps.';

/** How an answer went: its tone, and the result in words, e.g. "Not quite — the answer is cat". */
export interface AnswerResult {
  tone: 'right' | 'wrong';
  status: string;
}

interface AnswerPanelProps {
  /** None yet means the question is still open. */
  result?: AnswerResult;
  onNext: () => void;
  /** Opens the card form for this card; given, an Edit word button sits under Next. */
  onEdit?: () => void;
  /** The word's best level before and after this answer, when the answer raises it. */
  levelUp?: LevelRise;
  /** A word missed again and again: with Edit word, a line suggests rewriting it. */
  leech?: boolean;
  /** Called on a tap or key press on a shown result: it stops the pause before moving on. */
  onHold?: () => void;
  /** What else to show with the result: the example, notes, what was typed. */
  children?: ComponentChildren;
}

// A right answer moves on by itself after this pause; one that raised a level waits longer, so
// its chip can be read (the panel's own slide-in takes part of the pause).
export const ADVANCE_MS = 1200;
export const ADVANCE_LEVEL_UP_MS = 2200;

/**
 * How long a shown result waits before moving on by itself, or undefined to wait for Next: a
 * wrong answer, a held panel (tapped, or Edit word opened) and the setting off all wait.
 */
export function advanceDelay({
  tone,
  levelUp,
  on,
  held,
}: {
  tone: AnswerResult['tone'];
  levelUp?: LevelRise;
  on: boolean;
  held: boolean;
}): number | undefined {
  if (!on || held || tone === 'wrong') return undefined;
  return levelUp ? ADVANCE_LEVEL_UP_MS : ADVANCE_MS;
}

/** Calls `fire` once after `delay` ms; the returned function cancels it (harmless once fired). */
export function scheduleAdvance(delay: number, fire: () => void): () => void {
  const timer = setTimeout(fire, delay);
  return () => clearTimeout(timer);
}

/**
 * The result of an answer, tinted right or wrong and pinned to the bottom of the round, with
 * Next. Always rendered, so iOS announces the status line when it fills in.
 */
export function AnswerPanel({
  result,
  levelUp,
  leech = false,
  onNext,
  onEdit,
  onHold,
  children,
}: AnswerPanelProps) {
  const tone = result?.tone;
  // Only a shown result can be held: a tap before answering mustn't stop the next pause.
  const hold = result && onHold ? () => onHold() : undefined;
  return (
    // The shared enter animation, so Reduce Motion turns it off too.
    <div
      class={tone ? `answer-panel answer-panel--${tone} screen-enter` : 'answer-panel'}
      onPointerDown={hold}
      onKeyDown={hold}
    >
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
          {levelUp && <LevelUp {...levelUp} />}
          {children}
          <button
            type="button"
            class="btn btn--block"
            data-focus="next"
            // Focus lands here, so the level-up is read with the result.
            aria-describedby={levelUp ? 'answer-status answer-level' : 'answer-status'}
            onClick={onNext}
          >
            Next
          </button>
          {onEdit && leech && <p class="answer-panel__leech">{LEECH_NUDGE}</p>}
          {onEdit && (
            <button type="button" class="btn btn--ghost btn--block" onClick={onEdit}>
              Edit word
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** "Build → Recall · +1 step", read as "Build to Recall, +1 step". */
function LevelUp({ from, to }: LevelRise) {
  const steps = to - from;
  return (
    <p id="answer-level" class="answer-level">
      <LevelChip level={from} />
      <span aria-hidden="true">→</span>
      <span class="visually-hidden"> to </span>
      <LevelChip level={to} />
      <span aria-hidden="true">·</span>
      <span class="visually-hidden">, </span>
      <span class="answer-level__steps">{`+${steps} ${steps === 1 ? 'step' : 'steps'}`}</span>
    </p>
  );
}
