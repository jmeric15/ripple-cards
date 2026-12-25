import type { LevelRise } from '../schedule/stage';
import { gapPrompt, questionFront } from './questionFront';
import type { StoredCard } from '../storage/db';
import { AnswerPanel, type AnswerResult } from './AnswerPanel';

interface ChoiceCardViewProps {
  card: StoredCard;
  /** Pick the word: the example's pieces around its blanked word (gapOf); the options are words. */
  gap?: string[];
  options: string[];
  /** Index of the right option. */
  answer: number;
  /** Index of the option picked, once there is one. */
  picked?: number;
  onPick: (index: number) => void;
  /** The level-up this answer gives, shown in the answer panel. */
  levelUp?: LevelRise;
  /** A miss on a stuck word, counting this miss (STUCK_LAPSES): its number, for the panel's note and Fix this word. */
  stuckMiss?: number;
  onNext: () => void;
  /** Stops the pause before a right answer moves on by itself. */
  onHold?: () => void;
  onEdit?: () => void;
}

/** A multiple-choice card: the front and its options, then the result panel with Next. */
export function ChoiceCardView({
  card,
  gap,
  options,
  answer,
  picked,
  onPick,
  levelUp,
  stuckMiss,
  onNext,
  onHold,
  onEdit,
}: ChoiceCardViewProps) {
  const done = picked !== undefined;
  return (
    <>
      <div class="card flip-card">
        {gap ? gapPrompt(gap, card.back) : questionFront(card)}
        {/* Pick the word's word is an option, so the group never names it. */}
        <div class="choice" role="group" aria-label={gap ? 'Words' : card.front}>
          {options.map((option, i) => (
            <button
              key={option}
              type="button"
              class={`choice__option${done ? optionMark(i, answer, picked) : ''}`}
              disabled={done}
              onClick={() => onPick(i)}
            >
              {option}
              {done && i === answer && <Mark icon="✓" text="correct answer" />}
              {done && i === picked && i !== answer && <Mark icon="✗" text="your answer" />}
            </button>
          ))}
        </div>
      </div>
      <AnswerPanel
        result={done ? choiceResult(picked === answer, options[answer]) : undefined}
        levelUp={levelUp}
        stuckMiss={stuckMiss}
        onNext={onNext}
        onHold={onHold}
        onEdit={onEdit}
      >
        {card.example && <p>{card.example}</p>}
        {card.notes && <p class="muted">{card.notes}</p>}
      </AnswerPanel>
    </>
  );
}

function choiceResult(right: boolean, answer: string): AnswerResult {
  if (right) return { tone: 'right', status: 'Correct!' };
  return { tone: 'wrong', status: `Not quite — the answer is ${answer}` };
}

function optionMark(i: number, answer: number, picked: number) {
  if (i === answer) return ' choice__option--right motion-pop';
  return i === picked ? ' choice__option--wrong motion-shake' : '';
}

/** A symbol for sighted users and words for VoiceOver, so colour never carries the meaning alone. */
function Mark({ icon, text }: { icon: string; text: string }) {
  return (
    <>
      {' '}
      <span aria-hidden="true">{icon}</span>
      <span class="visually-hidden"> ({text})</span>
    </>
  );
}
